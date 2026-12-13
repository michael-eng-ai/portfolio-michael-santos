import { promises as fs } from "node:fs";
import path from "node:path";

import OpenAI from "openai";

import { isRasterArticleCover } from "@/lib/article-covers";
import type { BriefingContent } from "@/lib/daily-briefing";
import { resolveNewsImage } from "@/lib/editorial-images";

export const DEFAULT_OPENAI_IMAGE_MODEL = "gpt-image-2.6-flare";
export const DEFAULT_OPENAI_IMAGE_SIZE = "1536x1024";

const IMAGE_SIZES = new Set(["1024x1024", "1536x1024", "1024x1536"]);

const ART_DIRECTION = `Clean, modern editorial illustration for a senior data engineering briefing.
Landscape composition for a news card and a LinkedIn feed image.
Abstract data infrastructure only: pipelines, streams, contracts, warehouses, or model-serving planes, whichever the subject calls for.
Deep navy, graphite, and one teal accent. Crisp geometry, generous negative space, precise 3D or flat editorial rendering.
Do not render words, letters, numbers, logos, watermarks, signage, UI chrome, or human faces.`;

export type BriefingImageSource = "openai" | "fallback";

export type BriefingImageResult = {
  imageUrl: string;
  source: BriefingImageSource;
  filePath?: string;
  model?: string;
};

type ImageResolveInput = {
  slug: string;
  tags?: string[];
  category?: { en?: string; pt?: string } | null;
  sourceName?: string;
};

function redactSecrets(message: string): string {
  return message.replace(/sk-[A-Za-z0-9_-]+/g, "sk-redacted").slice(0, 300);
}

export function resolveOpenAiImageModel(explicit?: string): string {
  return explicit?.trim() || process.env.OPENAI_IMAGE_MODEL?.trim() || DEFAULT_OPENAI_IMAGE_MODEL;
}

export function resolveOpenAiImageSize(): "1024x1024" | "1536x1024" | "1024x1536" {
  const configured = process.env.OPENAI_IMAGE_SIZE?.trim();
  if (configured && IMAGE_SIZES.has(configured)) {
    return configured as "1024x1024" | "1536x1024" | "1024x1536";
  }
  return DEFAULT_OPENAI_IMAGE_SIZE;
}

function firstSentence(value: string | undefined, maxLength: number): string {
  const trimmed = value?.replace(/\s+/g, " ").trim() ?? "";
  if (!trimmed) return "";
  const sentence = trimmed.split(/(?<=[.!?])\s/)[0] ?? trimmed;
  return sentence.length > maxLength ? `${sentence.slice(0, maxLength - 1).trim()}…` : sentence;
}

/**
 * Image prompt built from the briefing itself: topic, summary, and editorial angle.
 * The art direction forbids embedded text so the card stays clean.
 */
export function buildBriefingImagePrompt(
  briefing: Pick<BriefingContent, "titleEn" | "summaryEn" | "whyItMattersEn" | "editorialEn" | "imagePrompt" | "tags">,
): string {
  const concept = [
    briefing.titleEn.trim(),
    briefing.summaryEn.trim(),
    briefing.imagePrompt?.trim(),
  ].filter(Boolean).join(" ");
  const angle = firstSentence(briefing.whyItMattersEn, 280);
  const editorial = firstSentence(briefing.editorialEn, 280);

  return [
    ART_DIRECTION,
    `Subject, taken from this briefing: ${concept}`,
    angle ? `Editorial angle to show without text: ${angle}` : "",
    editorial && editorial !== angle ? `Supporting idea, visual only: ${editorial}` : "",
    briefing.tags?.length ? `Themes: ${briefing.tags.join(", ")}` : "",
  ].filter(Boolean).join("\n\n");
}

export function fallbackBriefingImage(input: ImageResolveInput): string {
  return resolveNewsImage({
    slug: input.slug,
    imageUrl: null,
    sourceName: input.sourceName ?? "Daily Trend Briefing",
    tags: input.tags,
    category: input.category,
  }) ?? "/images/news/cloud-platform-signal.svg";
}

type GeneratedImage = {
  data?: Array<{ b64_json?: string | null } | null> | null;
};

export async function generateOpenAiEditorialImage(input: {
  slug: string;
  prompt: string;
  outputDir?: string;
  publicPrefix?: string;
  model?: string;
}): Promise<{ filePath: string; publicUrl: string; model: string; bytes: number }> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not set; cannot generate an editorial image.");
  }

  const model = resolveOpenAiImageModel(input.model);
  const size = resolveOpenAiImageSize();
  const client = new OpenAI({ apiKey });
  // GPT image models return b64_json from POST /v1/images/generations.
  // response_format is not accepted by that family, so it is omitted.
  const response = await client.images.generate({
    model,
    prompt: input.prompt,
    size,
    n: 1,
    output_format: "png",
  }) as GeneratedImage;

  const b64 = response.data?.[0]?.b64_json;
  if (!b64) {
    throw new Error("OpenAI image response did not contain b64_json.");
  }

  const outputDir = input.outputDir
    ? path.resolve(input.outputDir)
    : path.join(process.cwd(), "public", "images", "news");
  const publicPrefix = input.publicPrefix ?? "/images/news";
  const fileName = `${input.slug}.png`;
  const filePath = path.join(outputDir, fileName);
  const buffer = Buffer.from(b64, "base64");

  await fs.mkdir(outputDir, { recursive: true });
  await fs.writeFile(filePath, buffer);

  return {
    filePath,
    publicUrl: `${publicPrefix}/${fileName}`,
    model,
    bytes: buffer.byteLength,
  };
}

/**
 * Generate a contextual cover for the briefing. Any missing key or API failure
 * falls back to the existing keyword editorial image so the daily run still publishes.
 */
export async function resolveBriefingNewsImage(input: ImageResolveInput & {
  briefing: Pick<BriefingContent, "titleEn" | "summaryEn" | "whyItMattersEn" | "editorialEn" | "imagePrompt" | "tags">;
  outputDir?: string;
  publicPrefix?: string;
}): Promise<BriefingImageResult> {
  const fallback = fallbackBriefingImage(input);
  if (!process.env.OPENAI_API_KEY?.trim()) {
    console.warn("[briefing-image] OPENAI_API_KEY is not set; using the editorial fallback image.");
    return { imageUrl: fallback, source: "fallback" };
  }

  try {
    const generated = await generateOpenAiEditorialImage({
      slug: input.slug,
      prompt: buildBriefingImagePrompt(input.briefing),
      outputDir: input.outputDir,
      publicPrefix: input.publicPrefix,
    });
    console.log(
      `[briefing-image] saved ${generated.publicUrl} via ${generated.model} (${generated.bytes} bytes)`,
    );
    return {
      imageUrl: generated.publicUrl,
      source: "openai",
      filePath: generated.filePath,
      model: generated.model,
    };
  } catch (error) {
    const message = redactSecrets(error instanceof Error ? error.message : String(error));
    console.warn(`[briefing-image] OpenAI image generation failed; using the editorial fallback image. ${message}`);
    return { imageUrl: fallback, source: "fallback" };
  }
}

export function isPublishableBriefingRaster(imageUrl?: string | null): boolean {
  return isRasterArticleCover(imageUrl);
}
