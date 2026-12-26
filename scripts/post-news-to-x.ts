import { TwitterApi } from "twitter-api-v2";

import {
  claimDeliveryRow,
  getActiveNewsSampleRow,
  getRequiredWriteDatabaseEnvKeys,
  listPendingNewsRowsForDelivery,
  updateNewsRowBySlug,
} from "@/lib/database";
import {
  buildDeliveryFailurePatch,
  buildDeliverySuccessPatch,
  selectDueDeliveryRows,
  supportsDeliveryQueue,
} from "@/lib/news-delivery";
import { toErrorMessage, withRetry } from "@/lib/runtime";
import { Locale } from "@/lib/site";
import { getTagHashtag, BROAD_HASHTAGS } from "@/lib/tags";
import { buildLocalizedSiteUrl, resolveSocialLocale } from "@/lib/utm";
import {
  isXCreditsDepletedError,
  markXCreditsDepleted,
  recordXApiError,
  reserveXApiRequest,
  shouldSkipXDueToBillingGuard,
} from "@/lib/x-billing-guard";

const MAX_POSTS_PER_RUN = 1;
// Older briefings stay out, so turning X posting on does not publish a month of backlog.
const MAX_BRIEFING_AGE_DAYS = 3;
const TWEET_MAX_LENGTH = 280;

type NewsRow = Record<string, unknown> & {
  slug: string;
  source_name: string;
  published_at?: string;
  posted_to_x_at?: string | null;
  locales: {
    en: { title: string; summary: string; whyItMatters: string };
    pt: { title: string; summary: string; whyItMatters: string };
  };
  tags: string[];
  editorial_analysis: { en: string; pt: string } | null;
  x_attempt_count?: number | null;
};

const hookTemplates = [
  (title: string) => `${title}`,
  (title: string) => `Hot take: ${title}`,
  (title: string) => `This changes how we build pipelines: ${title}`,
  (title: string) => `Data engineers need to pay attention to this: ${title}`,
  (_title: string, source: string) => `${source} just shipped something that matters for production data teams.`,
  (title: string) => `Unpopular opinion: ${title}`,
  (title: string) => `The real story behind ${title}`,
  (_title: string, source: string) => `${source} -- here's what it means for your data stack.`,
];

function buildHashtags(tags: string[]): string {
  const specific = tags.map((tag) => getTagHashtag(tag));
  const unique = [...new Set(specific)].slice(0, 3);

  const broadPick = BROAD_HASHTAGS.find((h) => !unique.includes(h)) ?? "#DataEngineering";
  unique.push(broadPick);

  return unique.slice(0, 4).join(" ");
}

function extractEditorialHook(analysis: string): string {
  const firstSentence = analysis.split(/(?<=[.!?])\s+/)[0] ?? "";
  const secondSentence = analysis.split(/(?<=[.!?])\s+/)[1] ?? "";
  const hook = secondSentence ? `${firstSentence} ${secondSentence}` : firstSentence;
  return hook;
}

function resolvePostLocale(news: NewsRow): Locale {
  const preferred = resolveSocialLocale(process.env.NEWS_X_LOCALE, "en");

  if (news.locales[preferred]?.title) {
    return preferred;
  }

  if (news.locales.pt?.title) {
    return "pt";
  }

  return "en";
}

function buildTweet(news: NewsRow, index: number): string {
  const locale = resolvePostLocale(news);
  const localized = news.locales[locale] ?? news.locales.en;
  const url = buildLocalizedSiteUrl({
    locale,
    path: `/news/${news.slug}`,
    source: "x",
    campaign: news.slug,
  });
  const hashtags = buildHashtags(news.tags);

  let hook: string;
  const editorial = news.editorial_analysis?.[locale] ?? news.editorial_analysis?.en ?? news.editorial_analysis?.pt;
  if (editorial) {
    hook = extractEditorialHook(editorial);
  } else {
    const hookFn = hookTemplates[index % hookTemplates.length];
    hook = hookFn(localized.title, news.source_name);
  }

  const suffix = `\n\n${url}\n\n${hashtags}`;
  const availableForHook = TWEET_MAX_LENGTH - suffix.length;

  const trimmedHook =
    hook.length <= availableForHook
      ? hook
      : `${hook.slice(0, availableForHook - 1).trimEnd()}…`;

  return `${trimmedHook}${suffix}`;
}

