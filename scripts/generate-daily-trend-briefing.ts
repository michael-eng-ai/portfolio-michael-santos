import { promises as fs } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { Type, type Schema } from "@google/genai";
import { jsonrepair } from "jsonrepair";
import Parser from "rss-parser";

import { getRequiredWriteDatabaseEnvKeys, listActiveNewsRows, upsertNewsRows } from "@/lib/database";
import { articleSchema, newsSchema } from "@/lib/content";
import { resolveNewsImage } from "@/lib/editorial-images";
import {
  generateText,
  groqModelsToTry,
  isLlmUnavailableError,
  resolveLlmProvider,
  type GenerateTextOptions,
  type GenerateTextResult,
  type LlmProvider,
} from "@/lib/llm-text";
import { writeNewsSnapshot } from "@/lib/news-utils";
import { toErrorMessage, withRetry } from "@/lib/runtime";

const BRIEFING_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    titleEn: { type: Type.STRING },
    titlePt: { type: Type.STRING },
    summaryEn: { type: Type.STRING },
    summaryPt: { type: Type.STRING },
    whyItMattersEn: { type: Type.STRING },
    whyItMattersPt: { type: Type.STRING },
    editorialEn: { type: Type.STRING },
    editorialPt: { type: Type.STRING },
    tags: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: [
    "titleEn", "titlePt", "summaryEn", "summaryPt",
    "whyItMattersEn", "whyItMattersPt", "editorialEn", "editorialPt", "tags",
  ],
};

const SITE_HOST = "michael.business";
const SUPABASE_SITE_PROJECT = 'Supabase project "site" (ref ouxycojwjztfqiklvtin)';
const MIN_HEADLINES = 3;
const MAX_HEADLINES = 8;
const HEADLINE_MAX_AGE_HOURS = 48;
/** Invalid JSON or a missing field is retried this many times on each model before the next one. */
const BRIEFING_OUTPUT_ATTEMPTS = 3;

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

type BriefingContent = {
  titleEn: string;
  titlePt: string;
  summaryEn: string;
  summaryPt: string;
  whyItMattersEn: string;
  whyItMattersPt: string;
  editorialEn: string;
  editorialPt: string;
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

function buildPrompt(headlines: Headline[]): string {
  const headlineList = headlines
    .map((h, i) => `${i + 1}. ${h.title}`)
    .join("\n");

  const allTags = [...new Set(headlines.flatMap((h) => h.tags))];

  return `You are a senior data engineering consultant writing a daily trend briefing. Your audience is CTOs, data engineers, analytics engineers, and technical decision-makers who need to understand what is happening in the data and AI ecosystem TODAY.

TRENDING HEADLINES (from the last 48 hours):
${headlineList}

RELATED TOPICS: ${allTags.join(", ")}

INSTRUCTIONS:
Write a comprehensive daily trend briefing that:
1. Synthesizes these headlines into 2-3 key themes (do not analyze each headline individually)
2. Explains what these trends mean for data engineering teams in practice
3. Connects trends to architectural decisions, operational implications, or business strategy
4. Provides concrete takeaways or recommendations
5. Maintains a forward-looking perspective -- what should teams prepare for?

Write 300-400 words per language. Write in first person as a practicing senior data engineer.

RULES:
- Do NOT list or summarize individual headlines -- synthesize them into themes
- Be specific and opinionated, not generic
- Reference real technologies, patterns, and frameworks
- No bullet points -- write flowing paragraphs
- No introductory phrases like "Today's briefing covers..." -- jump straight into analysis
- Write ORIGINAL analysis, not a summary of the articles

FORMAT your response as JSON:
{
  "titleEn": "Daily Trend Briefing: [compelling theme in 8 words or less]",
  "titlePt": "Briefing de Tendencias: [same theme in Portuguese]",
  "summaryEn": "2-3 sentence summary of the key trends and their implications",
  "summaryPt": "Same summary in Brazilian Portuguese",
  "whyItMattersEn": "1-2 sentences on why data teams should pay attention today",
  "whyItMattersPt": "Same in Brazilian Portuguese",
  "editorialEn": "Full 300-400 word editorial analysis in English",
  "editorialPt": "Full 300-400 word editorial analysis in Brazilian Portuguese",
  "tags": ${JSON.stringify(allTags)}
}

Return ONLY the JSON object, no markdown fences or extra text.`;
}

const REQUIRED_BRIEFING_FIELDS: (keyof BriefingContent)[] = [
  "titleEn", "titlePt", "summaryEn", "summaryPt",
  "whyItMattersEn", "whyItMattersPt", "editorialEn", "editorialPt", "tags",
];

export function parseResponse(response: string): BriefingContent {
  const cleaned = response.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    try {
      parsed = JSON.parse(jsonrepair(cleaned));
    } catch (error) {
      throw new Error(`Invalid briefing JSON: ${toErrorMessage(error)}`);
    }
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid briefing JSON: response was not an object");
  }

  const record = parsed as BriefingContent;

  for (const field of REQUIRED_BRIEFING_FIELDS) {
    if (!record[field]) {
      throw new Error(`Missing required field: ${field}`);
    }
  }

  return record;
}

