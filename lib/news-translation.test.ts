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

  // "Open-weight" is not open source: a stored mix-up is translated again, and a new one is refused.
  const openWeight = "Claude boosted an open-weight AI agent";
  const wrong = news("a", "Claude melhorou um agente de IA de código aberto", openWeight);
  assert.ok(needsTranslation(wrong));
  assert.equal(keepTranslation(news("a", openWeight, openWeight), wrong.locales).pt.title, openWeight);
  assert.ok(!needsTranslation(news("a", "Claude melhorou um agente de IA de pesos abertos", openWeight)));
  assert.ok(!needsTranslation(news("a", "Um agente de código aberto", "An open-source agent")));
  assert.ok(!needsTranslation(news("a", "Pesos abertos ou código aberto?", "Open-weight or open source?")));
  const answer = (title: string) => JSON.stringify({ items: [{ n: 1, title, summary: "Resumo" }] });
  assert.equal(parseTranslations(answer("Um agente de código aberto"), [wrong]).size, 0);
  assert.equal(parseTranslations(answer("Um agente de pesos abertos"), [wrong]).size, 1);

  // A video shot is not a screen capture. The mix-up can be in the summary alone.
  const shot = news("s", "Um agente que edita vídeos", "An agent that edits videos");
  shot.locales.en.summary = "Plain files as memory and a shot review page.";
  shot.locales.pt.summary = "Arquivos simples como memória e uma página de revisão de captura.";
  assert.ok(needsTranslation(shot));
  shot.locales.pt.summary = "Arquivos simples como memória e uma página de revisão de cenas.";
  assert.ok(!needsTranslation(shot));
  assert.ok(!needsTranslation(news("a", "Captura de tela com IA", "Screenshot tools with AI")));
  assert.ok(!needsTranslation(news("a", "Captura de dados em um exemplo", "One-shot data capture")));

  console.log("news-translation.test.ts: all assertions passed");
}

run();
