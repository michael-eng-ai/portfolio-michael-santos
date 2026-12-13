/**
 * Auto PR Review provider chain.
 *
 * Mirrors lib/llm-text.ts for the models this workflow calls:
 * OpenAI GPT-6.x via POST /v1/responses (no temperature/top_p/top_logprobs,
 * low reasoning effort, max_output_tokens includes reasoning tokens, status
 * "incomplete" is a failure), then Gemini 4 (low thinking level, thought
 * parts skipped, MAX_TOKENS is a failure), then Groq GPT-OSS.
 *
 * Dependency-free so the workflow can run it with node, without installing
 * the pull request's packages.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** Same reserve as OPENAI_REASONING_HEADROOM in lib/llm-text.ts. */
export const OPENAI_REASONING_HEADROOM = 8192;
/** Same reserve as GEMINI_THINKING_HEADROOM in lib/llm-text.ts. */
export const GEMINI_THINKING_HEADROOM = 8192;
/** Same reserve groqCompletionOptions adds for openai/gpt-oss*. */
export const GPT_OSS_REASONING_HEADROOM = 1024;
/** Visible review budget. Reasoning and thinking tokens sit on top. */
export const REVIEW_ANSWER_BUDGET = 4096;
export const MAX_DIFF_CHARS = 8000;
export const REQUEST_TIMEOUT_MS = 60_000;

export const SYSTEM_INSTRUCTION =
  "You are a senior code reviewer. Be direct and terse.";

export const SKIPPED_REVIEW =
  "Auto PR review skipped: no LLM provider returned a review (check OPENAI/GEMINI/GROQ keys and account billing).";

export type ReviewProvider = "OpenAI" | "Gemini" | "Groq";

export type ReviewTarget = {
  provider: ReviewProvider;
  model: string;
  envKey: "OPENAI_API_KEY" | "GEMINI_API_KEY" | "GROQ_API_KEY";
};

export const REVIEW_TARGETS: readonly ReviewTarget[] = [
  { provider: "OpenAI", model: "gpt-6.3-astra", envKey: "OPENAI_API_KEY" },
  { provider: "OpenAI", model: "gpt-6.2-sol", envKey: "OPENAI_API_KEY" },
  { provider: "Gemini", model: "gemini-4-neon", envKey: "GEMINI_API_KEY" },
  { provider: "Gemini", model: "gemini-4-hydrogen", envKey: "GEMINI_API_KEY" },
  { provider: "Groq", model: "openai/gpt-oss-120b", envKey: "GROQ_API_KEY" },
  { provider: "Groq", model: "openai/gpt-oss-20b", envKey: "GROQ_API_KEY" },
];

export type ReviewEnv = Partial<
  Record<ReviewTarget["envKey"], string | undefined>
>;

export type OpenAiReviewResponse = {
  output_text?: string | null;
  status?: string | null;
  incomplete_details?: { reason?: string | null } | null;
  output?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string | null }>;
  }>;
};

export type GeminiPart = {
  text?: string;
  thought?: boolean;
};

export type GeminiReviewResponse = {
  text?: string;
  candidates?: Array<{
    finishReason?: string;
    content?: { parts?: GeminiPart[] };
  }>;
};

export type GroqReviewResponse = {
  choices?: Array<{
    finish_reason?: string | null;
    message?: { content?: string | null } | null;
  }>;
};

type FetchLike = typeof fetch;

export function clipDiff(diff: string): string {
  return diff.slice(0, MAX_DIFF_CHARS);
}

export function buildReviewPrompt(diff: string): string {
  return [
    "Review this PR diff as a senior data engineer. Focus on: correctness, security, performance, TypeScript best practices. Be concise. Output format: list of findings with severity (critical/warning/info) and line references when possible.",
    "",
    "If the diff looks clean, say so briefly.",
    "",
    "DIFF:",
    clipDiff(diff),
  ].join("\n");
}

/**
 * Responses API body for GPT-6.x. Those models reject temperature, top_p, and
 * top_logprobs. max_output_tokens includes reasoning tokens, so the answer
 * budget gets OPENAI_REASONING_HEADROOM and reasoning.effort stays low
 * (GPT-6.x rejects "none").
 */
export function buildOpenAiReviewBody(model: string, prompt: string) {
  return {
    model,
    input: prompt,
    instructions: SYSTEM_INSTRUCTION,
    max_output_tokens: REVIEW_ANSWER_BUDGET + OPENAI_REASONING_HEADROOM,
    store: false as const,
    reasoning: { effort: "low" as const },
  };
}

/**
 * Native generateContent body. Gemini 4 bills thinking tokens against
 * maxOutputTokens, rejects thinkingBudget, and does not support MINIMAL.
 * LOW plus includeThoughts: false keeps the trace short. Thought parts are
 * still dropped when a response includes them.
 */
