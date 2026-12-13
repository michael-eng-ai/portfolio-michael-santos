import { promises as fs } from "node:fs";
import path from "node:path";

import Parser from "rss-parser";

import { isPublishableBriefingRaster, resolveBriefingNewsImage } from "@/lib/briefing-image";
import { articleSchema, newsSchema } from "@/lib/content";
import {
  BRIEFING_SCHEMA,
  BRIEFING_SYSTEM_INSTRUCTION,
  buildDailyBriefingPrompt,
  parseBriefingResponse,
  type BriefingContent,
} from "@/lib/daily-briefing";
import { getRequiredWriteDatabaseEnvKeys, listActiveNewsRows, upsertNewsRows } from "@/lib/database";
import { generateText, isLlmUnavailableError, resolveLlmProvider } from "@/lib/llm-text";
import { writeNewsSnapshot } from "@/lib/news-utils";
import { toErrorMessage, withRetry } from "@/lib/runtime";

const SITE_HOST = "michael.business";
const SUPABASE_SITE_PROJECT = 'Supabase project "site" (ref ouxycojwjztfqiklvtin)';
const MIN_HEADLINES = 3;
const MAX_HEADLINES = 8;
const HEADLINE_MAX_AGE_HOURS = 48;

type TrendKeyword = {
  query: string;
  tags: string[];
  maxItems: number;
};

type Headline = {
  title: string;
  link: string;
  pubDate: string;
  tags: string[];
};

function todaySlug(): string {
  const now = new Date();
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(now.getUTCDate()).padStart(2, "0");
  return `daily-trend-briefing-${yyyy}-${mm}-${dd}`;
}

function isRecent(pubDate: string | undefined): boolean {
  if (!pubDate) return false;
  const pub = new Date(pubDate);
  if (isNaN(pub.getTime())) return false;
  const now = new Date();
  const diffHours = (now.getTime() - pub.getTime()) / (1000 * 60 * 60);
  return diffHours <= HEADLINE_MAX_AGE_HOURS;
}

function buildGoogleNewsUrl(query: string): string {
  const encoded = encodeURIComponent(query);
  return `https://news.google.com/rss/search?q=${encoded}&hl=en-US&gl=US&ceid=US:en`;
}

async function fetchHeadlines(keywords: TrendKeyword[]): Promise<Headline[]> {
  const parser = new Parser({ timeout: 10000 });
  const seenUrls = new Set<string>();
  const headlines: Headline[] = [];

  for (const kw of keywords) {
    const url = buildGoogleNewsUrl(kw.query);

    try {
      const feed = await withRetry(
        () => parser.parseURL(url),
        {
          attempts: 3,
          delayMs: 1_000,
          shouldRetry: (error) => {
            const message = toErrorMessage(error);
            return message.includes("timeout") || message.includes("429") || message.includes("5");
          },
        },
      );
      let count = 0;

      for (const item of feed.items) {
        if (count >= kw.maxItems) break;
        if (!item.title || !item.link) continue;
        if (seenUrls.has(item.link)) continue;
        if (!isRecent(item.pubDate)) continue;

        seenUrls.add(item.link);
        headlines.push({
          title: item.title.replace(/ - .*$/, "").trim(),
          link: item.link,
          pubDate: item.pubDate ?? new Date().toISOString(),
          tags: kw.tags,
        });
        count++;
      }
    } catch (fetchError: unknown) {
      const msg = toErrorMessage(fetchError);
      console.warn(`WARNING: failed to fetch trends for "${kw.query}": ${msg}`);
    }

    await new Promise((resolve) => setTimeout(resolve, 1500));
  }

  return headlines.slice(0, MAX_HEADLINES);
}

function estimateReadingMinutes(...paragraphs: string[]) {
  const wordCount = paragraphs
    .join(" ")
    .split(/\s+/)
    .filter(Boolean).length;

  return Math.max(3, Math.ceil(wordCount / 200));
}

async function writeBriefingArticle(
  slug: string,
  briefing: BriefingContent,
  publishedAt: string,
  imageUrl?: string,
) {
  const article = articleSchema.parse({
    slug,
    publishedAt: publishedAt.slice(0, 10),
    featured: false,
    ...(imageUrl && isPublishableBriefingRaster(imageUrl) ? { imageUrl } : {}),
    category: {
      en: "Daily Trend Briefing",
      pt: "Briefing de Tendencias",
    },
    tags: briefing.tags,
    readingMinutes: estimateReadingMinutes(briefing.editorialEn, briefing.editorialPt),
    relatedProjectSlugs: [],
    relatedNewsSlugs: [],
    locales: {
      en: {
        title: briefing.titleEn,
        excerpt: briefing.summaryEn,
        body: briefing.editorialEn,
      },
      pt: {
        title: briefing.titlePt,
        excerpt: briefing.summaryPt,
        body: briefing.editorialPt,
      },
    },
  });

  const targetPath = path.join(process.cwd(), "content", "articles", `${slug}.json`);
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, `${JSON.stringify(article, null, 2)}\n`, "utf8");
  console.log(`ARTICLE: wrote canonical daily briefing to ${targetPath}`);
}

function databaseUrlPointsAtSiteProject(connectionString: string) {
  return connectionString.includes("ouxycojwjztfqiklvtin");
}

