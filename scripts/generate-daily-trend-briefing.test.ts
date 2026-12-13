import { afterEach, describe, expect, it, vi } from "vitest";

import type { GenerateTextOptions, GenerateTextResult } from "@/lib/llm-text";
import {
  BriefingGenerationError,
  briefingFailureShouldSkip,
  buildBriefingRetryPrompt,
  generateValidBriefing,
  isBriefingOutputError,
  parseResponse,
  resolveBriefingTargets,
} from "@/scripts/generate-daily-trend-briefing";

const validBriefing = {
  titleEn: "Daily Trend Briefing: Warehouse costs shift",
  titlePt: "Briefing de Tendencias: custos de warehouse",
  summaryEn: "Warehouse spend is moving into the query layer.",
  summaryPt: "O gasto de warehouse esta migrando para a camada de consulta.",
  whyItMattersEn: "Teams that ignore the shift will overpay this quarter.",
  whyItMattersPt:
    "Times que ignorarem a mudanca vao pagar mais neste trimestre.",
  editorialEn: "The cost curve is bending toward interactive workloads.",
  editorialPt: "A curva de custo esta indo para cargas interativas.",
  tags: ["data-engineering", "warehouses"],
};

function textResult(
  text: string,
  provider: GenerateTextResult["provider"],
  model: string
): GenerateTextResult {
  return { text, provider, model };
}

function missingPortugueseWhy() {
  return JSON.stringify({ ...validBriefing, whyItMattersPt: "" });
}

describe("parseResponse", () => {
  it("rejects a briefing that omits whyItMattersPt", () => {
    expect(() => parseResponse(missingPortugueseWhy())).toThrow(
      "Missing required field: whyItMattersPt"
    );
  });

  it("accepts a complete object, fenced JSON, and repaired JSON", () => {
    expect(parseResponse(JSON.stringify(validBriefing)).whyItMattersPt).toBe(
      validBriefing.whyItMattersPt
    );
    expect(
      parseResponse("```json\n" + JSON.stringify(validBriefing) + "\n```")
        .titleEn
    ).toBe(validBriefing.titleEn);

    const withTrailingComma = JSON.stringify(validBriefing).replace(/}$/, ",}");
    expect(parseResponse(withTrailingComma).tags).toEqual(validBriefing.tags);
  });

  it("rejects JSON that is not an object", () => {
    expect(() => parseResponse("[]")).toThrow(
      "Invalid briefing JSON: response was not an object"
    );
    expect(() => parseResponse("not json at all")).toThrow(
      /^Invalid briefing JSON:/
    );
  });
});

describe("resolveBriefingTargets", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("tries the Groq primary, GROQ_FALLBACK_MODEL, then Gemini when both keys exist", () => {
    vi.stubEnv("LLM_PROVIDER", "groq");
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("GROQ_API_KEY", "test-groq");
    vi.stubEnv("GEMINI_API_KEY", "test-gemini");
    vi.stubEnv("GROQ_MODEL", "openai/gpt-oss-120b");
    vi.stubEnv("GROQ_FALLBACK_MODEL", "openai/gpt-oss-20b");

    expect(resolveBriefingTargets()).toEqual([
      { provider: "groq", model: "openai/gpt-oss-120b" },
      { provider: "groq", model: "openai/gpt-oss-20b" },
      { provider: "gemini", model: "gemini-4-neon" },
      { provider: "gemini", model: "gemini-4-hydrogen" },
    ]);
  });

  it("skips Gemini when GEMINI_API_KEY is not set", () => {
    vi.stubEnv("LLM_PROVIDER", "groq");
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("GROQ_API_KEY", "test-groq");
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("GROQ_MODEL", "openai/gpt-oss-120b");
    vi.stubEnv("GROQ_FALLBACK_MODEL", "openai/gpt-oss-20b");

    expect(resolveBriefingTargets().map(target => target.provider)).toEqual([
      "groq",
      "groq",
    ]);
  });

  it("tries Astra, Sol, then Gemini, then Groq when OpenAI is selected", () => {
    vi.stubEnv("LLM_PROVIDER", "openai");
    vi.stubEnv("OPENAI_API_KEY", "test-openai");
    vi.stubEnv("OPENAI_MODEL", "");
    vi.stubEnv("OPENAI_FALLBACK_MODEL", "");
    vi.stubEnv("GROQ_API_KEY", "test-groq");
    vi.stubEnv("GEMINI_API_KEY", "test-gemini");
    vi.stubEnv("GEMINI_MODEL", "");
    vi.stubEnv("GEMINI_FALLBACK_MODEL", "");
    vi.stubEnv("GROQ_MODEL", "openai/gpt-oss-120b");
    vi.stubEnv("GROQ_FALLBACK_MODEL", "openai/gpt-oss-20b");

    expect(resolveBriefingTargets()).toEqual([
      { provider: "openai", model: "gpt-6.3-astra" },
      { provider: "openai", model: "gpt-6.2-sol" },
      { provider: "gemini", model: "gemini-4-neon" },
      { provider: "gemini", model: "gemini-4-hydrogen" },
      { provider: "groq", model: "openai/gpt-oss-120b" },
      { provider: "groq", model: "openai/gpt-oss-20b" },
    ]);
  });
});

