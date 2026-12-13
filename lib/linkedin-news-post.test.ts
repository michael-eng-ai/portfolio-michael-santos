import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  DEFAULT_LINKEDIN_VERSION,
  buildLinkedinRestNewsPost,
  linkedInApiVersion,
  linkedInRestHeaders,
  publishNewsToLinkedIn,
} from "@/lib/linkedin-news-post";

const IMAGE_URN = "urn:li:image:briefing-cover";

function jsonResponse(status: number, body: unknown, headers?: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

describe("LinkedIn API version", () => {
  const previous = process.env.LINKEDIN_VERSION;

  afterEach(() => {
    if (previous === undefined) delete process.env.LINKEDIN_VERSION;
    else process.env.LINKEDIN_VERSION = previous;
  });

  it("defaults to the active 202611 release", () => {
    delete process.env.LINKEDIN_VERSION;
    expect(DEFAULT_LINKEDIN_VERSION).toBe("202611");
    expect(linkedInApiVersion()).toBe("202611");
    expect(linkedInRestHeaders("token")["LinkedIn-Version"]).toBe("202611");
    expect(linkedInApiVersion()).not.toBe("202612");
  });

  it("lets LINKEDIN_VERSION override the default", () => {
    process.env.LINKEDIN_VERSION = "202610";
    expect(linkedInApiVersion()).toBe("202610");
    expect(linkedInRestHeaders("token")["LinkedIn-Version"]).toBe("202610");
  });
});

describe("LinkedIn news image attachment", () => {
  const tempDirs: string[] = [];
  const previousVersion = process.env.LINKEDIN_VERSION;

  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
    if (previousVersion === undefined) delete process.env.LINKEDIN_VERSION;
    else process.env.LINKEDIN_VERSION = previousVersion;
  });

  it("builds an article card whose thumbnail is the generated image", () => {
    const post = buildLinkedinRestNewsPost({
      authorUrn: "urn:li:person:abc",
      commentary: "Iceberg contracts moved.",
      articleUrl: "https://michael.business/pt/news/daily-trend-briefing-2026-12-13",
      title: "Iceberg contracts",
      description: "Freshness is the casualty.",
      imageUrn: IMAGE_URN,
    });

    expect(post.content).toEqual({
      article: {
        source: "https://michael.business/pt/news/daily-trend-briefing-2026-12-13",
        thumbnail: IMAGE_URN,
        title: "Iceberg contracts",
        description: "Freshness is the casualty.",
      },
    });
    expect(post.commentary).toBe("Iceberg contracts moved.");
  });

  it("uploads the raster and attaches it to the LinkedIn post", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "linkedin-image-"));
    tempDirs.push(dir);
    const filePath = path.join(dir, "cover.png");
    await fs.writeFile(filePath, Buffer.from("png"));
    delete process.env.LINKEDIN_VERSION;
    const calls: Array<{ url: string; method: string; headers?: HeadersInit; body?: BodyInit | null }> = [];

    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      calls.push({ url, method: init?.method ?? "GET", headers: init?.headers, body: init?.body });
      if (url.includes("initializeUpload")) {
        return jsonResponse(200, {
          value: { uploadUrl: "https://upload.example/image", image: IMAGE_URN },
        });
      }
      if (url === "https://upload.example/image") {
        return new Response(null, { status: 201 });
      }
      if (url.endsWith("/rest/posts")) {
        return jsonResponse(201, {}, { "x-restli-id": "urn:li:share:99" });
      }
      throw new Error(`unexpected ${url}`);
    };

    const result = await publishNewsToLinkedIn({
      accessToken: "token",
      authorUrn: "urn:li:person:abc",
      commentary: "Read the analysis.",
      articleUrl: "https://michael.business/pt/news/daily-trend-briefing-2026-12-13",
      title: "Iceberg contracts",
      description: "Freshness is the casualty.",
      imagePath: filePath,
      fetchImpl,
    });

    expect(result).toEqual({ postId: "urn:li:share:99", attachment: "image" });
    expect(calls.map((call) => call.method)).toEqual(["POST", "PUT", "POST"]);
    expect(calls[0]?.headers).toMatchObject({ "LinkedIn-Version": "202611" });
    const posted = JSON.parse(String(calls[2]?.body));
    expect(posted.content.article.thumbnail).toBe(IMAGE_URN);
    expect(posted.content.article.source).toContain("/news/daily-trend-briefing-2026-12-13");
  });

  it("falls back to the article link preview when image upload fails", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "linkedin-image-"));
    tempDirs.push(dir);
    const filePath = path.join(dir, "cover.png");
    await fs.writeFile(filePath, Buffer.from("png"));
    const calls: string[] = [];

    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      calls.push(`${init?.method ?? "GET"} ${url}`);
      if (url.includes("initializeUpload")) {
        return jsonResponse(403, { message: "organization verification required" });
      }
      if (url.endsWith("/ugcPosts")) {
        return jsonResponse(201, {}, { "x-restli-id": "urn:li:ugcPost:7" });
      }
      throw new Error(`unexpected ${url}`);
    };

    const result = await publishNewsToLinkedIn({
      accessToken: "token",
      authorUrn: "urn:li:person:abc",
      commentary: "Read the analysis.",
      articleUrl: "https://michael.business/en/news/example",
      title: "Example",
      description: "Summary",
      imagePath: filePath,
      fetchImpl,
    });

    expect(result).toEqual({ postId: "urn:li:ugcPost:7", attachment: "article-link" });
    expect(calls.some((call) => call.includes("/rest/posts"))).toBe(false);
    expect(calls.some((call) => call.includes("/ugcPosts"))).toBe(true);
    const ugcCall = calls.find((call) => call.includes("/ugcPosts"));
    expect(ugcCall?.startsWith("POST")).toBe(true);
  });
});