async function main(): Promise<void> {
  const missingDatabaseEnv = getRequiredWriteDatabaseEnvKeys().filter((key) => !process.env[key]);
  const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
  const canWriteDatabase = missingDatabaseEnv.length === 0 && databaseUrl.length > 0;

  if (!canWriteDatabase) {
    console.warn(
      `DATABASE_URL is not set. The briefing will not be written to ${SUPABASE_SITE_PROJECT}. ` +
        "Add the DATABASE_URL repository secret (Postgres URI for that project) and DATABASE_SSL=require. " +
        "The connection string is not printed.",
    );
  } else if (!databaseUrlPointsAtSiteProject(databaseUrl)) {
    console.warn(
      "DATABASE_URL is set but does not mention ref ouxycojwjztfqiklvtin. " +
        `Rows will be written with that secret. Point it at ${SUPABASE_SITE_PROJECT} if this is the wrong database. ` +
        "The connection string is not printed.",
    );
  }

  let provider;
  try {
    provider = resolveLlmProvider();
  } catch (error) {
    console.error(`ERROR: ${toErrorMessage(error)}`);
    process.exit(1);
  }
  console.log(`Using LLM provider: ${provider}`);

  const keywordsPath = path.resolve(process.cwd(), "content/sources/trend-keywords.json");
  const keywordsRaw = await fs.readFile(keywordsPath, "utf-8");
  const keywords = JSON.parse(keywordsRaw) as TrendKeyword[];

  console.log(`Fetching trends from ${keywords.length} keyword groups...`);
  const headlines = await fetchHeadlines(keywords);

  if (headlines.length < MIN_HEADLINES) {
    console.log(`Only ${headlines.length} headlines found (minimum: ${MIN_HEADLINES}). Skipping briefing.`);
    return;
  }

  console.log(`Collected ${headlines.length} trending headlines. Generating briefing...`);

  const tags = [...new Set(headlines.flatMap((headline) => headline.tags))];
  const prompt = buildDailyBriefingPrompt(headlines, tags);

  const result = await withRetry(
    () => generateText({
      prompt,
      systemInstruction: BRIEFING_SYSTEM_INSTRUCTION,
      maxTokens: 8192,
      temperature: 0.7,
      responseSchema: BRIEFING_SCHEMA,
    }),
    {
      attempts: 3,
      delayMs: 1_500,
      shouldRetry: (error) => {
        const message = toErrorMessage(error);
        return message.includes("rate") || message.includes("overloaded") || message.includes("timeout") || message.includes("529");
      },
    },
  );

  console.log(`Generated briefing via ${result.provider} (${result.model})`);
  const briefing = parseBriefingResponse(result.text);
  const slug = todaySlug();
  const sourceUrl = `https://${SITE_HOST}/en/news/${slug}`;
  const nowIso = new Date().toISOString();
  const category = { en: "Trend Briefing", pt: "Briefing de Tendencias" };
  const image = await resolveBriefingNewsImage({
    slug,
    tags: briefing.tags,
    category,
    sourceName: "Daily Trend Briefing",
    briefing,
  });
  console.log(`Briefing image: ${image.source}${image.model ? ` (${image.model})` : ""}`);

  await writeBriefingArticle(slug, briefing, nowIso, image.imageUrl);

  if (!canWriteDatabase) {
    console.log(
      `SKIPPED_DATABASE: ${slug} was written as an article file only. ` +
        `Add DATABASE_URL for ${SUPABASE_SITE_PROJECT} to persist the news row.`,
    );
    return;
  }

  const row = {
    slug,
    published_at: nowIso,
    source_name: "Daily Trend Briefing",
    source_url: sourceUrl,
    image_url: image.imageUrl,
    category,
    tags: briefing.tags,
    related_project_slugs: [],
    locales: {
      en: {
        title: briefing.titleEn,
        summary: briefing.summaryEn,
        whyItMatters: briefing.whyItMattersEn,
      },
      pt: {
        title: briefing.titlePt,
        summary: briefing.summaryPt,
        whyItMatters: briefing.whyItMattersPt,
      },
    },
    editorial_analysis: {
      en: briefing.editorialEn,
      pt: briefing.editorialPt,
    },
    is_active: true,
  };

  await upsertNewsRows([row]);

  try {
    const activeRows = await listActiveNewsRows();
    await writeNewsSnapshot(
      activeRows.map((row) =>
        newsSchema.parse({
          slug: row.slug,
          publishedAt: row.published_at,
          sourceName: row.source_name,
          sourceUrl: row.source_url,
          imageUrl: row.image_url,
          category: row.category,
          tags: row.tags,
          relatedProjectSlugs: row.related_project_slugs,
          editorialAnalysis: row.editorial_analysis ?? null,
          locales: row.locales,
        }),
      ),
    );
  } catch (snapshotError) {
    console.warn(`WARNING: failed to refresh news snapshot after daily briefing: ${toErrorMessage(snapshotError)}`);
  }

  console.log(`PUBLISHED: ${slug}`);
  console.log(`  Title EN: ${briefing.titleEn}`);
  console.log(`  Title PT: ${briefing.titlePt}`);
  console.log(`  Editorial EN: ${briefing.editorialEn.length} chars`);
  console.log(`  Editorial PT: ${briefing.editorialPt.length} chars`);
  console.log(`  Tags: ${briefing.tags.join(", ")}`);
  console.log("SUCCESS: Daily trend briefing generated and saved");
}

main().catch((error) => {
  if (isLlmUnavailableError(error)) {
    // Every provider is rate-limited / out of quota / suspended. Skip this run
    // instead of failing the workflow (and opening a failure issue); the next
    // scheduled run retries once capacity returns.
    console.warn(`[briefing] skipped: all LLM providers are unavailable — ${toErrorMessage(error)}`);
    process.exit(0);
  }
  console.error(error);
  process.exit(1);
});
