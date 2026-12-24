import translations from "@/content/article-translations.json";

type ArticleText = { slug: string; locales: { en: { body: string }; pt: { body: string } } };

const englishBodies: Record<string, string | undefined> = translations;

/**
 * An article published with the Portuguese text in both languages gets its
 * English text here, for the site pages only: a push that touches
 * `content/articles` makes the Social Distribution workflow post to LinkedIn.
 * Once the article file has its own English text, that text is the one shown.
 */
export function translateArticleBody<T extends ArticleText>(article: T): T {
  const body = englishBodies[article.slug];
  if (!body || article.locales.en.body !== article.locales.pt.body) {
    return article;
  }

  return { ...article, locales: { ...article.locales, en: { ...article.locales.en, body } } };
}
