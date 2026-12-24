import assert from "node:assert/strict";

import { hasTemplateTitle, isUntranslated, withOriginalText } from "@/lib/news-original";

function news(ptTitle: string, enSummary = "Dapr 1.16 adds durable workflows.") {
  return {
    sourceName: "InfoQ",
    locales: {
      en: { title: "Dapr 1.16 Released", summary: enSummary, whyItMatters: "W" },
      pt: { title: ptTitle, summary: "Atualização da InfoQ sobre arquitetura.", whyItMatters: "P" },
    },
  };
}

function run() {
  const template = news("InfoQ avança em arquitetura de software");
  assert.ok(hasTemplateTitle(template));

  const shown = withOriginalText(template);
  assert.deepEqual(shown.locales.pt, {
    title: "Dapr 1.16 Released",
    summary: "Dapr 1.16 adds durable workflows.",
    whyItMatters: "P",
  });
  assert.equal(template.locales.pt.title, "InfoQ avança em arquitetura de software");
  assert.ok(isUntranslated(shown, "pt"));
  assert.ok(!isUntranslated(shown, "en"));

  // A feed item with no excerpt keeps the Portuguese sentence, not the English one.
  const noExcerpt = withOriginalText(news("InfoQ avança em arquitetura", "A new InfoQ update on architecture. Read it."));
  assert.equal(noExcerpt.locales.pt.title, "Dapr 1.16 Released");
  assert.equal(noExcerpt.locales.pt.summary, "Atualização da InfoQ sobre arquitetura.");

  // Text really written in Portuguese, such as the daily briefing, stays.
  const written = news("Dapr 1.16 chega com fluxos duráveis");
  assert.equal(withOriginalText(written), written);
  assert.ok(!isUntranslated(written, "pt"));

  console.log("news-original.test.ts: all assertions passed");
}

run();
