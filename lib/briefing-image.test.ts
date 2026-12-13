import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const imagesGenerate = vi.hoisted(() => vi.fn());

vi.mock("openai", () => {
  class OpenAI {
    images = { generate: imagesGenerate };
  }
  return { default: OpenAI };
});

import {
  DEFAULT_OPENAI_IMAGE_MODEL,
  DEFAULT_OPENAI_IMAGE_SIZE,
  buildBriefingImagePrompt,
  resolveBriefingNewsImage,
} from "@/lib/briefing-image";
import { resolveNewsImage } from "@/lib/editorial-images";

const briefing = {
  titleEn: "Daily Trend Briefing: Iceberg contracts outrun the warehouse",
  summaryEn: "Table contracts are moving faster than warehouse catalogs, and freshness SLOs are the casualty.",
  whyItMattersEn: "Teams that treat the catalog as the contract will ship stale joins.",
  editorialEn: "The useful move is to version the contract beside the stream, not inside the warehouse.",
  imagePrompt: "A navy lattice of glass pipelines feeding a graphite warehouse, one teal stream breaking out of the frame.",
  tags: ["lakehouse", "streaming"],
};

describe("briefing images", () => {
  beforeEach(() => {
    imagesGenerate.mockReset();
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("OPENAI_IMAGE_MODEL", "");
    vi.stubEnv("OPENAI_IMAGE_SIZE", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("builds the image prompt from the briefing topic, summary, and angle", () => {
    const prompt = buildBriefingImagePrompt(briefing);

    expect(prompt).toContain(briefing.imagePrompt);
    expect(prompt).toContain("freshness SLOs");
    expect(prompt).toContain("stale joins");
    expect(prompt).toContain("lakehouse");
    expect(prompt.toLowerCase()).toContain("do not render words");
  });

  it("keeps keyword art until the generated raster exists on disk", () => {
    const missing = resolveNewsImage({
      slug: "daily-trend-briefing-missing",
      imageUrl: "/images/news/daily-trend-briefing-missing.png",
      tags: ["lakehouse"],
      sourceName: "Daily Trend Briefing",
      category: { en: "Trend Briefing", pt: "Briefing de Tendencias" },
    });

    expect(missing).not.toBe("/images/news/daily-trend-briefing-missing.png");
    expect(missing?.endsWith(".svg")).toBe(true);
    expect(resolveNewsImage({
      slug: "cloud-ai",
      imageUrl: "/images/news/cloud-ai-signal.svg",
      tags: ["ai"],
    })).toBe("/images/news/cloud-ai-signal.svg");
  });

  it("falls back to resolveNewsImage when OPENAI_API_KEY is missing", async () => {
    const result = await resolveBriefingNewsImage({
      slug: "daily-trend-briefing-2026-12-13",
      tags: ["lakehouse"],
      category: { en: "Trend Briefing", pt: "Briefing de Tendencias" },
      sourceName: "Daily Trend Briefing",
      briefing,
    });

    expect(result.source).toBe("fallback");
    expect(result.imageUrl).toBe(resolveNewsImage({
      slug: "daily-trend-briefing-2026-12-13",
      imageUrl: null,
      tags: ["lakehouse"],
      category: { en: "Trend Briefing", pt: "Briefing de Tendencias" },
      sourceName: "Daily Trend Briefing",
    }));
    expect(imagesGenerate).not.toHaveBeenCalled();
  });

  it("saves a contextual png from b64_json and asks for the editorial size", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-openai");
    const png = Buffer.from("png-bytes");
    imagesGenerate.mockResolvedValue({ data: [{ b64_json: png.toString("base64") }] });
    const outputDir = await fs.mkdtemp(path.join(os.tmpdir(), "briefing-image-"));

    try {
      const result = await resolveBriefingNewsImage({
        slug: "daily-trend-briefing-2026-12-13",
        tags: briefing.tags,
        category: { en: "Trend Briefing", pt: "Briefing de Tendencias" },
        briefing,
        outputDir,
        publicPrefix: "/images/news",
      });

      expect(result).toMatchObject({
        source: "openai",
        imageUrl: "/images/news/daily-trend-briefing-2026-12-13.png",
        model: DEFAULT_OPENAI_IMAGE_MODEL,
      });
      const saved = await fs.readFile(result.filePath ?? "");
      expect(saved.equals(png)).toBe(true);
      expect(imagesGenerate).toHaveBeenCalledTimes(1);
      expect(imagesGenerate.mock.calls[0][0]).toMatchObject({
        model: DEFAULT_OPENAI_IMAGE_MODEL,
        size: DEFAULT_OPENAI_IMAGE_SIZE,
        n: 1,
        output_format: "png",
      });
      expect(imagesGenerate.mock.calls[0][0].prompt).toContain(briefing.imagePrompt);
      expect(imagesGenerate.mock.calls[0][0].response_format).toBeUndefined();
    } finally {
      await fs.rm(outputDir, { recursive: true, force: true });
    }
  });

  it("uses the editorial fallback when image generation fails", async () => {
    vi.stubEnv("OPENAI_API_KEY", "test-openai");
    imagesGenerate.mockRejectedValue(new Error("403 organization verification required for sk-test-secret"));

    const result = await resolveBriefingNewsImage({
      slug: "daily-trend-briefing-2026-12-13",
      tags: ["ai"],
      category: { en: "Trend Briefing", pt: "Briefing de Tendencias" },
      sourceName: "Daily Trend Briefing",
      briefing,
    });

    expect(result.source).toBe("fallback");
    expect(result.imageUrl).toBe(resolveNewsImage({
      slug: "daily-trend-briefing-2026-12-13",
      imageUrl: null,
      tags: ["ai"],
      sourceName: "Daily Trend Briefing",
      category: { en: "Trend Briefing", pt: "Briefing de Tendencias" },
    }));
    expect(result.imageUrl?.endsWith(".svg")).toBe(true);
  });
});
