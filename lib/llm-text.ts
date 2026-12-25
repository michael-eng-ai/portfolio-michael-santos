import { GoogleGenAI, type Schema, type ThinkingConfig } from "@google/genai";
import OpenAI from "openai";

/** Paid Tier 1 text model. gemini-2.5-* was retired on 1 Dec 2026. */
export const DEFAULT_GEMINI_MODEL = "gemini-4-neon";
/** Used when GEMINI_MODEL is unavailable or rate-limited. */
export const DEFAULT_GEMINI_FALLBACK_MODEL = "gemini-4-hydrogen";
/** Developer-tier Groq chat model. llama-3.3-70b-versatile is enterprise-only and 404s. */
export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";
/** Used when GROQ_MODEL returns 404. llama-* ids are never accepted here. */
export const DEFAULT_GROQ_FALLBACK_MODEL = "openai/gpt-oss-20b";
const DEFAULT_GROQ_BASE_URL = "https://api.groq.com/openai/v1";
/** OpenAI Responses API model for briefing copy. Released December 2026. */
export const DEFAULT_OPENAI_MODEL = "gpt-6.3-astra";
/** Used when OPENAI_MODEL is unavailable or rate-limited. */
export const DEFAULT_OPENAI_FALLBACK_MODEL = "gpt-6.2-sol";
/**
 * GPT-OSS counts reasoning tokens against max_completion_tokens.
 * This reserve sits on top of the caller's answer budget.
 */
const GPT_OSS_REASONING_HEADROOM = 1024;
/**
 * Gemini 4 thinking tokens count against maxOutputTokens. The caller's
 * maxTokens stays the answer budget; this reserve is added on top so a
 * thinking trace cannot truncate or erase the JSON.
 */
export const GEMINI_THINKING_HEADROOM = 8192;
/**
 * Responses API max_output_tokens includes reasoning tokens and visible output.
 * The caller's maxTokens stays the answer budget; this reserve sits on top so
 * a reasoning trace cannot return status "incomplete" before the text is done.
 * Callers range from 256 (replies) to 8192 (daily briefing).
 */
export const OPENAI_REASONING_HEADROOM = 8192;

export type LlmProvider = "openai" | "gemini" | "groq";

export type GenerateTextOptions = {
  prompt: string;
  systemInstruction?: string;
  /**
   * Visible answer budget. OpenAI reasoning models add reasoning headroom on
   * top when setting max_output_tokens. Gemini 4 adds thinking headroom.
   */
  maxTokens?: number;
  /**
   * Sampling temperature. Left off OpenAI Responses requests for models that
   * reject the field (gpt-5*, gpt-6*, and o1/o3/o4). Still sent to Gemini and Groq.
   */
  temperature?: number;
  /** Override automatic provider resolution. */
  provider?: LlmProvider;
  /** Override the model. Defaults: gpt-6.3-astra | gemini-4-neon | openai/gpt-oss-120b */
  model?: string;
  /**
   * Optional schema enforcement.
   * OpenAI sends it as a Responses API json_schema. Gemini uses responseSchema.
   * Groq receives a JSON response-format hint.
   */
  responseSchema?: Schema;
};

export type BriefingTarget = {
  provider: LlmProvider;
  models: string[];
};

export type GenerateTextResult = {
  text: string;
  provider: LlmProvider;
  model: string;
};

/**
 * Resolves the LLM provider to use, in priority order:
 *   1. options.provider (explicit override)
 *   2. process.env.LLM_PROVIDER (deployment-time override)
 *   3. OPENAI_API_KEY presence
 *   4. GEMINI_API_KEY presence
 *   5. GROQ_API_KEY presence
 *
 * When OPENAI_API_KEY is absent, Gemini then Groq keep the previous default.
 */
export function resolveLlmProvider(override?: LlmProvider): LlmProvider {
  if (override) return override;

  const envProvider = process.env.LLM_PROVIDER?.trim().toLowerCase();
  if (envProvider === "openai" || envProvider === "gemini" || envProvider === "groq") {
    return envProvider;
  }

  if (envProvider) {
    throw new Error(
      "Unsupported LLM_PROVIDER. Set LLM_PROVIDER=openai, LLM_PROVIDER=gemini, or LLM_PROVIDER=groq.",
    );
  }

  if (process.env.OPENAI_API_KEY?.trim()) return "openai";
  if (process.env.GEMINI_API_KEY?.trim()) return "gemini";
  if (process.env.GROQ_API_KEY?.trim()) return "groq";

  throw new Error(
    "No LLM provider configured. Set OPENAI_API_KEY, GEMINI_API_KEY, or GROQ_API_KEY (or LLM_PROVIDER=openai|gemini|groq).",
  );
}

