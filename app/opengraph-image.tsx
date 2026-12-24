import { ImageResponse } from "next/og";

import { companyConfig } from "@/lib/company";
import { SocialCard, socialCardSize } from "@/lib/social-card";

export const size = socialCardSize;

export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <SocialCard
        eyebrow="AI and Data Engineering"
        name={companyConfig.name}
        headline="AI agents, search over company knowledge and the data platforms behind them."
        topics={["AI agents", "Knowledge search", "Data platforms"]}
        footnote="João Pessoa, Brazil"
      />
    ),
    size,
  );
}
