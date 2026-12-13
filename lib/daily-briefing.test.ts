import { describe, expect, it } from "vitest";

import {
  BRIEFING_REQUIRED_FIELDS,
  BRIEFING_SCHEMA,
  buildDailyBriefingPrompt,
  parseBriefingResponse,
} from "@/lib/daily-briefing";

describe("daily briefing copy", () => {
  it("keeps the required fields and asks for a visual concept", () => {
    const prompt = buildDailyBriefingPrompt(
      [{ title: "Iceberg REST catalogs gain commit guarantees" }],
      ["lakehouse", "streaming"],
    );

    for (const field of BRIEFING_REQUIRED_FIELDS) {
      expect(prompt).toContain(field);
    }
    expect(prompt).toContain("imagePrompt");
    expect(prompt).toContain("Brazilian Portuguese");
    expect(prompt).toContain("Iceberg REST catalogs");
    expect(BRIEFING_SCHEMA.required).toEqual([...BRIEFING_REQUIRED_FIELDS, "imagePrompt"]);
  });

  it("parses a briefing without imagePrompt so older payloads stay valid", () => {
    const parsed = parseBriefingResponse(JSON.stringify({
      titleEn: "Daily Trend Briefing: Contracts",
      titlePt: "Briefing: contratos",
      summaryEn: "Contracts moved.",
      summaryPt: "Os contratos mudaram.",
      whyItMattersEn: "Freshness slipped.",
      whyItMattersPt: "O frescor caiu.",
      editorialEn: "Write the contract beside the stream.",
      editorialPt: "Escreva o contrato ao lado do stream.",
      tags: ["lakehouse"],
    }));

    expect(parsed.imagePrompt).toBeUndefined();
    expect(parsed.tags).toEqual(["lakehouse"]);
  });

  it("keeps a model-authored image prompt", () => {
    const parsed = parseBriefingResponse(`\`\`\`json
{"titleEn":"T","titlePt":"T","summaryEn":"S","summaryPt":"S","whyItMattersEn":"W","whyItMattersPt":"W","editorialEn":"E","editorialPt":"E","tags":["ai"],"imagePrompt":"  A teal stream over navy pipework.  "}
\`\`\``);

    expect(parsed.imagePrompt).toBe("A teal stream over navy pipework.");
  });
});