export function buildGeminiReviewBody(prompt: string) {
  return {
    systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.4,
      maxOutputTokens: REVIEW_ANSWER_BUDGET + GEMINI_THINKING_HEADROOM,
      thinkingConfig: {
        includeThoughts: false,
        thinkingLevel: "LOW" as const,
      },
    },
  };
}

/**
 * Groq chat completions for openai/gpt-oss*. Reasoning tokens count against
 * max_completion_tokens. max_tokens is omitted; effort stays low.
 */
export function buildGroqReviewBody(model: string, prompt: string) {
  return {
    model,
    messages: [
      { role: "system" as const, content: SYSTEM_INSTRUCTION },
      { role: "user" as const, content: prompt },
    ],
    max_completion_tokens: REVIEW_ANSWER_BUDGET + GPT_OSS_REASONING_HEADROOM,
    reasoning_effort: "low" as const,
    include_reasoning: false as const,
    temperature: 0.2,
  };
}

/** Final assistant text from a Responses API payload. */
export function openAiReviewText(response: OpenAiReviewResponse): string {
  const direct =
    typeof response.output_text === "string" ? response.output_text.trim() : "";
  if (direct) return direct;

  const chunks: string[] = [];
  for (const item of response.output ?? []) {
    if (item.type && item.type !== "message") continue;
    for (const part of item.content ?? []) {
      if (
        (part.type === "output_text" || part.type === "text" || !part.type) &&
        part.text
      ) {
        chunks.push(part.text);
      }
    }
  }
  return chunks.join("").trim();
}

/**
 * status "incomplete" is a failed response even when partial text is present.
 * A max_output_tokens reason is a failure on its own.
 */
export function openAiIncompleteReason(
  response: OpenAiReviewResponse
): string | undefined {
  const reason = response.incomplete_details?.reason?.trim() || undefined;
  if (response.status === "incomplete" || reason === "max_output_tokens") {
    return reason ?? "unknown";
  }
  return undefined;
}

/** Why this Responses payload cannot be posted. Undefined means it is usable. */
export function openAiReviewProblem(
  response: OpenAiReviewResponse
): string | undefined {
  const incomplete = openAiIncompleteReason(response);
  if (incomplete) return `incomplete: ${incomplete}`;

  const status =
    typeof response.status === "string" ? response.status.trim() : "";
  if (status && status !== "completed") return `status ${status}`;
  if (!openAiReviewText(response)) return "no content";
  return undefined;
}

/** Visible answer only. Thought parts are not the review. */
export function geminiReviewText(response: GeminiReviewResponse): string {
  const parts = response.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) {
    return parts
      .filter(part => part.thought !== true && typeof part.text === "string")
      .map(part => part.text ?? "")
      .join("")
      .trim();
  }

  return typeof response.text === "string" ? response.text.trim() : "";
}

export function geminiReviewTruncated(response: GeminiReviewResponse): boolean {
  const reason = String(
    response.candidates?.[0]?.finishReason ?? ""
  ).toUpperCase();
  return reason === "MAX_TOKENS" || reason === "FINISH_REASON_MAX_TOKENS";
}

/** Final answer only. GPT-OSS reasoning inside think tags is ignored. */
export function groqReviewText(
  message: { content?: string | null } | null | undefined
): string {
  const raw = typeof message?.content === "string" ? message.content : "";
  return raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

export function groqReviewTruncated(response: GroqReviewResponse): boolean {
  const reason = String(
    response.choices?.[0]?.finish_reason ?? ""
  ).toLowerCase();
  return reason === "length" || reason === "max_tokens";
}

export function buildComment(text: string, provider: string): string {
  const by = provider === "none" ? "the configured LLM provider" : provider;
  return [
    "**Automated Code Review**",
    "",
    text.trim(),
    "",
    "---",
    `_Automated review by ${by}. Not a substitute for human review._`,
    "",
  ].join("\n");
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return undefined;
  return value as Record<string, unknown>;
}

function errorMessage(payload: unknown): string | undefined {
  const record = asRecord(payload);
  if (!record || !("error" in record) || record.error == null) return undefined;

  const error = record.error;
  if (typeof error === "string") return error.trim() || "request failed";
  const errorRecord = asRecord(error);
  if (!errorRecord) return "request failed";

  if (typeof errorRecord.message === "string" && errorRecord.message.trim()) {
    return errorRecord.message.trim();
  }
  if (typeof errorRecord.status === "string" && errorRecord.status.trim()) {
    return errorRecord.status.trim();
  }
  return "request failed";
}

async function postJson(
  fetchImpl: FetchLike,
  url: string,
  body: unknown,
  headers: Record<string, string>
): Promise<{ ok: true; payload: unknown } | { ok: false; message: string }> {
  try {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const raw = await response.text();
    let payload: unknown = {};
    if (raw.trim()) {
      try {
        payload = JSON.parse(raw) as unknown;
      } catch {
        return { ok: false, message: raw.slice(0, 300) || "invalid JSON" };
      }
    }

    const message = errorMessage(payload);
    if (!response.ok || message) {
      return { ok: false, message: message || `HTTP ${response.status}` };
    }
    return { ok: true, payload };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, message };
  }
}