function hasProviderKey(provider: LlmProvider): boolean {
  if (provider === "openai") return Boolean(process.env.OPENAI_API_KEY?.trim());
  if (provider === "gemini") return Boolean(process.env.GEMINI_API_KEY?.trim());
  return Boolean(process.env.GROQ_API_KEY?.trim());
}

function getProviderPlan(preferred: LlmProvider, allowFallback: boolean): LlmProvider[] {
  // When OpenAI is primary, Gemini is the next provider and Groq is last.
  const fallbackOrder: LlmProvider[] = ["openai", "gemini", "groq"];
  const providers = allowFallback
    ? [preferred, ...fallbackOrder.filter((provider) => provider !== preferred)]
    : [preferred];

  return providers.filter((provider) => hasProviderKey(provider));
}

function configuredModel(envValue: string | undefined, fallback: string): string {
  const configured = envValue?.trim();
  return configured || fallback;
}

/** Gemini models to call, in order. GEMINI_MODEL overrides the primary. An explicit model is used alone. */
export function geminiModelsToTry(explicitModel?: string): string[] {
  const pinned = explicitModel?.trim();
  if (pinned) return [pinned];

  const primary = configuredModel(process.env.GEMINI_MODEL, DEFAULT_GEMINI_MODEL);
  const secondary = configuredModel(process.env.GEMINI_FALLBACK_MODEL, DEFAULT_GEMINI_FALLBACK_MODEL);
  return [...new Set([primary, secondary])];
}

/** OpenAI models to call, in order. An explicit options.model is used alone. */
export function openaiModelsToTry(explicitModel?: string): string[] {
  const pinned = explicitModel?.trim();
  if (pinned) return [pinned];

  const primary = configuredModel(process.env.OPENAI_MODEL, DEFAULT_OPENAI_MODEL);
  const secondary = configuredModel(process.env.OPENAI_FALLBACK_MODEL, DEFAULT_OPENAI_FALLBACK_MODEL);
  return [...new Set([primary, secondary])];
}

/**
 * Provider and model chain for text generation.
 * When OpenAI is primary: gpt-6.3-astra, gpt-6.2-sol, then Gemini, then Groq.
 */
export function resolveBriefingTargets(options?: {
  provider?: LlmProvider;
  model?: string;
}): BriefingTarget[] {
  const provider = resolveLlmProvider(options?.provider);
  const pinnedModel = options?.model?.trim();
  const modelIsPinned = Boolean(pinnedModel) && !isGroqLlamaModel(pinnedModel ?? "");
  const allowFallback = !options?.provider && !modelIsPinned;
  const providers = getProviderPlan(provider, allowFallback);

  if (provider === "openai" && !hasProviderKey("openai") && providers.length > 0) {
    console.warn("[llm] OPENAI_API_KEY is not set; using the next configured provider.");
  }

  return providers.map((targetProvider) => {
    if (targetProvider === "openai") {
      const explicit = targetProvider === provider && modelIsPinned ? pinnedModel : undefined;
      return { provider: targetProvider, models: openaiModelsToTry(explicit) };
    }

    if (targetProvider === "groq") {
      const explicit = targetProvider === provider && modelIsPinned ? pinnedModel : undefined;
      return { provider: targetProvider, models: groqModelsToTry(explicit) };
    }

    const explicit = targetProvider === provider && modelIsPinned ? pinnedModel : undefined;
    return { provider: "gemini", models: geminiModelsToTry(explicit) };
  });
}

type JsonSchema = Record<string, unknown>;

/** Convert a Gemini response schema into a JSON Schema object for OpenAI structured outputs. */
export function geminiSchemaToJsonSchema(schema: Schema): JsonSchema {
  const rawType = String(schema.type ?? "OBJECT").toLowerCase();
  const json: JsonSchema = {
    type: rawType === "type_unspecified" ? "object" : rawType,
  };

  if (schema.description) json.description = schema.description;
  if (schema.enum?.length) json.enum = schema.enum;

  if (schema.properties) {
    json.properties = Object.fromEntries(
      Object.entries(schema.properties).map(([key, value]) => [key, geminiSchemaToJsonSchema(value)]),
    );
    json.additionalProperties = false;
  }

  if (schema.required?.length) json.required = schema.required;
  if (schema.items) json.items = geminiSchemaToJsonSchema(schema.items);
  return json;
}

