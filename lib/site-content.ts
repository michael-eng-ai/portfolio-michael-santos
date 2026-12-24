import { restoreArticleAccents } from "@/lib/article-accents";
import { translateArticleBody } from "@/lib/article-translations";
import {
  type Article,
  type NewsReference,
  getArticles as loadArticles,
  getNewsReferenceBySlug as loadNewsReferenceBySlug,
  getNewsReferences as loadNewsReferences,
} from "@/lib/content";
import { withOriginalText } from "@/lib/news-original";
import { restorePortugueseDiacritics } from "@/lib/portuguese-text";

/**
 * What the site pages show. Same data as `@/lib/content`, with the Portuguese
 * accents restored, the one untranslated article in English and the published
 * headlines in place of template sentences. The content scripts and the social publishers keep reading
 * `@/lib/content`, so nothing they post or compare changes here.
 */
function restoreCategory<T extends { pt: string }>(category: T): T {
  return { ...category, pt: restorePortugueseDiacritics(category.pt) };
}

function forSite(source: Article): Article {
  const article = translateArticleBody(source);

  return {
    ...article,
    category: restoreCategory(article.category),
    locales: {
      ...article.locales,
      pt: restoreArticleAccents(article.slug, article.locales.pt),
    },
  };
}

function newsForSite(source: NewsReference): NewsReference {
  const item = withOriginalText(source);
  const { pt } = item.locales;

  return {
    ...item,
    category: item.category ? restoreCategory(item.category) : item.category,
    locales: {
      ...item.locales,
      // The KDnuggets feed template has this one word without its accent.
      pt: { ...pt, whyItMatters: pt.whyItMatters.replace(/\bpraticos\b/g, "práticos") },
    },
  };
}

export async function getArticles() {
  return (await loadArticles()).map(forSite);
}

export async function getArticleBySlug(slug: string) {
  return (await getArticles()).find((entry) => entry.slug === slug) ?? null;
}

export async function getNewsReferences() {
  return (await loadNewsReferences()).map(newsForSite);
}

export async function getNewsReferenceBySlug(slug: string) {
  const item = await loadNewsReferenceBySlug(slug);
  return item ? newsForSite(item) : null;
}
