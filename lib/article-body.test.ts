import assert from "node:assert/strict";

import {
  hasLiteralMarkdownNewlines,
  unescapeLiteralMarkdownNewlines,
} from "@/lib/article-body";

function run() {
  const broken =
    "A production incident spiked latency.\\n\\n## Why temporal tables help\\nUse a compact history.\\n```sql\\nSELECT 1;\\n```\\n- Keep history short.";

  assert.equal(hasLiteralMarkdownNewlines(broken), true);

  const fixed = unescapeLiteralMarkdownNewlines(broken);
  assert.equal(fixed.includes("\\n"), false);
  assert.match(fixed, /\n## Why temporal tables help\n/);
  assert.match(fixed, /\n```sql\nSELECT 1;\n```\n/);
  assert.equal(hasLiteralMarkdownNewlines(fixed), false);

  const pythonCode = [
    "Heal the schema with an MCP tool:\n",
    "```python\n",
    '    return "\\n".join(alter_statements)\n',
    "```\n",
    "Then re-run the quality checks.",
  ].join("");

  assert.equal(hasLiteralMarkdownNewlines(pythonCode), false);
  assert.equal(unescapeLiteralMarkdownNewlines(pythonCode), pythonCode);
  assert.match(pythonCode, /"\\n"\.join/);

  const alreadyFine =
    "Opening paragraph.\n\n## A real heading\n\nMore text.\n```sql\nSELECT 1;\n```\n";
  assert.equal(hasLiteralMarkdownNewlines(alreadyFine), false);
  assert.equal(unescapeLiteralMarkdownNewlines(alreadyFine), alreadyFine);

  console.log("article-body.test.ts: all assertions passed");
}

run();