async function main() {
  const apiKey = process.env.X_API_KEY;
  const apiSecret = process.env.X_API_SECRET;
  const accessToken = process.env.X_ACCESS_TOKEN;
  const accessTokenSecret = process.env.X_ACCESS_TOKEN_SECRET;
  const missingDatabaseEnv = getRequiredWriteDatabaseEnvKeys().filter((key) => !process.env[key]);

  if (missingDatabaseEnv.length > 0) {
    console.error(`ERROR: Missing required database env vars: ${missingDatabaseEnv.join(", ")}`);
    process.exit(1);
  }

  if (!apiKey || !apiSecret || !accessToken || !accessTokenSecret) {
    console.error("ERROR: X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_TOKEN_SECRET must be set");
    process.exit(1);
  }

  if (await shouldSkipXDueToBillingGuard("post-news-to-x")) {
    return;
  }

  const twitter = new TwitterApi({
    appKey: apiKey,
    appSecret: apiSecret,
    accessToken,
    accessSecret: accessTokenSecret,
  });

  const sampleRow = await getActiveNewsSampleRow();
  const queueSupported = supportsDeliveryQueue(sampleRow as Record<string, unknown> | undefined, "x");
  const unposted = await listPendingNewsRowsForDelivery("x", queueSupported ? 50 : MAX_POSTS_PER_RUN, {
    dailyBriefingsOnly: true,
    maxAgeDays: MAX_BRIEFING_AGE_DAYS,
  });

  if (!unposted || unposted.length === 0) {
    console.log("No unposted news items found. Nothing to do.");
    return;
  }

  const candidates = queueSupported
    ? selectDueDeliveryRows(unposted as unknown as NewsRow[], "x", MAX_POSTS_PER_RUN)
    : (unposted as unknown as NewsRow[]);

  if (candidates.length === 0) {
    console.log("No due X delivery items found. Nothing to do.");
    return;
  }

  console.log(`Found ${candidates.length} due X delivery items`);

  let posted = 0;

  for (let i = 0; i < candidates.length; i++) {
    const news = candidates[i];
    const tweet = buildTweet(news, i);
    const nextAttemptCount = Number(news.x_attempt_count ?? 0) + 1;

    if (!(await reserveXApiRequest(`post-news-to-x:${news.slug}`))) {
      break;
    }

    if (queueSupported) {
      let claimed = false;
      try {
        claimed = await claimDeliveryRow("x", news.slug, nextAttemptCount);
      } catch (startError) {
        console.warn(`SKIPPED: ${news.slug} -- failed to claim X delivery attempt: ${toErrorMessage(startError)}`);
        continue;
      }
      if (!claimed) {
        console.log(`SKIPPED: ${news.slug} -- X delivery already claimed by another run`);
        continue;
      }
    }

    try {
      const result = await withRetry(
        () => twitter.v2.tweet(tweet),
        {
          attempts: 1,
          delayMs: 1_500,
          shouldRetry: (error) => {
            const message = toErrorMessage(error);
            return message.includes("429") || message.includes("503") || message.includes("timeout") || message.includes("ECONNRESET");
          },
          onRetry: (error, attempt, nextDelayMs) => {
            console.warn(`Retrying X publish for ${news.slug} after attempt ${attempt}: ${toErrorMessage(error)} (next in ${nextDelayMs}ms)`);
          },
        },
      );
      console.log(`POSTED: ${news.slug} -> tweet id ${result.data.id}`);

      const successPatch = queueSupported
        ? buildDeliverySuccessPatch("x", nextAttemptCount, result.data.id)
        : { posted_to_x_at: new Date().toISOString() };

      try {
        await withRetry(
          () => updateNewsRowBySlug(news.slug, successPatch),
          {
            attempts: 5,
            delayMs: 500,
          },
        );
      } catch (updateError) {
        console.warn(`WARNING: posted tweet but failed to persist X delivery state for ${news.slug}: ${toErrorMessage(updateError)}`);
      }

      posted += 1;
    } catch (tweetError: unknown) {
      const message = toErrorMessage(tweetError);
      const details = tweetError && typeof tweetError === "object" && "data" in tweetError
        ? JSON.stringify((tweetError as Record<string, unknown>).data)
        : "";

      if (isXCreditsDepletedError(tweetError)) {
        await markXCreditsDepleted(tweetError, `post-news-to-x:${news.slug}`);
      } else {
        await recordXApiError(tweetError, `post-news-to-x:${news.slug}`);
      }

      if (queueSupported) {
        try {
          await withRetry(
            () => updateNewsRowBySlug(news.slug, buildDeliveryFailurePatch("x", nextAttemptCount, `${message}${details ? ` | ${details}` : ""}`)),
            {
              attempts: 3,
              delayMs: 500,
            },
          );
        } catch (failureUpdateError) {
          console.warn(`WARNING: failed to persist X retry state for ${news.slug}: ${toErrorMessage(failureUpdateError)}`);
        }
      }

      console.warn(`SKIPPED: ${news.slug} -- ${message}${details ? ` | details: ${details}` : ""}`);
    }
  }

  console.log(`SUCCESS: ${posted}/${candidates.length} news items posted to X`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
