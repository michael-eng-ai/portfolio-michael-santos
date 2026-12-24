import type { MetadataRoute } from "next";

import { companyConfig } from "@/lib/company";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: companyConfig.name,
    short_name: companyConfig.shortName,
    description: companyConfig.description,
    start_url: "/en",
    display: "standalone",
    background_color: "#0c1827",
    theme_color: "#0c1827",
    icons: [
      {
        src: "/icon",
        sizes: "192x192",
        type: "image/png",
      },
    ],
  };
}
