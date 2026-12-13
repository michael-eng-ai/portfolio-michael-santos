import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const createMock = vi.hoisted(() => vi.fn());
const responsesCreateMock = vi.hoisted(() => vi.fn());
const generateContentMock = vi.hoisted(() => vi.fn());

vi.mock("openai", () => {
  class OpenAI {
    chat = { completions: { create: createMock } };
    responses = { create: responsesCreateMock };
  }
  return { default: OpenAI };
});

vi.mock("@google/genai", () => {
  class GoogleGenAI {
    models = { generateContent: generateContentMock };
  }
  return { GoogleGenAI };
});

import type { Schema } from "@google/genai";

import {
  DEFAULT_GEMINI_FALLBACK_MODEL,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GROQ_FALLBACK_MODEL,
  DEFAULT_GROQ_MODEL,
  DEFAULT_OPENAI_FALLBACK_MODEL,
  DEFAULT_OPENAI_MODEL,
  GEMINI_THINKING_HEADROOM,
  OPENAI_REASONING_HEADROOM,
  buildOpenAiResponsesBody,
  geminiAnswerText,
  openAiIncompleteReason,
  openAiMaxOutputTokens,
  openAiModelRejectsTemperature,
  geminiMaxOutputTokens,
  geminiRequestConfig,
  geminiThinkingConfig,
  generateText,
  groqCompletionOptions,
  groqFinalContent,
  groqModelsToTry,
  isGroqLlamaModel,
  openAiResponseText,
  resolveBriefingTargets,
  resolveLlmProvider,
} from "@/lib/llm-text";

function notFound(model: string): Error {
  const error = new Error(
    `404 The model \`${model}\` does not exist or you do not have access to it.`,
  );
  error.name = "NotFoundError";
  Object.assign(error, { status: 404, code: "model_not_found" });
  return error;
}

function groqResponse(text: string) {
  return { choices: [{ message: { content: text } }] };
}