function jsonSchemaIsStrict(schema: JsonSchema): boolean {
  if (schema.type === "object" && schema.properties && typeof schema.properties === "object") {
    const keys = Object.keys(schema.properties as Record<string, unknown>);
    const required = Array.isArray(schema.required) ? schema.required.map(String) : [];
    if (keys.some((key) => !required.includes(key))) return false;
    return Object.values(schema.properties as Record<string, JsonSchema>).every(jsonSchemaIsStrict);
  }

  if (schema.type === "array" && schema.items && typeof schema.items === "object") {
    return jsonSchemaIsStrict(schema.items as JsonSchema);
  }

  return true;
}

export type OpenAiResponseLike = {
  output_text?: string | null;
  status?: string | null;
  incomplete_details?: { reason?: string | null } | null;
  output?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string | null }>;
  }>;
};

/** Final assistant text from a Responses API payload. */
export function openAiResponseText(response: OpenAiResponseLike): string {
  const direct = typeof response.output_text === "string" ? response.output_text.trim() : "";
  if (direct) return direct;

  const chunks: string[] = [];
  for (const item of response.output ?? []) {
    if (item.type && item.type !== "message") continue;
    for (const part of item.content ?? []) {
      if ((part.type === "output_text" || part.type === "text" || !part.type) && part.text) {
        chunks.push(part.text);
      }
    }
  }
  return chunks.join("").trim();
}

/**
 * gpt-5*, gpt-6*, and o1/o3/o4 reasoning models. They reject `temperature` on
 * the Responses API (`400 Unsupported parameter: 'temperature'`), and
 * max_output_tokens counts their reasoning tokens. Dated snapshots and
 * fine-tune ids (`ft:gpt-6.3-astra:...`) are matched per segment.
 * gpt-4* chat models are not in this set.
 */
export function openAiModelRejectsTemperature(model: string): boolean {
  const segments = model.trim().toLowerCase().split(/[/:]/);
  return segments.some((segment) => {
    if (segment.startsWith("gpt-5") || segment.startsWith("gpt-6")) return true;
    return /^o[134](?:-|$)/.test(segment);
  });
}

/**
 * Answer budget plus reasoning headroom. Reasoning models default to effort
 * medium, and that trace is billed against max_output_tokens. gpt-4* keeps
 * the caller's budget unchanged.
 */
export function openAiMaxOutputTokens(model: string, maxTokens: number | undefined): number | undefined {
  if (maxTokens === undefined) return undefined;
  if (!openAiModelRejectsTemperature(model)) return maxTokens;
  return maxTokens + OPENAI_REASONING_HEADROOM;
}

/**
 * Incomplete Responses API payload. status "incomplete" is a failed response
 * even when the reason is not max_output_tokens. Returns the reason to surface.
 */
export function openAiIncompleteReason(response: OpenAiResponseLike): string | undefined {
  const reason = response.incomplete_details?.reason?.trim() || undefined;
  if (response.status === "incomplete" || reason === "max_output_tokens") {
    return reason ?? "unknown";
  }
  return undefined;
}

/**
 * Responses API body. gpt-6.3-astra is served from POST /v1/responses, and
 * json_schema structured outputs are the supported way to enforce responseSchema.
 * Reasoning models omit temperature, ask for low effort (they reject "none"),
 * and receive reasoning headroom on max_output_tokens.
 */
export function buildOpenAiResponsesBody(options: GenerateTextOptions, model: string) {
  const schema = options.responseSchema ? geminiSchemaToJsonSchema(options.responseSchema) : undefined;
  const reasoningModel = openAiModelRejectsTemperature(model);
  const temperature = reasoningModel ? undefined : options.temperature;
  const maxOutputTokens = openAiMaxOutputTokens(model, options.maxTokens);

  return {
    model,
    input: options.prompt,
    store: false as const,
    ...(options.systemInstruction ? { instructions: options.systemInstruction } : {}),
    ...(maxOutputTokens !== undefined ? { max_output_tokens: maxOutputTokens } : {}),
    ...(temperature !== undefined ? { temperature } : {}),
    ...(reasoningModel ? { reasoning: { effort: "low" as const } } : {}),
    ...(schema
      ? {
          text: {
            format: {
              type: "json_schema" as const,
              name: "structured_response",
              schema,
              strict: jsonSchemaIsStrict(schema),
            },
          },
        }
      : {}),
  };
}

