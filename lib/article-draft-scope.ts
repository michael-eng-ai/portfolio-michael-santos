import { promises as fs } from "node:fs";
import path from "node:path";

export const GENERATED_ARTICLE_SLUG_PATH = path.join(process.cwd(), ".generated-article-slug");
export const ARTICLE_COVER_STATUS_PATH = path.join(process.cwd(), ".article-cover-status");

/**
 * When the Article Draft Pipeline has just created one article, later social
 * draft generators should only rewrite that article's drafts instead of the
 * whole catalog. Content Pipeline does not write these files, so it still
 * refreshes every draft.
 */
export async function readArticleDraftScopeSlug(): Promise<string | null> {
  const fromExplicit = await readFirstLine(GENERATED_ARTICLE_SLUG_PATH);
  if (fromExplicit) {
    return fromExplicit;
  }

  // Fallback: generateDailyArticle already writes the slug on line 2 of the
  // cover-status file when a cover was produced or marked missing.
  const coverStatus = await readNthLine(ARTICLE_COVER_STATUS_PATH, 2);
  return coverStatus;
}

async function readFirstLine(filePath: string): Promise<string | null> {
  return readNthLine(filePath, 1);
}

async function readNthLine(filePath: string, lineNumber: number): Promise<string | null> {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const line = raw.split(/\r?\n/)[lineNumber - 1]?.trim() ?? "";
    return line || null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw error;
  }
}
