import { readFile } from "node:fs/promises";

import { ImageResponse } from "next/og";

import { resolvePublicRasterDiskPath } from "@/lib/article-covers";
import { getNewsReferenceBySlug } from "@/lib/site-content";
import { companyConfig } from "@/lib/company";
import type { Locale } from "@/lib/site";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export async function generateImageMetadata({
  params,
}: {
  params: { locale: string; slug: string } | Promise<{ locale: string; slug: string }>;
}) {
  const resolved = await params;
  const item = await getNewsReferenceBySlug(resolved.slug);
  const title = item?.locales[resolved.locale as Locale]?.title ?? "News";

  return [
    {
      id: "cover",
      alt: title,
      size,
      contentType,
    },
  ];
}

export default async function OgImage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  const item = await getNewsReferenceBySlug(slug);
  const title = item?.locales[locale as Locale]?.title ?? companyConfig.title;
  const source = item?.sourceName ?? "";
  const diskPath = resolvePublicRasterDiskPath(item?.imageUrl);

  if (diskPath) {
    try {
      const bytes = await readFile(diskPath);
      const contentType = diskPath.toLowerCase().endsWith(".png")
        ? "image/png"
        : diskPath.toLowerCase().endsWith(".webp")
          ? "image/webp"
          : "image/jpeg";
      return new Response(bytes, {
        headers: {
          "Content-Type": contentType,
          "Cache-Control": "public, max-age=86400",
        },
      });
    } catch {
      // Fall through to the branded text card when the file cannot be read.
    }
  }

  return new ImageResponse(
    (
      <div
        style={{
          display: "flex",
          height: "100%",
          width: "100%",
          flexDirection: "column",
          justifyContent: "space-between",
          background:
            "radial-gradient(circle at 18% 20%, rgba(109, 185, 255, 0.28), transparent 32%), radial-gradient(circle at 82% 22%, rgba(157, 140, 255, 0.28), transparent 28%), linear-gradient(160deg, #0c1827 0%, #102032 45%, #13253a 100%)",
          padding: "54px 60px",
          color: "#f8fbff",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div
            style={{
              display: "flex",
              borderRadius: 999,
              border: "1px solid rgba(190, 207, 230, 0.18)",
              background: "rgba(255, 255, 255, 0.06)",
              padding: "10px 18px",
              fontSize: 24,
              letterSpacing: "0.2em",
              textTransform: "uppercase",
            }}
          >
            News
          </div>
          <div
            style={{
              display: "flex",
              borderRadius: 24,
              border: "1px solid rgba(190, 207, 230, 0.18)",
              background: "rgba(255, 255, 255, 0.05)",
              padding: "18px 22px",
              fontSize: 28,
            }}
          >
            michael.business
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 20,
            maxWidth: 1000,
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: 56,
              fontWeight: 700,
              lineHeight: 1.1,
              letterSpacing: "-0.04em",
            }}
          >
            {title.length > 90 ? `${title.slice(0, 87)}...` : title}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div style={{ display: "flex", fontSize: 28, color: "#dce8fb" }}>
            {companyConfig.name}
          </div>
          <div style={{ display: "flex", fontSize: 26, color: "#90b6ff" }}>
            {source}
          </div>
        </div>
      </div>
    ),
    size,
  );
}