export function isModelNotFoundError(error: unknown): boolean {
  if (error && typeof error === "object") {
    const record = error as { status?: unknown; code?: unknown; name?: unknown };
    if (record.status === 404 || record.code === "model_not_found" || record.name === "NotFoundError") {
      return true;
    }
  }

  const message = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    message.includes("404") ||
    message.includes("does not exist") ||
    message.includes("model_not_found")
  );
}

/** True for Groq llama ids, including meta-llama/*. Those models 404 on developer keys. */
export function isGroqLlamaModel(model: string): boolean {
  const name = model.trim().toLowerCase().split("/").pop() ?? "";
  return name.startsWith("llama");
}

function configuredGroqModel(envValue: string | undefined, fallback: string, envName: string): string {
  const configured = envValue?.trim();
  if (!configured) return fallback;
  if (!isGroqLlamaModel(configured)) return configured;

  console.warn(
    `[llm] ${envName}=${configured} is enterprise-only on Groq and is not used. Using ${fallback}.`,
  );
  return fallback;
}

/**
 * Groq models to call, in order. GROQ_MODEL then GROQ_FALLBACK_MODEL.
 * An explicit non-llama options.model is used alone. llama-* ids are dropped.
 */
export function groqModelsToTry(explicitModel?: string): string[] {
  const pinned = explicitModel?.trim();
  if (pinned && !isGroqLlamaModel(pinned)) return [pinned];
  if (pinned && isGroqLlamaModel(pinned)) {
    console.warn(`[llm] Refusing llama model ${pinned}. Using the GPT-OSS defaults.`);
  }

  const primary = configuredGroqModel(process.env.GROQ_MODEL, DEFAULT_GROQ_MODEL, "GROQ_MODEL");
  const secondary = configuredGroqModel(
    process.env.GROQ_FALLBACK_MODEL,
    DEFAULT_GROQ_FALLBACK_MODEL,
    "GROQ_FALLBACK_MODEL",
  );
  return [...new Set([primary, secondary])];
}

export function groqCompletionOptions(model: string, maxTokens: number): {
  max_tokens?: number;
  max_completion_tokens?: number;
  reasoning_effort?: "low";
  include_reasoning?: false;
} {
  if (model.startsWith("openai/gpt-oss")) {
    return {
      max_completion_tokens: maxTokens + GPT_OSS_REASONING_HEADROOM,
      reasoning_effort: "low",
      include_reasoning: false,
    };
  }

  return { max_tokens: maxTokens };
}