type BriefingModelTarget = {
  provider: LlmProvider;
  model?: string;
};

type BriefingGenerator = (options: GenerateTextOptions) => Promise<GenerateTextResult>;

export class BriefingGenerationError extends Error {
  readonly invalidOutput: boolean;
  readonly unavailableOnly: boolean;

  constructor(message: string, flags: { invalidOutput: boolean; unavailableOnly: boolean }) {
    super(message);
    this.name = "BriefingGenerationError";
    this.invalidOutput = flags.invalidOutput;
    this.unavailableOnly = flags.unavailableOnly;
  }
}

/** Scheduled runs skip only when every provider is down, not when a model returned bad JSON. */
export function briefingFailureShouldSkip(error: unknown): boolean {
  if (error instanceof BriefingGenerationError) {
    return error.unavailableOnly && !error.invalidOutput;
  }
  return isLlmUnavailableError(error);
}

export function isBriefingOutputError(error: unknown): boolean {
  const message = toErrorMessage(error);
  return (
    message.startsWith("Missing required field:") ||
    message.startsWith("Invalid briefing JSON:") ||
    message.includes("did not contain text content")
  );
}

export function buildBriefingRetryPrompt(basePrompt: string, errorMessage: string): string {
  return `${basePrompt}

The previous response was rejected: ${errorMessage}
Return ONLY one JSON object with every required field set to a non-empty value: titleEn, titlePt, summaryEn, summaryPt, whyItMattersEn, whyItMattersPt, editorialEn, editorialPt, and tags.
Do not omit any field. Do not wrap the JSON in markdown.`;
}

/**
 * Groq primary, then GROQ_FALLBACK_MODEL, then Gemini when that key is set.
 * Gemini is first when it is the selected provider.
 */
export function resolveBriefingTargets(preferred: LlmProvider = resolveLlmProvider()): BriefingModelTarget[] {
  const groqReady = Boolean(process.env.GROQ_API_KEY?.trim());
  const geminiReady = Boolean(process.env.GEMINI_API_KEY?.trim());
  const groqTargets: BriefingModelTarget[] = groqReady
    ? groqModelsToTry().map((model) => ({ provider: "groq", model }))
    : [];
  const geminiTargets: BriefingModelTarget[] = geminiReady ? [{ provider: "gemini" }] : [];

  return preferred === "gemini"
    ? [...geminiTargets, ...groqTargets]
    : [...groqTargets, ...geminiTargets];
}

function transportFailureShouldRetry(error: unknown): boolean {
  const message = toErrorMessage(error);
  return (
    message.includes("rate") ||
    message.includes("overloaded") ||
    message.includes("timeout") ||
    message.includes("529")
  );
}

/**
 * Parse the model output and, when a required field is missing or the JSON is invalid,
 * retry the same model with that error in the prompt. After those attempts, try the
 * Groq fallback model and Gemini (if configured). Fail only once that chain is exhausted.
 */
