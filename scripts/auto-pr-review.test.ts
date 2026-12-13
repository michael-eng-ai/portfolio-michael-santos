import { describe, expect, it, vi } from "vitest";

import {
  GEMINI_THINKING_HEADROOM,
  OPENAI_REASONING_HEADROOM,
  buildOpenAiResponsesBody,
  geminiAnswerText,
  geminiMaxOutputTokens,
  geminiResponseTruncated,
  geminiThinkingConfig,
  groqCompletionOptions,
  groqFinalContent,
  openAiIncompleteReason as libraryIncompleteReason,
  openAiResponseText,
} from "../lib/llm-text";
import {
  GEMINI_THINKING_HEADROOM as REVIEW_GEMINI_HEADROOM,
  GPT_OSS_REASONING_HEADROOM,
  OPENAI_REASONING_HEADROOM as REVIEW_OPENAI_HEADROOM,
  REVIEW_ANSWER_BUDGET,
  REVIEW_TARGETS,
  SKIPPED_REVIEW,
  SYSTEM_INSTRUCTION,
  buildComment,
  buildGeminiReviewBody,
  buildGroqReviewBody,
  buildOpenAiReviewBody,
  buildReviewPrompt,
  geminiReviewText,
  geminiReviewTruncated,
  groqReviewText,
  openAiIncompleteReason,
  openAiReviewText,
  requestReview,
} from "./auto-pr-review";

const KEYS = {
  OPENAI_API_KEY: "openai-key",
  GEMINI_API_KEY: "gemini-key",
  GROQ_API_KEY: "groq-key",
};