/** Final answer only. GPT-OSS reasoning stays in message.reasoning and is ignored. */
export function groqFinalContent(message: { content?: string | null } | null | undefined): string {
  const raw = typeof message?.content === "string" ? message.content : "";
  return raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

function isFallbackEligibleError(error: unknown): boolean {
  if (isModelNotFoundError(error)) return true;

  const status = (error as { status?: unknown } | null | undefined)?.status;
  if (typeof status === "number" && status >= 500) return true;

  const message = error instanceof Error
    ? `${error.name} ${error.message}`.toLowerCase()
    : String(error).toLowerCase();

  return (
    message.includes("401") ||
    message.includes("403") ||
    message.includes("429") ||
    message.includes("529") ||
    message.includes("503") ||
    message.includes("rate limit") ||
    message.includes("quota") ||
    message.includes("billing") ||
    message.includes("tokens per day") ||
    message.includes("overloaded") ||
    message.includes("timeout") ||
    message.includes("unavailable") ||
    message.includes("invalid_api_key") ||
    message.includes("incorrect api key") ||
    message.includes("max_output_tokens") ||
    message.includes("incomplete")
  );
}

/**
 * True when an error indicates the configured LLM provider(s) are unavailable
 * because of capacity, rate limits, quota exhaustion, or billing suspension —
 * a transient "try again later" condition, not a code bug. Scheduled content
 * scripts use this to skip gracefully (exit 0) instead of failing and opening a
 * failure issue every run while the providers are out.
 *
 * Intentionally omits bare "timeout" so a database/network timeout is not
 * mistaken for an LLM outage.
 */
export function isLlmUnavailableError(error: unknown): boolean {
  const message = (error instanceof Error ? error.message : String(error)).toLowerCase();

  return (
    message.includes("429") ||
    message.includes("503") ||
    message.includes("529") ||
    message.includes("rate limit") ||
    message.includes("quota") ||
    message.includes("tokens per day") ||
    message.includes("overloaded") ||
    message.includes("high demand") ||
    message.includes("unavailable") ||
    message.includes("suspended") ||
    message.includes("insufficient balance")
  );
}

/** Gemini 4 ids, including publisher-prefixed names such as models/gemini-4-neon. */
export function isGemini4Model(model: string): boolean {
  const name = model.trim().toLowerCase().split("/").pop() ?? "";
  return name.startsWith("gemini-4");
}

/**
 * Answer budget plus thinking headroom. Gemini 4 bills thought tokens against
 * maxOutputTokens, and the default thinking level (HIGH) can consume the
 * entire caller budget before any JSON is emitted.
 */
export function geminiMaxOutputTokens(model: string, maxTokens: number | undefined): number | undefined {
  if (maxTokens === undefined) return undefined;
  if (!isGemini4Model(model)) return maxTokens;
  return maxTokens + GEMINI_THINKING_HEADROOM;
}

/**
 * Gemini 4 rejects thinkingBudget (400 INVALID_ARGUMENT). LOW keeps a short
 * trace so structured JSON still fits. MINIMAL is not supported on Gemini 4.
 * includeThoughts is false so thought parts are omitted; extraction still
 * skips them when a response includes them anyway.
 */
export function geminiThinkingConfig(model: string): ThinkingConfig | undefined {
  if (!isGemini4Model(model)) return undefined;
  return {
    includeThoughts: false,
    thinkingLevel: "LOW" as ThinkingConfig["thinkingLevel"],
  };
}

export function geminiRequestConfig(options: GenerateTextOptions, model: string) {
  const maxOutputTokens = geminiMaxOutputTokens(model, options.maxTokens);
  const thinkingConfig = geminiThinkingConfig(model);
  return {
    ...(options.systemInstruction
      ? { systemInstruction: options.systemInstruction }
      : {}),
    ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
    ...(maxOutputTokens !== undefined ? { maxOutputTokens } : {}),
    ...(thinkingConfig ? { thinkingConfig } : {}),
    ...(options.responseSchema
      ? {
          responseMimeType: "application/json" as const,
          responseSchema: options.responseSchema,
        }
      : {}),
  };
}

export type GeminiPartLike = {
  text?: string;
  thought?: boolean;
};

export type GeminiResponseLike = {
  text?: string;
  candidates?: Array<{
    finishReason?: string;
    content?: { parts?: GeminiPartLike[] };
  }>;
};

/** Visible answer only. Thought parts (part.thought === true) are not JSON. */
export function geminiAnswerText(response: GeminiResponseLike): string {
  const parts = response.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) {
    return parts
      .filter((part) => part.thought !== true && typeof part.text === "string")
      .map((part) => part.text ?? "")
      .join("")
      .trim();
  }

  return typeof response.text === "string" ? response.text.trim() : "";
}

export function geminiResponseTruncated(response: GeminiResponseLike): boolean {
  const reason = String(response.candidates?.[0]?.finishReason ?? "").toUpperCase();
  return reason === "MAX_TOKENS" || reason === "FINISH_REASON_MAX_TOKENS";
}

function isGeminiEmptyOutputError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("did not contain text content");
}