function endpoint(
  target: ReviewTarget,
  prompt: string
): {
  url: string;
  body: unknown;
  headers: (apiKey: string) => Record<string, string>;
} {
  if (target.provider === "OpenAI") {
    return {
      url: "https://api.openai.com/v1/responses",
      body: buildOpenAiReviewBody(target.model, prompt),
      headers: apiKey => ({ Authorization: `Bearer ${apiKey}` }),
    };
  }

  if (target.provider === "Gemini") {
    return {
      url: `https://generativelanguage.googleapis.com/v1beta/models/${target.model}:generateContent`,
      body: buildGeminiReviewBody(prompt),
      headers: apiKey => ({ "x-goog-api-key": apiKey }),
    };
  }

  return {
    url: "https://api.groq.com/openai/v1/chat/completions",
    body: buildGroqReviewBody(target.model, prompt),
    headers: apiKey => ({ Authorization: `Bearer ${apiKey}` }),
  };
}

function reviewFromPayload(
  target: ReviewTarget,
  payload: unknown
): { text?: string; problem?: string } {
  if (target.provider === "OpenAI") {
    const response = (asRecord(payload) ?? {}) as OpenAiReviewResponse;
    const problem = openAiReviewProblem(response);
    if (problem) return { problem };
    return { text: openAiReviewText(response) };
  }

  if (target.provider === "Gemini") {
    const response = (asRecord(payload) ?? {}) as GeminiReviewResponse;
    if (geminiReviewTruncated(response))
      return { problem: "truncated: MAX_TOKENS" };
    const text = geminiReviewText(response);
    if (!text) return { problem: "no content" };
    return { text };
  }

  const response = (asRecord(payload) ?? {}) as GroqReviewResponse;
  if (groqReviewTruncated(response)) {
    const reason = String(response.choices?.[0]?.finish_reason ?? "length");
    return { problem: `truncated: ${reason}` };
  }
  const text = groqReviewText(response.choices?.[0]?.message);
  if (!text) return { problem: "no content" };
  return { text };
}

/**
 * Try OpenAI, then Gemini 4, then Groq. Any API error, empty output, or
 * truncated output falls through to the next model. Missing keys are skipped.
 */
export async function requestReview(
  diff: string,
  env: ReviewEnv,
  fetchImpl: FetchLike = fetch
): Promise<{ text: string; provider: string }> {
  const prompt = buildReviewPrompt(diff);
  const loggedMissing = new Set<ReviewProvider>();

  for (const target of REVIEW_TARGETS) {
    const apiKey = env[target.envKey]?.trim() ?? "";
    if (!apiKey) {
      if (!loggedMissing.has(target.provider)) {
        console.error(
          `[auto-review] ${target.provider} skipped: ${target.envKey} is not set`
        );
        loggedMissing.add(target.provider);
      }
      continue;
    }

    try {
      const call = endpoint(target, prompt);
      const result = await postJson(
        fetchImpl,
        call.url,
        call.body,
        call.headers(apiKey)
      );
      if (!result.ok) {
        console.error(
          `[auto-review] ${target.provider} ${target.model} failed: ${result.message}`
        );
        continue;
      }

      const review = reviewFromPayload(target, result.payload);
      if (!review.text) {
        console.error(
          `[auto-review] ${target.provider} ${target.model} failed: ${review.problem ?? "no content"}`
        );
        continue;
      }

      return {
        text: review.text,
        provider: `${target.provider} (${target.model})`,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(
        `[auto-review] ${target.provider} ${target.model} failed: ${message}`
      );
    }
  }

  return { text: SKIPPED_REVIEW, provider: "none" };
}

export async function writeReviewComment(
  diffPath: string,
  commentPath: string,
  env: ReviewEnv,
  fetchImpl?: FetchLike
): Promise<void> {
  const bytes = await readFile(diffPath);
  const diff = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  const result = await requestReview(diff, env, fetchImpl);
  if (result.provider !== "none") {
    console.error(`[auto-review] review produced by ${result.provider}`);
  }
  await writeFile(
    commentPath,
    buildComment(result.text, result.provider),
    "utf8"
  );
}

function isDirectExecution(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  return import.meta.url === pathToFileURL(path.resolve(entry)).href;
}

async function main(): Promise<void> {
  const diffPath = process.env.DIFF_PATH?.trim();
  const commentPath = process.env.COMMENT_PATH?.trim();
  if (!diffPath || !commentPath) {
    throw new Error("DIFF_PATH and COMMENT_PATH are required.");
  }

  await writeReviewComment(diffPath, commentPath, {
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GROQ_API_KEY: process.env.GROQ_API_KEY,
  });
}

if (isDirectExecution()) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[auto-review] failed: ${message}`);
    process.exit(1);
  });
}