export async function generateValidBriefing(
  basePrompt: string,
  options?: {
    generate?: BriefingGenerator;
    targets?: BriefingModelTarget[];
    attempts?: number;
    transportAttempts?: number;
  },
): Promise<{ briefing: BriefingContent; provider: LlmProvider; model: string }> {
  const generate = options?.generate ?? ((request) => generateText(request));
  const targets = options?.targets ?? resolveBriefingTargets();
  const attempts = options?.attempts ?? BRIEFING_OUTPUT_ATTEMPTS;

  if (targets.length === 0) {
    throw new Error(
      "No LLM provider configured. Set GROQ_API_KEY or GEMINI_API_KEY before generating a briefing.",
    );
  }

  const failures: string[] = [];
  let sawInvalidOutput = false;
  let sawNonUnavailableFailure = false;

  for (const [targetIndex, target] of targets.entries()) {
    const label = target.model ? `${target.provider} (${target.model})` : target.provider;
    if (targetIndex > 0) {
      console.warn(`[briefing] trying ${label} after the previous model did not return a valid briefing.`);
    }

    let prompt = basePrompt;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        const result = await withRetry(
          () =>
            generate({
              prompt,
              maxTokens: 4096,
              responseSchema: BRIEFING_SCHEMA,
              provider: target.provider,
              ...(target.model ? { model: target.model } : {}),
            }),
          {
            attempts: options?.transportAttempts ?? 3,
            delayMs: 1_500,
            shouldRetry: transportFailureShouldRetry,
          },
        );
        const briefing = parseResponse(result.text);
        console.log(`Generated briefing via ${result.provider} (${result.model})`);
        return { briefing, provider: result.provider, model: result.model };
      } catch (error) {
        const message = toErrorMessage(error);
        failures.push(`${label} attempt ${attempt}: ${message}`);

        if (isBriefingOutputError(error)) {
          sawInvalidOutput = true;
          if (attempt < attempts) {
            console.warn(
              `[briefing] ${label} returned invalid output (attempt ${attempt}/${attempts}): ${message}. Retrying with the error in the prompt.`,
            );
            prompt = buildBriefingRetryPrompt(basePrompt, message);
            continue;
          }
        } else if (!isLlmUnavailableError(error)) {
          sawNonUnavailableFailure = true;
        }

        console.warn(`[briefing] ${label} failed (${message}). Trying the next model if one is configured.`);
        break;
      }
    }
  }

  throw new BriefingGenerationError(
    `Briefing generation failed after retries and fallbacks. ${failures.join(" | ")}`,
    {
      invalidOutput: sawInvalidOutput,
      unavailableOnly: failures.length > 0 && !sawInvalidOutput && !sawNonUnavailableFailure,
    },
  );
}

function estimateReadingMinutes(...paragraphs: string[]) {
  const wordCount = paragraphs
    .join(" ")
    .split(/\s+/)
    .filter(Boolean).length;

  return Math.max(3, Math.ceil(wordCount / 200));
}

async function writeBriefingArticle(slug: string, briefing: BriefingContent, publishedAt: string) {
  const article = articleSchema.parse({
    slug,
    publishedAt: publishedAt.slice(0, 10),
    featured: false,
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

  const prompt = buildPrompt(headlines);
  const { briefing } = await generateValidBriefing(prompt);
  const slug = todaySlug();
  const sourceUrl = `https://${SITE_HOST}/en/news/${slug}`;
  const nowIso = new Date().toISOString();
  const today = nowIso.slice(0, 10);

  await writeBriefingArticle(slug, briefing, nowIso);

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
    image_url: resolveNewsImage({
      slug,
      imageUrl: null,
      sourceName: "Daily Trend Briefing",
      tags: briefing.tags,
      category: { en: "Trend Briefing", pt: "Briefing de Tendencias" },
    }),
    category: { en: "Trend Briefing", pt: "Briefing de Tendencias" },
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

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(path.resolve(entry)).href;
}

if (isDirectRun()) {
  main().catch((error) => {
    if (briefingFailureShouldSkip(error)) {
      // Every provider is rate-limited / out of quota / suspended. Skip this run
      // instead of failing the workflow (and opening a failure issue); the next
      // scheduled run retries once capacity returns. Invalid JSON still fails.
      console.warn(`[briefing] skipped: all LLM providers are unavailable — ${toErrorMessage(error)}`);
      process.exit(0);
    }
    console.error(error);
    process.exit(1);
  });
}
