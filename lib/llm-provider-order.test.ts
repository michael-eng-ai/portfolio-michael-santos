import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { generateText } from "@/lib/llm-text";

/** The models a workflow step sets, read from the file so the test follows it. */
function workflowModels(file: string): Record<string, string> {
  const source = readFileSync(`.github/workflows/${file}`, "utf8");
  const entries = [...source.matchAll(/^\s+(LLM_PROVIDER|(?:OPENAI|GEMINI)_(?:FALLBACK_)?MODEL): (\S+)$/gm)];
  return Object.fromEntries(entries.map(([, key, value]) => [key, value]));
}

/** Answers from Groq only: OpenAI is out of credit and Gemini refuses the key. */
function groqOnlyFetch(calls: string[]): typeof fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as { model?: string }) : {};
    const json = (status: number, value: unknown) =>
      new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });

    if (url.hostname === "api.openai.com") {
      calls.push(String(body.model));
      return json(400, { error: { message: "Billing hard limit has been reached", type: "invalid_request_error" } });
    }
    if (url.hostname === "api.groq.com") {
      calls.push(String(body.model));
      return json(200, { choices: [{ message: { role: "assistant", content: "ok" } }] });
    }

    calls.push(url.pathname.split("/").pop()!.split(":")[0]);
    return json(403, { error: { code: 403, message: "Permission denied", status: "PERMISSION_DENIED" } });
  };
}

async function run() {
  const originalFetch = globalThis.fetch;
  const originalWarn = console.warn;
  console.warn = () => {};
  const keys = { OPENAI_API_KEY: "test", GEMINI_API_KEY: "test", GROQ_API_KEY: "test" };

  try {
    for (const file of ["news-sync.yml", "article-draft-pipeline.yml"]) {
      const models = workflowModels(file);
      assert.equal(models.LLM_PROVIDER, "openai", file);
      Object.assign(process.env, keys, models);

      const calls: string[] = [];
      globalThis.fetch = groqOnlyFetch(calls);
      const result = await generateText({ prompt: "write", maxTokens: 16 });

      assert.deepEqual(calls, [
        models.OPENAI_MODEL,
        models.OPENAI_FALLBACK_MODEL,
        models.GEMINI_MODEL,
        models.GEMINI_FALLBACK_MODEL,
        "openai/gpt-oss-120b",
      ], file);
      assert.equal(result.provider, "groq");
    }
  } finally {
    globalThis.fetch = originalFetch;
    console.warn = originalWarn;
  }

  console.log("llm-provider-order.test.ts: all assertions passed");
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
