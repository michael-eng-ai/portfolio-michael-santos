import corrections from "@/content/article-accents.json";

type LocalizedArticle = { title: string; excerpt: string; body: string };

const correctionsBySlug: Record<string, LocalizedArticle | undefined> = corrections;

export function stripAccents(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/**
 * Some older articles were written in Portuguese without accents. The files in
 * `content/articles` stay as they are, because a push that touches them makes
 * the Social Distribution workflow publish to LinkedIn. The accented text lives
 * in `content/article-accents.json`, and only the site pages use it.
 *
 * Each field is replaced only while both versions say the same thing apart from
 * accents, so a later edit to the article always wins over an old correction.
 */
export function restoreArticleAccents<T extends LocalizedArticle>(slug: string, text: T): T {
  const corrected = correctionsBySlug[slug];
  if (!corrected) {
    return text;
  }

  const pick = (original: string, accented: string) =>
    stripAccents(original) === stripAccents(accented) ? accented : original;

  return {
    ...text,
    title: pick(text.title, corrected.title),
    excerpt: pick(text.excerpt, corrected.excerpt),
    body: pick(text.body, corrected.body),
  };
}
