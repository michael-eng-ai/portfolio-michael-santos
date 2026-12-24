import { Type, type Schema } from "@google/genai";

import type { NewsReference } from "@/lib/content";
import { getRequiredWriteDatabaseEnvKeys, listActiveNewsRows, updateNewsRowBySlug } from "@/lib/database";
import { generateText } from "@/lib/llm-text";
import { isDailyTrendBriefingSlug } from "@/lib/news-retention";
import {
  BATCH_SIZE,
  MAX_BATCHES,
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
  const missing = [...getRequiredWriteDatabaseEnvKeys(), "GROQ_API_KEY"].filter((key) => !process.env[key]);
  if (missing.length > 0) {
    console.warn(`Skipping news translation; missing env vars: ${missing.join(", ")}`);
    return;
  }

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
      // Pinned provider: without it, a Groq failure would fall back to a more expensive model.
      const { text } = await generateText({
        prompt: buildTranslationPrompt(batch),
        maxTokens: 2200,
        temperature: 0.2,
        provider: "groq",
        responseSchema: TRANSLATION_SCHEMA,
      });
      const translations = parseTranslations(text, batch);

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
