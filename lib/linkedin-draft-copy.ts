import { Locale } from "@/lib/site";

export type LinkedinDraftSourceType = "article" | "project";

const GENERIC_PROOF_LINES = [
  "Operational proof is in the GitHub repository referenced in this post.",
  "A prova operacional está no repositório GitHub referenciado neste post.",
];

function normalizeComparable(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\u00c0-\u024f]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function firstSentence(text: string): string {
  const cleaned = collapseWhitespace(text);
  if (!cleaned) {
    return "";
  }

  const match = cleaned.match(/^(.+?[.!?])(\s|$)/);
  return (match?.[1] ?? cleaned).trim();
}

function looksLikeHeadline(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) {
    return true;
  }

  // Headlines often use a colon and omit sentence punctuation.
  if (/:/.test(trimmed) && !/[.!?]$/.test(trimmed)) {
    return true;
  }

  // Very short fragments without verbs tend to be titles, not pressure statements.
  return trimmed.length < 40 && !/[.!?]$/.test(trimmed);
}

function topicFromTitle(title: string): string {
  const primary = title.split(":")[0]?.trim() || title.trim();
  return primary.replace(/\s+/g, " ").trim();
}

/**
 * Drop the leftover generic "proof is on GitHub" line. The CTA already
 * points to GitHub, so this sentence was showing up as filler in published posts.
 */
export function stripGenericProofLine(text: string): string {
  let result = text;
  for (const line of GENERIC_PROOF_LINES) {
    const escaped = line.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    result = result.replace(new RegExp(escaped, "gi"), "");
  }
  return result.replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * If the body opens with the hook (the first-sentence duplication seen on
 * the English PostgreSQL and ZSTD posts), keep only the remainder.
 */
export function stripLeadingHook(body: string, hook: string): string {
  const trimmedBody = collapseWhitespace(body);
  const trimmedHook = collapseWhitespace(hook);

  if (!trimmedBody) {
    return "";
  }
  if (!trimmedHook) {
    return trimmedBody;
  }

  if (normalizeComparable(trimmedBody) === normalizeComparable(trimmedHook)) {
    return "";
  }

  if (trimmedBody.startsWith(trimmedHook)) {
    return trimmedBody
      .slice(trimmedHook.length)
      .replace(/^[\s,.;:–—-]+/, "")
      .trim();
  }

  const leading = firstSentence(trimmedBody);
  if (
    leading &&
    normalizeComparable(leading) === normalizeComparable(trimmedHook)
  ) {
    return trimmedBody
      .slice(leading.length)
      .replace(/^[\s,.;:–—-]+/, "")
      .trim();
  }

  return trimmedBody;
}

/**
 * Assemble the text that goes in shareCommentary. Sanitizes already-generated
 * drafts (duplicate hook + generic proof line) and never appends site or
 * GitHub URLs — those belong on the ARTICLE card so LinkedIn can show a preview
 * instead of a raw lnkd.in link.
 */
export function buildLinkedinShareCommentary({
  hook,
  body,
  cta,
}: {
  hook: string;
  body: string;
  cta: string;
}): string {
  const cleanedHook = hook.trim();
  const cleanedBody = stripLeadingHook(
    stripGenericProofLine(body),
    cleanedHook
  );
  const cleanedCta = cta.trim();

  return [cleanedHook, cleanedBody, cleanedCta].filter(Boolean).join("\n\n");
}

/**
 * LinkedIn hook: business pressure / market insight — never a raw title copy.
 * Aligns with CONTENT_CHANNEL_SYSTEM.md (pressure → response → proof → CTA).
 */
export function buildLinkedinHook({
  locale,
  sourceType,
  title,
  excerpt,
}: {
  locale: Locale;
  sourceType: LinkedinDraftSourceType;
  title: string;
  excerpt: string;
}): string {
  const insight = firstSentence(excerpt);
  const titleNorm = normalizeComparable(title);
  const insightNorm = normalizeComparable(insight);

  // A first sentence may start with the title and still be a usable hook
  // ("{Title} crash pod workers..."). Only reject an exact title copy or a
  // headline-like fragment; the generic "business pressure" fallback is last.
  if (
    insight &&
    insightNorm !== titleNorm &&
    !looksLikeHeadline(insight)
  ) {
    return insight;
  }

  const topic = topicFromTitle(title);

  if (locale === "pt") {
    return sourceType === "project"
      ? `${topic} só importa se aguentar pressão real de entrega.`
      : `A pressão de negócio por trás de ${topic} está acelerando mais rápido do que a maioria dos stacks de dados consegue absorver.`;
  }

  return sourceType === "project"
    ? `${topic} only matters if it survives real delivery pressure.`
    : `The business pressure behind ${topic} is accelerating faster than most data stacks can absorb.`;
}

/**
 * Body: remaining excerpt after the hook. The CTA already covers the GitHub proof.
 */
export function buildLinkedinBody({
  excerpt,
  hook,
}: {
  excerpt: string;
  hook: string;
}): string {
  const core = collapseWhitespace(excerpt);
  return stripLeadingHook(stripGenericProofLine(core), hook);
}

/**
 * CTA: one specific next step (article case or project case) — not a generic blurb.
 */
export function buildLinkedinCta({
  locale,
  sourceType,
  hasProof,
}: {
  locale: Locale;
  sourceType: LinkedinDraftSourceType;
  hasProof: boolean;
}): string {
  if (locale === "pt") {
    if (sourceType === "article") {
      return hasProof
        ? "Leia o artigo completo no site e abra o GitHub como prova operacional."
        : "Leia o artigo completo no site para o breakdown completo.";
    }

    return hasProof
      ? "Abra o case do projeto no site e inspecione a implementação no GitHub."
      : "Abra o case do projeto no site para os detalhes de entrega.";
  }

  if (sourceType === "article") {
    return hasProof
      ? "Read the full article on the site, then open GitHub for operational proof."
      : "Read the full article on the site for the complete breakdown.";
  }

  return hasProof
    ? "Open the project case on the site and inspect the GitHub implementation."
    : "Open the project case on the site for the delivery details.";
}

export function buildLinkedinLocaleCopy({
  locale,
  sourceType,
  title,
  excerpt,
  hasProof,
}: {
  locale: Locale;
  sourceType: LinkedinDraftSourceType;
  title: string;
  excerpt: string;
  hasProof: boolean;
}) {
  const hook = buildLinkedinHook({ locale, sourceType, title, excerpt });
  return {
    hook,
    body: buildLinkedinBody({ excerpt, hook }),
    cta: buildLinkedinCta({ locale, sourceType, hasProof }),
  };
}
