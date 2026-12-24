import type { NewsReference } from "@/lib/content";
import type { Locale } from "@/lib/site";

/**
 * Until December 2026 the news sync filled the Portuguese title and summary
 * with sentences built from the source's name ("InfoQ avança em ..."), so they
 * said nothing about the news. Rows stored that way still exist.
 */
const TEMPLATE_VERBS = [
  "avança em",
  "traz nova perspectiva sobre",
  "reforça evolução em",
  "amplia visão sobre",
  "publica atualização sobre",
  "destaca mudança em",
  "aponta tendência em",
  "apresenta novidade em",
];

type NewsText = Pick<NewsReference, "sourceName" | "locales">;

export function hasTemplateTitle({ sourceName, locales }: NewsText) {
  return TEMPLATE_VERBS.some((verb) => locales.pt.title.startsWith(`${sourceName} ${verb} `));
}

/** Show the published headline and excerpt in place of a template sentence. */
export function withOriginalText<T extends NewsText>(item: T): T {
  if (!hasTemplateTitle(item)) {
    return item;
  }

  const { en, pt } = item.locales;
  const hasExcerpt = !en.summary.startsWith(`A new ${item.sourceName} update on `);

  return {
    ...item,
    locales: {
      ...item.locales,
      pt: { ...pt, title: en.title, summary: hasExcerpt ? en.summary : pt.summary },
    },
  };
}

/** True when a Portuguese page shows this news in the language it was published in. */
export function isUntranslated({ locales }: Pick<NewsReference, "locales">, locale: Locale) {
  return locale === "pt" && locales.pt.title === locales.en.title;
}
