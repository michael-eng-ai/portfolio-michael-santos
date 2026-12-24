import { ImageResponse } from "next/og";

import { siteConfig } from "@/lib/site";
import { SocialCard, socialCardSize } from "@/lib/social-card";

export const dynamic = "force-static";

/** Share card for /michael and /projects. */
export function GET() {
  return new ImageResponse(
    (
      <SocialCard
        eyebrow="Data And AI"
        name={siteConfig.name}
        headline="Cloud data platforms on AWS, Azure and GCP: lakehouse, batch, CDC and streaming."
        topics={["Projects", "Open source"]}
        footnote="Senior Data Engineer"
      />
    ),
    socialCardSize,
  );
}