describe("generateValidBriefing", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function silenceLogs() {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  }

  it("retries the same model with the missing-field error in the prompt", async () => {
    silenceLogs();
    const generate = vi.fn(
      async (options: GenerateTextOptions): Promise<GenerateTextResult> => {
        if (generate.mock.calls.length === 1) {
          return textResult(
            missingPortugueseWhy(),
            "groq",
            options.model ?? "openai/gpt-oss-120b"
          );
        }
        return textResult(
          JSON.stringify(validBriefing),
          "groq",
          options.model ?? "openai/gpt-oss-120b"
        );
      }
    );

    const result = await generateValidBriefing("base prompt", {
      generate,
      targets: [{ provider: "groq", model: "openai/gpt-oss-120b" }],
    });

    expect(result.briefing.whyItMattersPt).toBe(validBriefing.whyItMattersPt);
    expect(result.model).toBe("openai/gpt-oss-120b");
    expect(generate).toHaveBeenCalledTimes(2);
    const retryPrompt = generate.mock.calls[1][0].prompt;
    expect(retryPrompt).toContain("Missing required field: whyItMattersPt");
    expect(retryPrompt).toContain("base prompt");
    expect(retryPrompt).toBe(
      buildBriefingRetryPrompt(
        "base prompt",
        "Missing required field: whyItMattersPt"
      )
    );
    expect(generate.mock.calls[1][0].model).toBe("openai/gpt-oss-120b");
  });

  it("accepts a complete first response without calling the fallback model", async () => {
    silenceLogs();
    const generate = vi.fn(
      async (options: GenerateTextOptions): Promise<GenerateTextResult> =>
        textResult(
          JSON.stringify(validBriefing),
          options.provider ?? "groq",
          options.model ?? "gemini-2.5-flash"
        )
    );

    const result = await generateValidBriefing("base prompt", {
      generate,
      targets: [
        { provider: "groq", model: "openai/gpt-oss-120b" },
        { provider: "groq", model: "openai/gpt-oss-20b" },
        { provider: "gemini" },
      ],
    });

    expect(result).toMatchObject({
      provider: "groq",
      model: "openai/gpt-oss-120b",
    });
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate.mock.calls[0][0].prompt).toBe("base prompt");
  });

  it("tries GROQ_FALLBACK_MODEL and then Gemini after the primary keeps omitting a field", async () => {
    silenceLogs();
    const generate = vi.fn(
      async (options: GenerateTextOptions): Promise<GenerateTextResult> => {
        if (options.provider === "gemini") {
          return textResult(
            JSON.stringify(validBriefing),
            "gemini",
            "gemini-2.5-flash"
          );
        }
        return textResult(
          missingPortugueseWhy(),
          "groq",
          options.model ?? "unknown"
        );
      }
    );

    const result = await generateValidBriefing("base prompt", {
      generate,
      targets: [
        { provider: "groq", model: "openai/gpt-oss-120b" },
        { provider: "groq", model: "openai/gpt-oss-20b" },
        { provider: "gemini" },
      ],
    });

    expect(result.provider).toBe("gemini");
    expect(result.model).toBe("gemini-2.5-flash");
    const calls = generate.mock.calls.map(call => ({
      provider: call[0].provider,
      model: call[0].model,
    }));
    expect(calls).toEqual([
      { provider: "groq", model: "openai/gpt-oss-120b" },
      { provider: "groq", model: "openai/gpt-oss-120b" },
      { provider: "groq", model: "openai/gpt-oss-120b" },
      { provider: "groq", model: "openai/gpt-oss-20b" },
      { provider: "groq", model: "openai/gpt-oss-20b" },
      { provider: "groq", model: "openai/gpt-oss-20b" },
      { provider: "gemini", model: undefined },
    ]);
    expect(generate.mock.calls[1][0].prompt).toContain(
      "Missing required field: whyItMattersPt"
    );
    expect(generate.mock.calls[4][0].prompt).toContain(
      "Missing required field: whyItMattersPt"
    );
  });

  it("fails only after every configured model has exhausted its attempts", async () => {
    silenceLogs();
    const generate = vi.fn(
      async (options: GenerateTextOptions): Promise<GenerateTextResult> => {
        return textResult("not json", "groq", options.model ?? "unknown");
      }
    );

    const error = await generateValidBriefing("base prompt", {
      generate,
      attempts: 3,
      targets: [
        { provider: "groq", model: "openai/gpt-oss-120b" },
        { provider: "groq", model: "openai/gpt-oss-20b" },
      ],
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(BriefingGenerationError);
    expect((error as BriefingGenerationError).invalidOutput).toBe(true);
    expect((error as BriefingGenerationError).unavailableOnly).toBe(false);
    expect((error as Error).message).toContain("Invalid briefing JSON:");
    expect(briefingFailureShouldSkip(error)).toBe(false);
    expect(generate).toHaveBeenCalledTimes(6);
  });

  it("moves to the next model on a non-output error without repeating the same prompt", async () => {
    silenceLogs();
    const generate = vi.fn(
      async (options: GenerateTextOptions): Promise<GenerateTextResult> => {
        if (options.model === "openai/gpt-oss-120b") {
          throw new Error("400 invalid prompt");
        }
        return textResult(
          JSON.stringify(validBriefing),
          "groq",
          options.model ?? "openai/gpt-oss-20b"
        );
      }
    );

    const result = await generateValidBriefing("base prompt", {
      generate,
      transportAttempts: 1,
      targets: [
        { provider: "groq", model: "openai/gpt-oss-120b" },
        { provider: "groq", model: "openai/gpt-oss-20b" },
      ],
    });

    expect(result.model).toBe("openai/gpt-oss-20b");
    expect(generate).toHaveBeenCalledTimes(2);
    expect(generate.mock.calls[1][0].prompt).toBe("base prompt");
  });

  it("treats an all-provider outage as skippable and a missing field as a failure", async () => {
    silenceLogs();
    const generate = vi.fn(async (): Promise<GenerateTextResult> => {
      throw new Error("429 rate limit exceeded");
    });

    const error = await generateValidBriefing("base prompt", {
      generate,
      transportAttempts: 1,
      targets: [
        { provider: "groq", model: "openai/gpt-oss-120b" },
        { provider: "gemini" },
      ],
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(BriefingGenerationError);
    expect(briefingFailureShouldSkip(error)).toBe(true);
    expect(
      briefingFailureShouldSkip(
        new Error("Missing required field: whyItMattersPt")
      )
    ).toBe(false);
    expect(briefingFailureShouldSkip(new Error("429 quota exceeded"))).toBe(
      true
    );
  });

  it("retries a Gemini response that was cut off by the token budget", () => {
    expect(isBriefingOutputError(new Error("Gemini response did not contain text content."))).toBe(true);
    expect(isBriefingOutputError(new Error("Gemini response truncated: max_output_tokens (gemini-4-neon)"))).toBe(true);
    expect(isBriefingOutputError(new Error("Missing required field: editorialPt"))).toBe(true);
    expect(isBriefingOutputError(new Error("Missing required field: tags"))).toBe(true);
  });
});
