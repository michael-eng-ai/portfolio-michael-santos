import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { translateArticleBody } from "@/lib/article-translations";

const folder = path.join(process.cwd(), "content", "articles");

function run() {
  // No article shows the same body in both languages on the site.
  for (const file of readdirSync(folder).filter((name) => name.endsWith(".json"))) {
    const article = translateArticleBody(JSON.parse(readFileSync(path.join(folder, file), "utf8")));
    assert.notEqual(article.locales.en.body, article.locales.pt.body, file);
  }

  // An article that already has its own English text keeps it.
  const slug = "genie-code-da-databricks-a-revolucao-da-ia-agentica-na-engenharia-de-dados";
  const own = { slug, locales: { en: { body: "Own text" }, pt: { body: "Texto" } } };
  assert.equal(translateArticleBody(own), own);

  console.log("article-translations.test.ts: all assertions passed");
}

run();