async function generateWithGemini(
  options: GenerateTextOptions,
  models: string[],
): Promise<{ text: string; model: string }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not set; cannot use the Gemini provider.");
  }

  const ai = new GoogleGenAI({ apiKey });
  let lastError: unknown;

  for (let index = 0; index < models.length; index += 1) {
    const model = models[index];
    try {
      const response = await ai.models.generateContent({
        model,
        contents: options.prompt,
        config: geminiRequestConfig(options, model),
      });

      if (geminiResponseTruncated(response)) {
        throw new Error(`Gemini response truncated: max_output_tokens (${model})`);
      }

      const text = geminiAnswerText(response);
      if (!text) {
        throw new Error("Gemini response did not contain text content.");
      }
      return { text, model };
    } catch (error) {
      lastError = error;
      const nextModel = models[index + 1];
      if (nextModel && (isFallbackEligibleError(error) || isGeminiEmptyOutputError(error))) {
        console.warn(`[llm] Gemini model ${model} failed; trying ${nextModel}.`);
        continue;
      }
      throw error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Gemini request failed.");
}

/** OpenAI 400 when a model refuses the temperature field on /v1/responses. */
function isUnsupportedTemperatureError(error: unknown): boolean {
  const message = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return message.includes("unsupported parameter") && message.includes("temperature");
}

async function createOpenAiResponse(
  client: OpenAI,
  options: GenerateTextOptions,
  model: string,
) {
  const body = buildOpenAiResponsesBody(options, model);
  try {
    return await client.responses.create(body);
  } catch (error) {
    if (!("temperature" in body) || !isUnsupportedTemperatureError(error)) {
      throw error;
    }

    console.warn(`[llm] OpenAI model ${model} rejected temperature; retrying without it.`);
    return client.responses.create(
      buildOpenAiResponsesBody({ ...options, temperature: undefined }, model),
    );
  }
}

async function generateWithOpenAI(
  options: GenerateTextOptions,
  models: string[],
): Promise<{ text: string; model: string }> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not set; cannot use the OpenAI provider.");
  }

  const client = new OpenAI({ apiKey });
  let lastError: unknown;

  for (let index = 0; index < models.length; index += 1) {
    const model = models[index];
    try {
      const response = await createOpenAiResponse(client, options, model);
      const incompleteReason = openAiIncompleteReason(response);
      if (incompleteReason) {
        throw new Error(`OpenAI response incomplete: ${incompleteReason} (${model})`);
      }
      const content = openAiResponseText(response);
      if (!content) {
        throw new Error("OpenAI response did not contain text content.");
      }
      return { text: content, model };
    } catch (error) {
      lastError = error;
      const nextModel = models[index + 1];
      if (nextModel && isFallbackEligibleError(error)) {
        console.warn(`[llm] OpenAI model ${model} failed; trying ${nextModel}.`);
        continue;
      }
      throw error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error("OpenAI request failed.");
}

async function generateWithGroq(
  options: GenerateTextOptions,
  models = groqModelsToTry(options.model),
): Promise<{ text: string; model: string }> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw new Error("GROQ_API_KEY is not set; cannot use the Groq provider.");
  }

  const client = new OpenAI({
    apiKey,
    baseURL: process.env.GROQ_BASE_URL || DEFAULT_GROQ_BASE_URL,
  });

  const messages: { role: "system" | "user"; content: string }[] = [];
  if (options.systemInstruction) {
    messages.push({ role: "system", content: options.systemInstruction });
  }
  messages.push({ role: "user", content: options.prompt });

  const maxTokens = options.maxTokens ?? 1024;
  let lastError: unknown;

  for (let index = 0; index < models.length; index += 1) {
    const model = models[index];
    try {
      const completion = await client.chat.completions.create({
        model,
        ...groqCompletionOptions(model, maxTokens),
        ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
        ...(options.responseSchema
          ? { response_format: { type: "json_object" as const } }
          : {}),
        messages,
      });

      const content = groqFinalContent(completion.choices[0]?.message);
      if (!content) {
        throw new Error("Groq response did not contain text content.");
      }
      return { text: content, model };
    } catch (error) {
      lastError = error;
      const nextModel = models[index + 1];
      if (nextModel && isModelNotFoundError(error)) {
        console.warn(`[llm] Groq model ${model} returned 404; trying ${nextModel}.`);
        continue;
      }
      throw error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Groq request failed.");
}

/**
 * Single entry point for plain text generation across providers.
 * Returns the generated text alongside which provider/model handled it.
 */
export async function generateText(
  options: GenerateTextOptions,
): Promise<GenerateTextResult> {
  const targets = resolveBriefingTargets({
    provider: options.provider,
    model: options.model,
  });
  const errors: string[] = [];

  if (targets.length === 0) {
    throw new Error(
      "No LLM provider configured. Set OPENAI_API_KEY, GEMINI_API_KEY, or GROQ_API_KEY (or LLM_PROVIDER=openai|gemini|groq).",
    );
  }

  for (const target of targets) {
    try {
      if (target.provider === "gemini") {
        const result = await generateWithGemini(options, target.models);
        return { text: result.text, provider: "gemini", model: result.model };
      }

      if (target.provider === "openai") {
        const result = await generateWithOpenAI(options, target.models);
        return { text: result.text, provider: "openai", model: result.model };
      }

      const result = await generateWithGroq(options, target.models);
      return { text: result.text, provider: "groq", model: result.model };
    } catch (error) {
      errors.push(`${target.provider}: ${error instanceof Error ? error.message : String(error)}`);

      if (!isFallbackEligibleError(error)) {
        throw error;
      }

      console.warn(`[llm] provider ${target.provider} failed with a retryable error; trying fallback provider if available.`);
    }
  }

  throw new Error(`All configured LLM providers failed. ${errors.join(" | ")}`);
}
