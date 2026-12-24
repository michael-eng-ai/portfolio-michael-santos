import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { localizeArticleLinks } from "@/lib/article-links";

const contentRoot = path.join(process.cwd(), "content");
const slugs = (folder: string) =>
  new Set(readdirSync(path.join(contentRoot, folder)).map((file) => path.basename(file, path.extname(file))));
const known = { articles: slugs("articles"), projects: slugs("projects") };

function run() {
  const small = { articles: new Set(["a-1"]), projects: new Set(["p-1", "streaming-kafka-fastapi"]) };
  const pt = (text: string) => localizeArticleLinks(text, "pt", small);

  assert.equal(pt("[x](/projects/p-1)"), "[x](/pt/projects/p-1)");
  assert.equal(localizeArticleLinks("[x](/articles/a-1)", "en", small), "[x](/en/articles/a-1)");
  assert.equal(pt("[x](/articles/a-news-item)"), "[x](/pt/news/a-news-item)");
  assert.equal(pt("[x](https://michael.business/news/n-1)"), "[x](/pt/news/n-1)");
  assert.equal(pt("[x](/projects/streaming-radar-api)"), "[x](/pt/projects/streaming-kafka-fastapi)");
  assert.equal(pt("[x](/projects/unknown)"), "[x](/pt/projects)");
  assert.equal(pt("[x](/articles?tag=dbt)"), "[x](/pt/articles?tag=dbt)");

  assert.equal(pt("[x](https://portfolio.example.com/p-1)"), "[x](/pt/projects/p-1)");

  const github = "https://github.com/michael-eng-ai/p-1";
  assert.equal(pt("[x](https://github.com/michael-business/p-1)"), `[x](${github})`);
  assert.equal(pt("[x](https://github.com/michaelbusiness/p-1)"), `[x](${github})`);
  assert.equal(pt("[x](https://github.com/michael/business-p-1)"), `[x](${github})`);

  // Already localized, external and code stay the same.
  for (const same of [
    "[x](/en/projects/p-1)",
    "[x](https://example.com/projects/p-1)",
    "`[x](/projects/p-1)`",
    "```md\n[x](/projects/p-1)\n```",
  ]) {
    assert.equal(pt(same), same);
  }

  // No published article keeps a link without a language.
  let links = 0;
  for (const slug of known.articles) {
    const article = JSON.parse(readFileSync(path.join(contentRoot, "articles", `${slug}.json`), "utf8"));
    for (const locale of ["en", "pt"] as const) {
      const shown = localizeArticleLinks(article.locales[locale].body, locale, known);
      assert.ok(!/\]\((?:https:\/\/michael\.business)?\/(?:articles|news|projects)\b/.test(shown), `${slug} (${locale})`);
      assert.ok(!/github\.com\/(?:michael-business|michaelbusiness|michael)\//.test(shown), `${slug} (${locale})`);
      assert.ok(!/\]\(https?:\/\/[^)\s]*example\.com/.test(shown), `${slug} (${locale})`);
      for (const [, section, target] of shown.matchAll(/\]\(\/(?:en|pt)\/(articles|projects)\/([a-z0-9-]+)/g)) {
        assert.ok(known[section as "articles" | "projects"].has(target), `${slug} (${locale}): ${target}`);
        links += 1;
      }
    }
  }
  assert.ok(links > 0);

  console.log("article-links.test.ts: all assertions passed");
}

run();