type RecordedCall = {
  url: string;
  body: Record<string, unknown>;
  headers: Headers;
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function recorder(
  handler: (call: RecordedCall, index: number) => Response | Promise<Response>
) {
  const calls: RecordedCall[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    const call: RecordedCall = {
      url: String(input),
      body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>,
      headers: new Headers(init?.headers),
    };
    calls.push(call);
    return handler(call, calls.length - 1);
  };
  return { calls, fetchImpl };
}

describe("auto PR review chain", () => {
  it("calls OpenAI, then Gemini 4, then Groq, and does not call Kimi", () => {
    expect(
      REVIEW_TARGETS.map(target => `${target.provider}:${target.model}`)
    ).toEqual([
      "OpenAI:gpt-6.3-astra",
      "OpenAI:gpt-6.2-sol",
      "Gemini:gemini-4-neon",
      "Gemini:gemini-4-hydrogen",
      "Groq:openai/gpt-oss-120b",
      "Groq:openai/gpt-oss-20b",
    ]);
    expect(REVIEW_TARGETS.map(target => target.envKey)).toEqual([
      "OPENAI_API_KEY",
      "OPENAI_API_KEY",
      "GEMINI_API_KEY",
      "GEMINI_API_KEY",
      "GROQ_API_KEY",
      "GROQ_API_KEY",
    ]);
    expect(JSON.stringify(REVIEW_TARGETS)).not.toMatch(/kimi/i);
  });

  it("matches the OpenAI Responses body used by lib/llm-text.ts", () => {
    expect(REVIEW_OPENAI_HEADROOM).toBe(OPENAI_REASONING_HEADROOM);
    const prompt = buildReviewPrompt("diff --git a/a.ts b/a.ts");
    const body = buildOpenAiReviewBody("gpt-6.3-astra", prompt);
    expect(body).toEqual(
      buildOpenAiResponsesBody(
        {
          prompt,
          systemInstruction: SYSTEM_INSTRUCTION,
          maxTokens: REVIEW_ANSWER_BUDGET,
          temperature: 0.7,
        },
        "gpt-6.3-astra"
      )
    );
    expect(body).not.toHaveProperty("temperature");
    expect(body).not.toHaveProperty("top_p");
    expect(body).not.toHaveProperty("top_logprobs");
    expect(body.max_output_tokens).toBe(
      REVIEW_ANSWER_BUDGET + OPENAI_REASONING_HEADROOM
    );
    expect(body.reasoning).toEqual({ effort: "low" });

    const sol = buildOpenAiReviewBody("gpt-6.2-sol", prompt);
    expect(sol).not.toHaveProperty("temperature");
    expect(sol.reasoning).toEqual({ effort: "low" });
  });

  it("matches Gemini 4 thinking headroom and Groq GPT-OSS completion options", () => {
    expect(REVIEW_GEMINI_HEADROOM).toBe(GEMINI_THINKING_HEADROOM);
    const gemini = buildGeminiReviewBody("review this");
    expect(gemini.generationConfig.maxOutputTokens).toBe(
      geminiMaxOutputTokens("gemini-4-neon", REVIEW_ANSWER_BUDGET)
    );
    expect(gemini.generationConfig.thinkingConfig).toEqual(
      geminiThinkingConfig("gemini-4-neon")
    );
    expect(gemini.generationConfig.thinkingConfig).toEqual({
      includeThoughts: false,
      thinkingLevel: "LOW",
    });

    const groq = buildGroqReviewBody("openai/gpt-oss-120b", "review this");
    expect(groq).toMatchObject({
      ...groqCompletionOptions("openai/gpt-oss-120b", REVIEW_ANSWER_BUDGET),
      temperature: 0.2,
    });
    expect(groq).not.toHaveProperty("max_tokens");
    expect(groq.max_completion_tokens).toBe(
      REVIEW_ANSWER_BUDGET + GPT_OSS_REASONING_HEADROOM
    );
  });

  it("extracts OpenAI, Gemini, and Groq text the same way as lib/llm-text.ts", () => {
    const openAiSamples = [
      { output_text: "  hello  " },
      {
        output_text: "",
        output: [
          {
            type: "message",
            content: [{ type: "output_text", text: "from parts" }],
          },
        ],
      },
      {
        output_text: "   ",
        output: [
          { type: "reasoning", content: [{ type: "text", text: "hidden" }] },
          {
            type: "message",
            content: [{ type: "output_text", text: "visible" }],
          },
        ],
      },
      {
        status: "incomplete",
        incomplete_details: { reason: "max_output_tokens" },
        output_text: "partial",
      },
      { status: "incomplete", output_text: "partial" },
      { status: "completed", output_text: "done" },
      {
        incomplete_details: { reason: "max_output_tokens" },
        output_text: "partial",
      },
    ];

    for (const sample of openAiSamples) {
      expect(openAiReviewText(sample)).toBe(openAiResponseText(sample));
      expect(openAiIncompleteReason(sample)).toBe(
        libraryIncompleteReason(sample)
      );
    }

    const geminiSamples = [
      {
        candidates: [
          { finishReason: "STOP", content: { parts: [{ text: "ok" }] } },
        ],
      },
      {
        candidates: [
          { finishReason: "MAX_TOKENS", content: { parts: [{ text: "cut" }] } },
        ],
      },
      { candidates: [{ finishReason: "FINISH_REASON_MAX_TOKENS" }] },
      { text: "sdk fallback" },
      {
        candidates: [
          {
            finishReason: "STOP",
            content: {
              parts: [{ thought: true, text: "hide" }, { text: "show" }],
            },
          },
        ],
      },
    ];

    for (const sample of geminiSamples) {
      expect(geminiReviewText(sample)).toBe(geminiAnswerText(sample));
      expect(geminiReviewTruncated(sample)).toBe(
        geminiResponseTruncated(sample)
      );
    }

    const groqMessage = { content: "<think>hidden</think>\n\nLooks good." };
    expect(groqReviewText(groqMessage)).toBe(groqFinalContent(groqMessage));
    expect(groqReviewText(groqMessage)).toBe("Looks good.");
  });

  it("stops at the first successful model and omits sampling params OpenAI rejects", async () => {
    const { calls, fetchImpl } = recorder(() =>
      jsonResponse(200, {
        status: "completed",
        output_text: "No issues.",
      })
    );

    const result = await requestReview("diff", KEYS, fetchImpl);

    expect(result).toEqual({
      text: "No issues.",
      provider: "OpenAI (gpt-6.3-astra)",
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://api.openai.com/v1/responses");
    expect(calls[0]?.headers.get("authorization")).toBe("Bearer openai-key");
    expect(calls[0]?.body).not.toHaveProperty("temperature");
    expect(calls[0]?.body).not.toHaveProperty("top_p");
    expect(calls[0]?.body).not.toHaveProperty("top_logprobs");
    expect(calls[0]?.body).toMatchObject({
      model: "gpt-6.3-astra",
      reasoning: { effort: "low" },
      max_output_tokens: REVIEW_ANSWER_BUDGET + OPENAI_REASONING_HEADROOM,
    });
  });

  it("treats incomplete OpenAI output as a failure and falls through", async () => {
    const { calls, fetchImpl } = recorder((_call, index) => {
      if (index === 0) {
        return jsonResponse(200, {
          status: "incomplete",
          incomplete_details: { reason: "max_output_tokens" },
          output_text: "partial should not be posted",
        });
      }
      return jsonResponse(200, {
        status: "completed",
        output_text: "Reviewed by sol.",
      });
    });

    const result = await requestReview("diff", KEYS, fetchImpl);

    expect(result).toEqual({
      text: "Reviewed by sol.",
      provider: "OpenAI (gpt-6.2-sol)",
    });
    expect(calls.map(call => call.body.model)).toEqual([
      "gpt-6.3-astra",
      "gpt-6.2-sol",
    ]);
    expect(result.text).not.toContain("partial");
  });

  it("falls through API errors, empty output, thought-only Gemini text, and truncated Gemini output", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { calls, fetchImpl } = recorder((_call, index) => {
      if (index === 0)
        return jsonResponse(429, { error: { message: "rate limited" } });
      if (index === 1)
        return jsonResponse(200, { status: "completed", output_text: "   " });
      if (index === 2) {
        return jsonResponse(200, {
          candidates: [
            {
              finishReason: "STOP",
              content: { parts: [{ thought: true, text: "only a thought" }] },
            },
          ],
        });
      }
      if (index === 3) {
        return jsonResponse(200, {
          candidates: [
            {
              finishReason: "MAX_TOKENS",
              content: { parts: [{ text: "truncated review" }] },
            },
          ],
        });
      }
      if (index === 4) {
        return jsonResponse(200, {
          choices: [
            {
              finish_reason: "length",
              message: { content: "<think>reason</think>truncated groq" },
            },
          ],
        });
      }
      return jsonResponse(200, {
        choices: [
          {
            finish_reason: "stop",
            message: { content: "<think>hidden</think>\n\nGroq review." },
          },
        ],
      });
    });

    const result = await requestReview("diff", KEYS, fetchImpl);

    expect(calls.map(call => call.url)).toEqual([
      "https://api.openai.com/v1/responses",
      "https://api.openai.com/v1/responses",
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-4-neon:generateContent",
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent",
      "https://api.groq.com/openai/v1/chat/completions",
      "https://api.groq.com/openai/v1/chat/completions",
    ]);
    expect(calls[2]?.headers.get("x-goog-api-key")).toBe("gemini-key");
    expect(calls[2]?.headers.get("authorization")).toBeNull();
    expect(calls[2]?.url).not.toContain("key=");
    expect(calls[3]?.body).toMatchObject({
      generationConfig: {
        thinkingConfig: { thinkingLevel: "LOW", includeThoughts: false },
      },
    });
    expect(calls[4]?.body).toMatchObject({ model: "openai/gpt-oss-120b" });
    expect(calls[5]?.body).toMatchObject({
      model: "openai/gpt-oss-20b",
      reasoning_effort: "low",
      include_reasoning: false,
    });
    expect(calls[5]?.body).not.toHaveProperty("max_tokens");
    expect(result).toEqual({
      text: "Groq review.",
      provider: "Groq (openai/gpt-oss-20b)",
    });
    expect(result.text).not.toContain("truncated");
    expect(result.text).not.toContain("thought");
    error.mockRestore();
  });

  it("skips providers with no key and posts the skipped notice when all fail", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { calls, fetchImpl } = recorder(() => {
      throw new Error("network down");
    });

    const missingOpenAi = await requestReview(
      "diff",
      {
        GEMINI_API_KEY: "gemini-key",
      },
      fetchImpl
    );
    expect(missingOpenAi.provider).toBe("none");
    expect(calls.map(call => call.url)).toEqual([
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-4-neon:generateContent",
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent",
    ]);
    expect(missingOpenAi.text).toBe(SKIPPED_REVIEW);
    expect(missingOpenAi.text).toContain("OPENAI/GEMINI/GROQ");
    expect(missingOpenAi.text).not.toMatch(/kimi/i);

    const comment = buildComment(missingOpenAi.text, missingOpenAi.provider);
    expect(comment).toContain("**Automated Code Review**");
    expect(comment).toContain(SKIPPED_REVIEW);
    expect(comment).toContain(
      "_Automated review by the configured LLM provider. Not a substitute for human review._"
    );

    const named = buildComment("Ship it.", "OpenAI (gpt-6.3-astra)");
    expect(named).toContain(
      "_Automated review by OpenAI (gpt-6.3-astra). Not a substitute for human review._"
    );
    error.mockRestore();
  });

  it("caps the diff included in the prompt", () => {
    const prompt = buildReviewPrompt("y".repeat(9000));
    expect(prompt).toContain("y".repeat(8000));
    expect(prompt).not.toContain("y".repeat(8001));
  });
});