describe("Groq model selection", () => {
  beforeEach(() => {
    createMock.mockReset();
    responsesCreateMock.mockReset();
    generateContentMock.mockReset();
    vi.stubEnv("GROQ_API_KEY", "test-groq");
    vi.stubEnv("GEMINI_API_KEY", "test-gemini");
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("OPENAI_MODEL", "");
    vi.stubEnv("OPENAI_FALLBACK_MODEL", "");
    vi.stubEnv("LLM_PROVIDER", "groq");
    vi.stubEnv("GROQ_MODEL", "");
    vi.stubEnv("GROQ_FALLBACK_MODEL", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("defaults to the approved GPT-OSS models", () => {
    expect(DEFAULT_GROQ_MODEL).toBe("openai/gpt-oss-120b");
    expect(DEFAULT_GROQ_FALLBACK_MODEL).toBe("openai/gpt-oss-20b");
    expect(groqModelsToTry()).toEqual([DEFAULT_GROQ_MODEL, DEFAULT_GROQ_FALLBACK_MODEL]);
    expect(groqModelsToTry().some((model) => isGroqLlamaModel(model))).toBe(false);
  });

  it("reads GROQ_MODEL and GROQ_FALLBACK_MODEL", () => {
    vi.stubEnv("GROQ_MODEL", "openai/gpt-oss-20b");
    vi.stubEnv("GROQ_FALLBACK_MODEL", "custom-fallback");
    expect(groqModelsToTry()).toEqual(["openai/gpt-oss-20b", "custom-fallback"]);
  });

  it("does not fall back to a llama model from either env var", () => {
    vi.stubEnv("GROQ_MODEL", "llama-3.3-70b-versatile");
    vi.stubEnv("GROQ_FALLBACK_MODEL", "llama-3.1-8b-instant");
    expect(groqModelsToTry()).toEqual(["openai/gpt-oss-120b", "openai/gpt-oss-20b"]);
    expect(groqModelsToTry("meta-llama/llama-4-scout-17b-16e-instruct")).toEqual([
      "openai/gpt-oss-120b",
      "openai/gpt-oss-20b",
    ]);
  });

  it("does not repeat the primary when GROQ_FALLBACK_MODEL matches it", () => {
    vi.stubEnv("GROQ_MODEL", DEFAULT_GROQ_MODEL);
    vi.stubEnv("GROQ_FALLBACK_MODEL", DEFAULT_GROQ_MODEL);
    expect(groqModelsToTry()).toEqual(["openai/gpt-oss-120b"]);
  });

  it("uses an explicit model alone", () => {
    vi.stubEnv("GROQ_MODEL", "llama-3.3-70b-versatile");
    expect(groqModelsToTry("custom-model")).toEqual(["custom-model"]);
  });

  it("reserves completion tokens for GPT-OSS reasoning and asks for the final answer only", () => {
    expect(groqCompletionOptions("openai/gpt-oss-120b", 2048)).toEqual({
      max_completion_tokens: 3072,
      reasoning_effort: "low",
      include_reasoning: false,
    });
    expect(groqCompletionOptions("custom-model", 512)).toEqual({
      max_tokens: 512,
    });
  });

  it("reads message.content and drops an inlined reasoning trace", () => {
    expect(
      groqFinalContent({
        content: "<think>plan the briefing</think>\n{\"ok\":true}",
        reasoning: "do not return this",
      } as { content: string }),
    ).toBe('{"ok":true}');
    expect(groqFinalContent({ content: null, reasoning: "only reasoning" } as { content: null })).toBe("");
  });

  it("calls openai/gpt-oss-120b for the daily briefing provider", async () => {
    createMock.mockResolvedValue(groqResponse('{"ok":true}'));

    const result = await generateText({
      prompt: "write the briefing",
      maxTokens: 4096,
      responseSchema: {} as never,
    });

    expect(result).toEqual({
      text: '{"ok":true}',
      provider: "groq",
      model: "openai/gpt-oss-120b",
    });
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(createMock.mock.calls[0][0]).toMatchObject({
      model: "openai/gpt-oss-120b",
      max_completion_tokens: 5120,
      reasoning_effort: "low",
      include_reasoning: false,
      response_format: { type: "json_object" },
    });
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("still sends temperature to Groq chat completions", async () => {
    createMock.mockResolvedValue(groqResponse("ok"));

    await generateText({ prompt: "write", temperature: 0.4 });

    expect(createMock.mock.calls[0][0].temperature).toBe(0.4);
  });

  it("falls back to the next Groq model when the first returns 404", async () => {
    createMock.mockImplementation(async (params: { model: string }) => {
      if (params.model === DEFAULT_GROQ_MODEL) throw notFound(params.model);
      return groqResponse("from-20b");
    });

    const result = await generateText({ prompt: "write" });

    expect(result).toEqual({
      text: "from-20b",
      provider: "groq",
      model: "openai/gpt-oss-20b",
    });
    expect(createMock).toHaveBeenCalledTimes(2);
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("falls back to Gemini when every Groq model returns 404", async () => {
    createMock.mockImplementation(async (params: { model: string }) => {
      throw notFound(params.model);
    });
    generateContentMock.mockResolvedValue({ text: "from-gemini" });

    const result = await generateText({ prompt: "write" });

    expect(result).toEqual({
      text: "from-gemini",
      provider: "gemini",
      model: "gemini-4-neon",
    });
    expect(createMock).toHaveBeenCalledTimes(2);
    expect(generateContentMock).toHaveBeenCalledTimes(1);
  });

  it("does not call a llama model when GROQ_MODEL still names one", async () => {
    vi.stubEnv("GROQ_MODEL", "llama-3.3-70b-versatile");
    vi.stubEnv("GROQ_FALLBACK_MODEL", "llama-3.1-8b-instant");
    createMock.mockResolvedValue({
      choices: [{
        message: {
          content: "<think>ignored</think>from-120b",
          reasoning: "ignored reasoning",
        },
      }],
    });

    const result = await generateText({ prompt: "write" });

    expect(result).toEqual({
      text: "from-120b",
      provider: "groq",
      model: "openai/gpt-oss-120b",
    });
    const models = createMock.mock.calls.map((call) => call[0].model as string);
    expect(models).toEqual(["openai/gpt-oss-120b"]);
    expect(models.some((model) => isGroqLlamaModel(model))).toBe(false);
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("uses GROQ_FALLBACK_MODEL when the primary model returns 404", async () => {
    vi.stubEnv("GROQ_FALLBACK_MODEL", "custom-fallback");
    createMock.mockImplementation(async (params: { model: string }) => {
      if (params.model === DEFAULT_GROQ_MODEL) throw notFound(params.model);
      return groqResponse("from-custom");
    });

    const result = await generateText({ prompt: "write" });

    expect(result).toEqual({
      text: "from-custom",
      provider: "groq",
      model: "custom-fallback",
    });
  });

  it("treats a 404 message without a status code as model-not-found", async () => {
    createMock.mockImplementation(async (params: { model: string }) => {
      if (params.model === DEFAULT_GROQ_MODEL) {
        throw new Error("404 The model does not exist or you do not have access to it.");
      }
      return groqResponse("recovered");
    });

    const result = await generateText({ prompt: "write" });
    expect(result.model).toBe("openai/gpt-oss-20b");
  });

  it("does not try another Groq model on rate limits, and does try Gemini", async () => {
    createMock.mockRejectedValue(new Error("429 rate limit exceeded"));
    generateContentMock.mockResolvedValue({ text: "gemini-ok" });

    const result = await generateText({ prompt: "write" });

    expect(result.provider).toBe("gemini");
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it("does not fall back on a non-retryable Groq error", async () => {
    createMock.mockRejectedValue(new Error("400 invalid prompt"));

    await expect(generateText({ prompt: "write" })).rejects.toThrow("400 invalid prompt");
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("does not switch model or provider when the caller pins both", async () => {
    createMock.mockRejectedValue(notFound("retired-model"));

    await expect(
      generateText({ prompt: "write", provider: "groq", model: "retired-model" }),
    ).rejects.toThrow(/does not exist/);
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(createMock.mock.calls[0][0].model).toBe("retired-model");
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("keeps a pinned provider on Groq when every Groq model 404s", async () => {
    createMock.mockImplementation(async (params: { model: string }) => {
      throw notFound(params.model);
    });

    await expect(generateText({ prompt: "write", provider: "groq" })).rejects.toThrow(
      /All configured LLM providers failed/,
    );
    expect(createMock).toHaveBeenCalledTimes(2);
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("falls back from a missing Gemini model to Groq", async () => {
    vi.stubEnv("LLM_PROVIDER", "gemini");
    generateContentMock.mockRejectedValue(notFound("gemini-4-neon"));
    createMock.mockResolvedValue(groqResponse("groq-ok"));

    const result = await generateText({ prompt: "write" });

    expect(result).toEqual({
      text: "groq-ok",
      provider: "groq",
      model: "openai/gpt-oss-120b",
    });
  });
});

describe("OpenAI provider", () => {
  const briefingSchema = {
    type: "OBJECT",
    properties: {
      titleEn: { type: "STRING" },
      tags: { type: "ARRAY", items: { type: "STRING" } },
    },
    required: ["titleEn", "tags"],
  } as Schema;

  beforeEach(() => {
    createMock.mockReset();
    responsesCreateMock.mockReset();
    generateContentMock.mockReset();
    vi.stubEnv("OPENAI_API_KEY", "test-openai");
    vi.stubEnv("GROQ_API_KEY", "test-groq");
    vi.stubEnv("GEMINI_API_KEY", "test-gemini");
    vi.stubEnv("OPENAI_MODEL", "");
    vi.stubEnv("OPENAI_FALLBACK_MODEL", "");
    vi.stubEnv("GROQ_MODEL", "");
    vi.stubEnv("GROQ_FALLBACK_MODEL", "");
    vi.stubEnv("LLM_PROVIDER", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("selects OpenAI when LLM_PROVIDER=openai or OPENAI_API_KEY is set", () => {
    expect(resolveLlmProvider()).toBe("openai");
    vi.stubEnv("LLM_PROVIDER", "openai");
    expect(resolveLlmProvider()).toBe("openai");
    expect(resolveBriefingTargets()).toEqual([
      { provider: "openai", models: [DEFAULT_OPENAI_MODEL, DEFAULT_OPENAI_FALLBACK_MODEL] },
      { provider: "gemini", models: [DEFAULT_GEMINI_MODEL, DEFAULT_GEMINI_FALLBACK_MODEL] },
      { provider: "groq", models: [DEFAULT_GROQ_MODEL, DEFAULT_GROQ_FALLBACK_MODEL] },
    ]);
  });

  it("keeps Gemini then Groq when OPENAI_API_KEY is absent", () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("LLM_PROVIDER", "");
    expect(resolveLlmProvider()).toBe("gemini");
    expect(resolveBriefingTargets().map((target) => target.provider)).toEqual(["gemini", "groq"]);
  });

  it("honors an explicit Groq provider even when the OpenAI key exists", () => {
    vi.stubEnv("LLM_PROVIDER", "groq");
    expect(resolveLlmProvider()).toBe("groq");
    expect(resolveBriefingTargets()[0]?.provider).toBe("groq");
  });

  it("builds a Responses API json_schema request and reads output_text", () => {
    const body = buildOpenAiResponsesBody({
      prompt: "write the briefing",
      systemInstruction: "be specific",
      maxTokens: 8192,
      temperature: 0.7,
      responseSchema: briefingSchema,
    }, DEFAULT_OPENAI_MODEL);

    expect(body).toMatchObject({
      model: "gpt-6.3-astra",
      input: "write the briefing",
      instructions: "be specific",
      max_output_tokens: 8192 + OPENAI_REASONING_HEADROOM,
      reasoning: { effort: "low" },
      store: false,
      text: {
        format: {
          type: "json_schema",
          name: "structured_response",
          strict: true,
        },
      },
    });
    expect(body).not.toHaveProperty("temperature");
    expect(body.text?.format.schema).toMatchObject({
      type: "object",
      additionalProperties: false,
      required: ["titleEn", "tags"],
      properties: {
        titleEn: { type: "string" },
        tags: { type: "array", items: { type: "string" } },
      },
    });
    expect(openAiResponseText({ output_text: "  {\"ok\":true}  " })).toBe('{"ok":true}');
    expect(openAiResponseText({
      output_text: "",
      output: [{ type: "message", content: [{ type: "output_text", text: "{\"from\":\"output\"}" }] }],
    })).toBe('{"from":"output"}');
  });

  it("omits temperature for gpt-6, gpt-5, and o-series models and keeps it for chat models", () => {
    const request = { prompt: "write", temperature: 0.7 };
    const rejectsTemperature = [
      "gpt-6.3-astra",
      "gpt-6.2-sol",
      "gpt-6.3-astra-2026-12-01",
      "models/gpt-6.2-sol",
      "ft:gpt-6.3-astra:org:custom",
      "gpt-5",
      "gpt-5.1",
      "gpt-5-mini",
      "GPT-5.2",
      "o1",
      "o1-mini",
      "o1-preview",
      "o1-pro",
      "o3",
      "o3-mini",
      "o3-pro",
      "o4",
      "o4-mini",
      "models/o4-mini-2025-04-16",
    ];

    for (const model of rejectsTemperature) {
      expect(openAiModelRejectsTemperature(model)).toBe(true);
      const body = buildOpenAiResponsesBody(request, model);
      expect(body).not.toHaveProperty("temperature");
      expect(body).toMatchObject({ reasoning: { effort: "low" } });
    }

    for (const model of ["gpt-4.1", "gpt-4.1-mini", "gpt-4o", "gpt-4o-mini", "gpt-3.5-turbo"]) {
      expect(openAiModelRejectsTemperature(model)).toBe(false);
      const body = buildOpenAiResponsesBody(request, model);
      expect(body).toMatchObject({
        model,
        temperature: 0.7,
      });
      expect(body).not.toHaveProperty("reasoning");
    }

    expect(buildOpenAiResponsesBody({ prompt: "write", temperature: 0 }, "gpt-4.1")).toMatchObject({
      temperature: 0,
    });
    expect(buildOpenAiResponsesBody({ prompt: "write", temperature: 0 }, "gpt-6.3-astra")).not.toHaveProperty(
      "temperature",
    );
    expect(buildOpenAiResponsesBody({ prompt: "write" }, "gpt-4.1")).not.toHaveProperty("temperature");
  });

  it("adds low reasoning effort and output headroom for reasoning models only", () => {
    expect(OPENAI_REASONING_HEADROOM).toBe(8192);
    expect(openAiMaxOutputTokens("gpt-6.3-astra", 8192)).toBe(8192 + OPENAI_REASONING_HEADROOM);
    expect(openAiMaxOutputTokens("gpt-6.2-sol", 256)).toBe(256 + OPENAI_REASONING_HEADROOM);
    expect(openAiMaxOutputTokens("gpt-5", 512)).toBe(512 + OPENAI_REASONING_HEADROOM);
    expect(openAiMaxOutputTokens("gpt-5.1", 1024)).toBe(1024 + OPENAI_REASONING_HEADROOM);
    expect(openAiMaxOutputTokens("o3-mini", 900)).toBe(900 + OPENAI_REASONING_HEADROOM);
    expect(openAiMaxOutputTokens("o1", 64)).toBe(64 + OPENAI_REASONING_HEADROOM);
    expect(openAiMaxOutputTokens("o4-mini", 8192)).toBe(8192 + OPENAI_REASONING_HEADROOM);
    expect(openAiMaxOutputTokens("gpt-6.3-astra", undefined)).toBeUndefined();
    expect(openAiMaxOutputTokens("gpt-4.1", 8192)).toBe(8192);
    expect(openAiMaxOutputTokens("gpt-4o", 256)).toBe(256);
    expect(openAiMaxOutputTokens("gpt-4.1-mini", undefined)).toBeUndefined();

    const astra = buildOpenAiResponsesBody({
      prompt: "write the briefing",
      maxTokens: 8192,
      temperature: 0.7,
    }, "gpt-6.3-astra");
    expect(astra).toMatchObject({
      max_output_tokens: 8192 + OPENAI_REASONING_HEADROOM,
      reasoning: { effort: "low" },
    });
    expect(astra).not.toHaveProperty("temperature");

    const sol = buildOpenAiResponsesBody({
      prompt: "curate",
      maxTokens: 512,
    }, "gpt-6.2-sol");
    expect(sol).toMatchObject({
      max_output_tokens: 512 + OPENAI_REASONING_HEADROOM,
      reasoning: { effort: "low" },
    });
    expect(sol).not.toHaveProperty("temperature");

    for (const model of ["gpt-4.1", "gpt-4o"]) {
      const body = buildOpenAiResponsesBody({
        prompt: "write",
        maxTokens: 1024,
        temperature: 0.2,
      }, model);
      expect(body).toMatchObject({
        model,
        max_output_tokens: 1024,
        temperature: 0.2,
      });
      expect(body).not.toHaveProperty("reasoning");
    }
  });

  it("treats status incomplete as a failed response and keeps the reason", () => {
    expect(openAiIncompleteReason({
      status: "incomplete",
      incomplete_details: { reason: "max_output_tokens" },
    })).toBe("max_output_tokens");
    expect(openAiIncompleteReason({
      status: "incomplete",
      incomplete_details: { reason: "content_filter" },
      output_text: "partial",
    })).toBe("content_filter");
    expect(openAiIncompleteReason({ status: "incomplete" })).toBe("unknown");
    expect(openAiIncompleteReason({
      incomplete_details: { reason: "max_output_tokens" },
    })).toBe("max_output_tokens");
    expect(openAiIncompleteReason({
      status: "completed",
      output_text: "ok",
    })).toBeUndefined();
  });

  it("calls gpt-6.3-astra through the Responses API", async () => {
    responsesCreateMock.mockResolvedValue({ output_text: '{"titleEn":"Astra"}' });

    const result = await generateText({
      prompt: "write the briefing",
      systemInstruction: "be specific",
      maxTokens: 8192,
      responseSchema: briefingSchema,
    });

    expect(result).toEqual({
      text: '{"titleEn":"Astra"}',
      provider: "openai",
      model: "gpt-6.3-astra",
    });
    expect(responsesCreateMock).toHaveBeenCalledTimes(1);
    expect(responsesCreateMock.mock.calls[0][0]).toMatchObject({
      model: "gpt-6.3-astra",
      max_output_tokens: 8192 + OPENAI_REASONING_HEADROOM,
      reasoning: { effort: "low" },
      text: { format: { type: "json_schema" } },
    });
    expect(createMock).not.toHaveBeenCalled();
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("calls gpt-6.3-astra and gpt-6.2-sol without temperature", async () => {
    responsesCreateMock.mockResolvedValue({ output_text: "ok" });

    for (const model of ["gpt-6.3-astra", "gpt-6.2-sol"]) {
      responsesCreateMock.mockClear();
      const result = await generateText({
        prompt: "write the briefing",
        temperature: 0.7,
        provider: "openai",
        model,
      });

      expect(result).toEqual({ text: "ok", provider: "openai", model });
      expect(responsesCreateMock).toHaveBeenCalledTimes(1);
      expect(responsesCreateMock.mock.calls[0][0]).toMatchObject({
        model,
        reasoning: { effort: "low" },
      });
      expect(responsesCreateMock.mock.calls[0][0]).not.toHaveProperty("temperature");
      expect(responsesCreateMock.mock.calls[0][0]).not.toHaveProperty("max_output_tokens");
    }
  });

  it("retries once without temperature when a chat model rejects the field", async () => {
    responsesCreateMock
      .mockRejectedValueOnce(
        new Error("400 Unsupported parameter: 'temperature' is not supported with this model."),
      )
      .mockResolvedValueOnce({ output_text: "ok" });

    const result = await generateText({
      prompt: "write",
      temperature: 0.7,
      provider: "openai",
      model: "gpt-4.1",
    });

    expect(result).toEqual({ text: "ok", provider: "openai", model: "gpt-4.1" });
    expect(responsesCreateMock).toHaveBeenCalledTimes(2);
    expect(responsesCreateMock.mock.calls[0][0]).toMatchObject({
      model: "gpt-4.1",
      temperature: 0.7,
    });
    expect(responsesCreateMock.mock.calls[1][0]).toMatchObject({ model: "gpt-4.1" });
    expect(responsesCreateMock.mock.calls[1][0]).not.toHaveProperty("temperature");
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("does not retry gpt-6 when temperature was already omitted", async () => {
    responsesCreateMock.mockRejectedValue(
      new Error("400 Unsupported parameter: 'temperature' is not supported with this model."),
    );

    await expect(generateText({
      prompt: "write",
      temperature: 0.7,
      provider: "openai",
      model: "gpt-6.3-astra",
    })).rejects.toThrow("Unsupported parameter");

    expect(responsesCreateMock).toHaveBeenCalledTimes(1);
    expect(responsesCreateMock.mock.calls[0][0]).not.toHaveProperty("temperature");
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("retries the next OpenAI model when the response status is incomplete", async () => {
    responsesCreateMock.mockImplementation(async (body: { model: string }) => {
      if (body.model === DEFAULT_OPENAI_MODEL) {
        return {
          status: "incomplete",
          incomplete_details: { reason: "max_output_tokens" },
          output_text: "",
        };
      }
      return { status: "completed", output_text: "from-sol" };
    });

    const result = await generateText({ prompt: "write", maxTokens: 256 });

    expect(result).toEqual({
      text: "from-sol",
      provider: "openai",
      model: "gpt-6.2-sol",
    });
    expect(responsesCreateMock.mock.calls.map((call) => call[0].max_output_tokens)).toEqual([
      256 + OPENAI_REASONING_HEADROOM,
      256 + OPENAI_REASONING_HEADROOM,
    ]);
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("falls through to Gemini when an incomplete status has another reason", async () => {
    responsesCreateMock.mockResolvedValue({
      status: "incomplete",
      incomplete_details: { reason: "content_filter" },
      output_text: "partial",
    });
    generateContentMock.mockResolvedValue({ text: "from-gemini" });

    const result = await generateText({ prompt: "write", maxTokens: 512 });

    expect(result).toEqual({
      text: "from-gemini",
      provider: "gemini",
      model: "gemini-4-neon",
    });
    expect(responsesCreateMock).toHaveBeenCalledTimes(2);
  });

  it("includes the incomplete reason when the pinned model cannot finish", async () => {
    responsesCreateMock.mockResolvedValue({ status: "incomplete" });

    await expect(generateText({
      prompt: "write",
      provider: "openai",
      model: "gpt-6.3-astra",
      maxTokens: 8192,
    })).rejects.toThrow("OpenAI response incomplete: unknown (gpt-6.3-astra)");
    expect(responsesCreateMock).toHaveBeenCalledTimes(1);
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("does not retry a 400 that is not an unsupported temperature error", async () => {
    responsesCreateMock.mockRejectedValue(new Error("400 invalid prompt"));

    await expect(generateText({
      prompt: "write",
      temperature: 0.7,
      provider: "openai",
      model: "gpt-4.1",
    })).rejects.toThrow("400 invalid prompt");

    expect(responsesCreateMock).toHaveBeenCalledTimes(1);
    expect(responsesCreateMock.mock.calls[0][0].temperature).toBe(0.7);
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("uses Gemini before Groq after both OpenAI models fail", async () => {
    responsesCreateMock.mockImplementation(async (body: { model: string }) => {
      if (body.model === DEFAULT_OPENAI_MODEL) {
        throw notFound(body.model);
      }
      throw new Error("429 rate limit exceeded");
    });
    generateContentMock.mockResolvedValue({ text: "from-gemini" });

    const result = await generateText({ prompt: "write the briefing" });

    expect(result).toEqual({
      text: "from-gemini",
      provider: "gemini",
      model: "gemini-4-neon",
    });
    expect(responsesCreateMock.mock.calls.map((call) => call[0].model)).toEqual([
      "gpt-6.3-astra",
      "gpt-6.2-sol",
    ]);
    expect(generateContentMock).toHaveBeenCalledTimes(1);
    expect(createMock).not.toHaveBeenCalled();
  });

  it("tries gemini-4-hydrogen and then Groq when Gemini's primary model fails", async () => {
    responsesCreateMock.mockRejectedValue(new Error("503 unavailable"));
    generateContentMock.mockImplementation(async (request: { model: string }) => {
      if (request.model === DEFAULT_GEMINI_MODEL) throw new Error("429 rate limit exceeded");
      return { text: "from-hydrogen" };
    });

    const result = await generateText({ prompt: "write" });

    expect(result).toEqual({
      text: "from-hydrogen",
      provider: "gemini",
      model: "gemini-4-hydrogen",
    });
    expect(createMock).not.toHaveBeenCalled();
  });

  it("reaches Groq only after OpenAI and both Gemini models fail", async () => {
    responsesCreateMock.mockRejectedValue(new Error("429 rate limit exceeded"));
    generateContentMock.mockRejectedValue(new Error("429 rate limit exceeded"));
    createMock.mockResolvedValue(groqResponse("from-groq"));

    const result = await generateText({ prompt: "write" });

    expect(result).toEqual({
      text: "from-groq",
      provider: "groq",
      model: DEFAULT_GROQ_MODEL,
    });
    expect(generateContentMock.mock.calls.map((call) => call[0].model)).toEqual([
      DEFAULT_GEMINI_MODEL,
      DEFAULT_GEMINI_FALLBACK_MODEL,
    ]);
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it("uses GEMINI_MODEL and keeps gemini-4-hydrogen as the fallback", async () => {
    vi.stubEnv("GEMINI_MODEL", "gemini-custom");
    responsesCreateMock.mockRejectedValue(new Error("503 unavailable"));
    generateContentMock.mockImplementation(async (request: { model: string }) => {
      if (request.model === "gemini-custom") throw notFound(request.model);
      return { text: "from-hydrogen" };
    });

    const result = await generateText({ prompt: "write" });

    expect(result).toEqual({
      text: "from-hydrogen",
      provider: "gemini",
      model: DEFAULT_GEMINI_FALLBACK_MODEL,
    });
    expect(createMock).not.toHaveBeenCalled();
  });

  it("uses the OpenAI fallback model when the primary model is unavailable", async () => {
    vi.stubEnv("OPENAI_FALLBACK_MODEL", "gpt-6.2-sol");
    responsesCreateMock.mockImplementation(async (body: { model: string }) => {
      if (body.model === DEFAULT_OPENAI_MODEL) throw notFound(body.model);
      return { output_text: "from-sol" };
    });

    const result = await generateText({ prompt: "write" });

    expect(result).toEqual({
      text: "from-sol",
      provider: "openai",
      model: "gpt-6.2-sol",
    });
    expect(createMock).not.toHaveBeenCalled();
  });

  it("tries Gemini before Groq when the OpenAI key is rejected", async () => {
    responsesCreateMock.mockRejectedValue(new Error("401 Incorrect API key provided"));
    generateContentMock.mockRejectedValue(new Error("503 unavailable"));
    createMock.mockResolvedValue(groqResponse("from-groq"));

    const result = await generateText({ prompt: "write" });

    expect(result).toEqual({
      text: "from-groq",
      provider: "groq",
      model: "openai/gpt-oss-120b",
    });
    expect(responsesCreateMock).toHaveBeenCalledTimes(2);
    expect(generateContentMock.mock.calls.map((call) => call[0].model)).toEqual([
      DEFAULT_GEMINI_MODEL,
      DEFAULT_GEMINI_FALLBACK_MODEL,
    ]);
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it("does not leave OpenAI on a non-retryable error", async () => {
    responsesCreateMock.mockRejectedValue(new Error("400 invalid prompt"));

    await expect(generateText({ prompt: "write" })).rejects.toThrow("400 invalid prompt");
    expect(responsesCreateMock).toHaveBeenCalledTimes(1);
    expect(createMock).not.toHaveBeenCalled();
    expect(generateContentMock).not.toHaveBeenCalled();
  });
});

describe("Gemini 4 thinking models", () => {
  const briefing = JSON.stringify({
    tags: ["iceberg"],
    editorialPt: "Contratos de freshness falham em silêncio.",
  });

  beforeEach(() => {
    createMock.mockReset();
    responsesCreateMock.mockReset();
    generateContentMock.mockReset();
    vi.stubEnv("LLM_PROVIDER", "gemini");
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("GROQ_API_KEY", "");
    vi.stubEnv("GEMINI_API_KEY", "test-gemini");
    vi.stubEnv("GEMINI_MODEL", "");
    vi.stubEnv("GEMINI_FALLBACK_MODEL", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("adds thinking headroom and a low thinking level for Gemini 4", () => {
    expect(geminiMaxOutputTokens("gemini-4-neon", 8192)).toBe(8192 + GEMINI_THINKING_HEADROOM);
    expect(geminiMaxOutputTokens("models/gemini-4-hydrogen", 1024)).toBe(1024 + GEMINI_THINKING_HEADROOM);
    expect(geminiMaxOutputTokens("gemini-2.0-flash", 8192)).toBe(8192);
    expect(geminiMaxOutputTokens("gemini-4-neon", undefined)).toBeUndefined();
    expect(geminiThinkingConfig("gemini-4-neon")).toEqual({
      includeThoughts: false,
      thinkingLevel: "LOW",
    });
    expect(geminiThinkingConfig("gemini-2.5-flash")).toBeUndefined();

    expect(geminiRequestConfig({
      prompt: "write the briefing",
      systemInstruction: "return json",
      maxTokens: 8192,
      temperature: 0.7,
      responseSchema: { type: "OBJECT" } as Schema,
    }, "gemini-4-hydrogen")).toMatchObject({
      systemInstruction: "return json",
      temperature: 0.7,
      maxOutputTokens: 8192 + GEMINI_THINKING_HEADROOM,
      responseMimeType: "application/json",
      thinkingConfig: { includeThoughts: false, thinkingLevel: "LOW" },
    });
  });

  it("skips thought parts and returns only the answer text", () => {
    expect(geminiAnswerText({
      text: `plan the json${briefing}`,
      candidates: [{
        finishReason: "STOP",
        content: {
          parts: [
            { thought: true, text: "plan the json" },
            { text: briefing },
          ],
        },
      }],
    })).toBe(briefing);

    expect(geminiAnswerText({
      candidates: [{
        content: { parts: [{ thought: true, text: "only a thought" }] },
      }],
    })).toBe("");

    expect(geminiAnswerText({ text: "  from-text  " })).toBe("from-text");
  });

  it("sends the thinking config and does not return thought text as the briefing", async () => {
    generateContentMock.mockResolvedValue({
      text: `plan the json${briefing}`,
      candidates: [{
        finishReason: "STOP",
        content: {
          parts: [
            { thought: true, text: "plan the json" },
            { text: briefing },
          ],
        },
      }],
    });

    const result = await generateText({
      prompt: "write the briefing",
      maxTokens: 8192,
      responseSchema: { type: "OBJECT" } as Schema,
    });

    expect(result).toEqual({
      text: briefing,
      provider: "gemini",
      model: "gemini-4-neon",
    });
    expect(generateContentMock.mock.calls[0][0].config).toMatchObject({
      maxOutputTokens: 8192 + GEMINI_THINKING_HEADROOM,
      thinkingConfig: { includeThoughts: false, thinkingLevel: "LOW" },
      responseMimeType: "application/json",
    });
    expect(generateContentMock.mock.calls[0][0].config.thinkingConfig.thinkingBudget).toBeUndefined();
  });

  it("does not accept truncated JSON and falls through to gemini-4-hydrogen", async () => {
    generateContentMock.mockImplementation(async (request: { model: string }) => {
      if (request.model === DEFAULT_GEMINI_MODEL) {
        return {
          text: '{"titleEn":"cut"',
          candidates: [{
            finishReason: "MAX_TOKENS",
            content: {
              parts: [
                { thought: true, text: "still planning the editorial" },
                { text: '{"titleEn":"cut"' },
              ],
            },
          }],
        };
      }
      return {
        candidates: [{
          finishReason: "STOP",
          content: {
            parts: [
              { thought: true, text: "skip" },
              { text: briefing },
            ],
          },
        }],
      };
    });

    const result = await generateText({ prompt: "write", maxTokens: 8192 });

    expect(result).toEqual({
      text: briefing,
      provider: "gemini",
      model: "gemini-4-hydrogen",
    });
    expect(generateContentMock.mock.calls.map((call) => call[0].model)).toEqual([
      "gemini-4-neon",
      "gemini-4-hydrogen",
    ]);
    expect(generateContentMock.mock.calls[0][0].config.maxOutputTokens).toBe(8192 + GEMINI_THINKING_HEADROOM);
  });

  it("tries gemini-4-hydrogen when neon returns only thought parts", async () => {
    generateContentMock.mockImplementation(async (request: { model: string }) => {
      if (request.model === DEFAULT_GEMINI_MODEL) {
        return {
          candidates: [{
            finishReason: "STOP",
            content: { parts: [{ thought: true, text: "no answer yet" }] },
          }],
        };
      }
      return { text: briefing };
    });

    const result = await generateText({ prompt: "write" });

    expect(result).toEqual({
      text: briefing,
      provider: "gemini",
      model: DEFAULT_GEMINI_FALLBACK_MODEL,
    });
  });
});
