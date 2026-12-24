import { Type, type Schema } from "@google/genai";

import type { NewsReference } from "@/lib/content";
import { getRequiredWriteDatabaseEnvKeys, listActiveNewsRows, updateNewsRowBySlug } from "@/lib/database";
import { generateText } from "@/lib/llm-text";
import { isDailyTrendBriefingSlug } from "@/lib/news-retention";
import {
  ANSWER_TOKENS,
  BATCH_SIZE,
  MAX_BATCHES,
  TRANSLATION_FALLBACK_MODEL,
  TRANSLATION_MODEL,
  buildTranslationPrompt,
  needsTranslation,
  parseTranslations,
} from "@/lib/news-translation";
import { chunkArray, toErrorMessage } from "@/lib/runtime";

const TRANSLATION_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          n: { type: Type.INTEGER },
          title: { type: Type.STRING },
          summary: { type: Type.STRING },
        },
        required: ["n", "title", "summary"],
      },
    },
  },
  required: ["items"],
};

async function main(): Promise<void> {
  const missing = [...getRequiredWriteDatabaseEnvKeys(), "GEMINI_API_KEY"].filter((key) => !process.env[key]);
  if (missing.length > 0) {
    console.warn(`Skipping news translation; missing env vars: ${missing.join(", ")}`);
    return;
  }

  // This process only: the site default is a model that costs ten times more.
  process.env.GEMINI_MODEL = TRANSLATION_MODEL;
  process.env.GEMINI_FALLBACK_MODEL = TRANSLATION_FALLBACK_MODEL;

  const pending = (await listActiveNewsRows())
    .map((row) => ({
      slug: String(row.slug),
      sourceName: String(row.source_name),
      locales: row.locales as NewsReference["locales"],
    }))
    .filter((item) => !isDailyTrendBriefingSlug(item.slug) && needsTranslation(item))
    .slice(0, BATCH_SIZE * MAX_BATCHES);

  let translated = 0;
  for (const batch of chunkArray(pending, BATCH_SIZE)) {
    try {
      // Pinned provider: without it, a failure would move on to a more expensive one.
      const { text, model } = await generateText({
        prompt: buildTranslationPrompt(batch),
        maxTokens: ANSWER_TOKENS,
        provider: "gemini",
        responseSchema: TRANSLATION_SCHEMA,
      });
      const translations = parseTranslations(text, batch);
      console.log(`${model}: ${translations.size}/${batch.length} translated`);

      for (const item of batch) {
        const translation = translations.get(item.slug);
        if (translation) {
          await updateNewsRowBySlug(item.slug, {
            locales: { ...item.locales, pt: { ...item.locales.pt, ...translation } },
          });
          translated += 1;
        }
      }
    } catch (error) {
      // The pages keep the original headline, and a later run tries again.
      console.warn(`Skipped a batch of ${batch.length} news: ${toErrorMessage(error)}`);
    }
  }

  console.log(`TRANSLATED: ${translated}/${pending.length} news into Portuguese`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
