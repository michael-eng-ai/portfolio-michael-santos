import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { restoreArticleAccents, stripAccents } from "@/lib/article-accents";

const contentRoot = path.join(process.cwd(), "content");
const readJson = (...parts: string[]) => JSON.parse(readFileSync(path.join(contentRoot, ...parts), "utf8"));
const codeBlocks = (body: string) => body.match(/```[\s\S]*?```/g) ?? [];

function run() {
  const corrections = readJson("article-accents.json");

  for (const slug of Object.keys(corrections)) {
    const original = readJson("articles", `${slug}.json`).locales.pt;
    const restored = restoreArticleAccents(slug, original);

    assert.equal(stripAccents(restored.body), stripAccents(original.body), slug);
    assert.deepEqual(codeBlocks(restored.body), codeBlocks(original.body), `${slug}: code must not change`);
    assert.ok(!/\b(nao|voce|producao|governanca)\b/i.test(restored.body.replace(/```[\s\S]*?```|`[^`\n]*`/g, "")), slug);
  }

  // An article edited after its correction keeps the new words.
  const [slug] = Object.keys(corrections);
  const edited = { title: "Novo titulo", excerpt: "Novo resumo", body: "Novo texto" };
  assert.deepEqual(restoreArticleAccents(slug, edited), edited);
  assert.deepEqual(restoreArticleAccents("outro-artigo", edited), edited);

  // Project pages show their Portuguese text as it is in the file.
  for (const file of readdirSync(path.join(contentRoot, "projects"))) {
    const text = JSON.stringify(readJson("projects", file).locales.pt);
    assert.ok(!/\b(nao|voce|producao|governanca|decisao|latencia|ninguem|seguranca)\b/i.test(text), file);
  }

  console.log("article-accents.test.ts: all assertions passed");
}

run();
