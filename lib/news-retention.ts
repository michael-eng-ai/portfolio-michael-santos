import { promises as fs } from "node:fs";
import path from "node:path";

export const DAILY_TREND_BRIEFING_SLUG_RE = /^daily-trend-briefing-\d{4}-\d{2}-\d{2}$/;

export const LINKEDIN_NEWS_DELIVERY_PATH = path.join(
  process.cwd(),
  "content",
  "generated",
  "linkedin-news-delivery.json",
);

export const LINKEDIN_DRAFTS_DIR = path.join(process.cwd(), "content", "linkedin");
export const X_DRAFTS_DIR = path.join(process.cwd(), "content", "x");

export type NewsSocialPostingFields = {
  slug: string;
  postedToLinkedinAt?: string | null;
  postedToXAt?: string | null;
  linkedinPostStatus?: string | null;
  xPostStatus?: string | null;
};

export function isDailyTrendBriefingSlug(slug: string): boolean {
  return DAILY_TREND_BRIEFING_SLUG_RE.test(slug.trim());
}

export function newsSlugFromSiteUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  const match =
    trimmed.match(
      /(?:https?:\/\/(?:www\.)?michael\.business)?\/(?:en|pt)\/news\/([a-z0-9-]+)(?:[/?#]|$)/i,
    ) ?? trimmed.match(/\/news\/([a-z0-9-]+)(?:[/?#]|$)/i);

  return match?.[1] ?? null;
}

export function isNewsRowSharedOnSocial(row: NewsSocialPostingFields): boolean {
  const linkedinStatus = row.linkedinPostStatus?.trim().toLowerCase() ?? "";
  const xStatus = row.xPostStatus?.trim().toLowerCase() ?? "";
  return Boolean(
    row.postedToLinkedinAt ||
      row.postedToXAt ||
      linkedinStatus === "posted" ||
      linkedinStatus === "publishing" ||
      xStatus === "posted" ||
      xStatus === "publishing",
  );
}

export function isProtectedNewsSlug(
  slug: string,
  postedSocialSlugs: ReadonlySet<string>,
): boolean {
  const normalized = slug.trim();
  return isDailyTrendBriefingSlug(normalized) || postedSocialSlugs.has(normalized);
}

/**
 * Among active slugs ordered by published_at descending, deactivate older
 * unprotected items while keeping the N most recent unprotected ones and
 * every slug already shared on LinkedIn or X (or a daily briefing).
 */
export function selectNewsSlugsToDeactivate(
  activeSlugsNewestFirst: readonly string[],
  postedSocialSlugs: ReadonlySet<string>,
  keepActiveCount: number,
): string[] {
  const unprotected = activeSlugsNewestFirst.filter(
    (slug) => !isProtectedNewsSlug(slug, postedSocialSlugs),
  );
  return unprotected.slice(Math.max(0, keepActiveCount));
}

export function buildProtectedNewsSlugSet(input: {
  deliverySlugs?: Iterable<string>;
  draftSlugs?: Iterable<string>;
  postedRows?: readonly NewsSocialPostingFields[];
}): Set<string> {
  const protectedSlugs = new Set<string>();

  for (const slug of input.deliverySlugs ?? []) {
    if (slug.trim()) {
      protectedSlugs.add(slug.trim());
    }
  }
  for (const slug of input.draftSlugs ?? []) {
    if (slug.trim()) {
      protectedSlugs.add(slug.trim());
    }
  }
  for (const row of input.postedRows ?? []) {
    if (isNewsRowSharedOnSocial(row) && row.slug.trim()) {
      protectedSlugs.add(row.slug.trim());
    }
  }

  return protectedSlugs;
}

export async function readPostedLinkedinNewsSlugs(
  filePath: string = LINKEDIN_NEWS_DELIVERY_PATH,
): Promise<Set<string>> {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return new Set();
    }
    return new Set(Object.keys(parsed).map((slug) => slug.trim()).filter(Boolean));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return new Set();
    }
    throw error;
  }
}

function collectUrlsFromUnknown(value: unknown, urls: string[]) {
  if (typeof value === "string") {
    urls.push(value);
    return;
  }
  if (!value || typeof value !== "object") {
    return;
  }
  if (Array.isArray(value)) {
    for (const entry of value) {
      collectUrlsFromUnknown(entry, urls);
    }
    return;
  }
  for (const entry of Object.values(value as Record<string, unknown>)) {
    collectUrlsFromUnknown(entry, urls);
  }
}

export function collectNewsSlugsFromPublishedDraft(payload: unknown): string[] {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return [];
  }

  const draft = payload as Record<string, unknown>;
  const publishedUrl = typeof draft.publishedUrl === "string" ? draft.publishedUrl : "";
  const status = typeof draft.status === "string" ? draft.status.toLowerCase() : "";
  if (!publishedUrl && status !== "published") {
    return [];
  }

  const urls: string[] = [];
  collectUrlsFromUnknown(draft.urls, urls);
  const slugs = new Set<string>();
  for (const url of urls) {
    const slug = newsSlugFromSiteUrl(url);
    if (slug) {
      slugs.add(slug);
    }
  }
  return [...slugs];
}

export async function readPostedNewsSlugsFromDrafts(
  directories: readonly string[] = [LINKEDIN_DRAFTS_DIR, X_DRAFTS_DIR],
): Promise<Set<string>> {
  const slugs = new Set<string>();

  for (const directory of directories) {
    let files: string[] = [];
    try {
      files = (await fs.readdir(directory)).filter((name) => name.endsWith(".json"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        continue;
      }
      throw error;
    }

    for (const fileName of files) {
      try {
        const raw = await fs.readFile(path.join(directory, fileName), "utf8");
        for (const slug of collectNewsSlugsFromPublishedDraft(JSON.parse(raw))) {
          slugs.add(slug);
        }
      } catch {
        // Skip unreadable or invalid draft files; cleanup must still run.
      }
    }
  }

  return slugs;
}
