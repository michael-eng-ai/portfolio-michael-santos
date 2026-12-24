import assert from "node:assert/strict";

import {
  buildTranslationPrompt,
  keepTranslation,
  needsTranslation,
  parseTranslations,
} from "@/lib/news-translation";

function news(slug: string, pt: string, en = `Title ${slug}`, ptSummary = pt === en ? `Summary ${slug}` : "Resumo") {
  return {
    slug,
    sourceName: "InfoQ",
    locales: {
      en: { title: en, summary: `Summary ${slug}`, whyItMatters: "W" },
      pt: { title: pt, summary: ptSummary, whyItMatters: "P" },
    },
  };
}

function run() {
  assert.ok(needsTranslation(news("a", "Title a")));
  assert.ok(needsTranslation(news("a", "InfoQ avança em arquitetura")));
  assert.ok(!needsTranslation(news("a", "Título a")));
  // A headline that is the same in both languages is not sent again.
  assert.ok(!needsTranslation(news("a", "Title a", "Title a", "Resumo traduzido")));
  assert.ok(needsTranslation(news("a", "Title a", "Title a", "Publicação. Leia o texto completo na fonte original.")));

  const items = [news("a", "Title a"), news("b", "Title b")];
  const prompt = buildTranslationPrompt(items);
  assert.ok(prompt.includes("Title a") && prompt.includes("Summary b"));

  const parsed = parseTranslations(
    '```json\n{"items":[{"n":1,"title":" Título a ","summary":"Resumo a"},{"n":2,"title":"","summary":"x"},{"n":9,"title":"t","summary":"s"}]}\n```',
    items,
  );
  assert.deepEqual([...parsed], [["a", { title: "Título a", summary: "Resumo a" }]]);
  assert.throws(() => parseTranslations("sorry", items));

  // The next sync keeps the translation, unless the source changed its headline.
  const synced = news("a", "Title a");
  const stored = news("a", "Título a").locales;
  assert.equal(keepTranslation(synced, stored).pt.title, "Título a");
  assert.equal(keepTranslation(synced, news("a", "Título a", "Older title").locales).pt.title, "Title a");
  assert.equal(keepTranslation(synced, news("a", "InfoQ avança em arquitetura").locales).pt.title, "Title a");
  assert.equal(keepTranslation(synced, null).pt.title, "Title a");

  console.log("news-translation.test.ts: all assertions passed");
}

run();
