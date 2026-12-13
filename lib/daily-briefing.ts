import { Type, type Schema } from "@google/genai";
import { jsonrepair } from "jsonrepair";

import { toErrorMessage } from "@/lib/runtime";

export const BRIEFING_REQUIRED_FIELDS = [
  "titleEn",
  "titlePt",
  "summaryEn",
  "summaryPt",
  "whyItMattersEn",
  "whyItMattersPt",
  "editorialEn",
  "editorialPt",
  "tags",
] as const;

export type BriefingField = (typeof BRIEFING_REQUIRED_FIELDS)[number];

export type BriefingContent = {
  titleEn: string;
  titlePt: string;
  summaryEn: string;
  summaryPt: string;
  whyItMattersEn: string;
  whyItMattersPt: string;
  editorialEn: string;
  editorialPt: string;
  tags: string[];
  /** Visual concept derived from the briefing. Optional so older payloads still parse. */
  imagePrompt?: string;
};

export const BRIEFING_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    titleEn: {
      type: Type.STRING,
      description: "English headline, 8 words or fewer, naming the editorial tension.",
    },
    titlePt: {
      type: Type.STRING,
      description: "Brazilian Portuguese headline with correct diacritics.",
    },
    summaryEn: {
      type: Type.STRING,
      description: "Two or three English sentences on the trend and its engineering consequence.",
    },
    summaryPt: {
      type: Type.STRING,
      description: "The same summary in natural Brazilian Portuguese with diacritics.",
    },
    whyItMattersEn: {
      type: Type.STRING,
      description: "One or two sentences a staff data engineer would use to justify attention today.",
    },
    whyItMattersPt: {
      type: Type.STRING,
      description: "The same justification in Brazilian Portuguese.",
    },
    editorialEn: {
      type: Type.STRING,
      description: "English editorial, 320-450 words, flowing paragraphs, technically specific.",
    },
    editorialPt: {
      type: Type.STRING,
      description: "Brazilian Portuguese editorial, 320-450 words, not a literal translation.",
    },
    tags: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: "Topic tags supplied in the prompt. Keep them unchanged.",
    },
    imagePrompt: {
      type: Type.STRING,
      description:
        "One sentence visual concept for an editorial illustration of this briefing. Describe objects, materials, and composition only. Do not ask for words, letters, logos, or UI text.",
    },
  },
  required: [...BRIEFING_REQUIRED_FIELDS, "imagePrompt"],
};

export const BRIEFING_SYSTEM_INSTRUCTION = `You are Michael Santos, a senior data engineer writing for CTOs, staff data engineers, and analytics engineers.

Write with technical depth and a clear editorial point of view. Name real systems, failure modes, and tradeoffs: latency, cost, correctness, governance, and operability. Take a position a practitioner would defend, then say what a team should change.

English must be direct and specific. Brazilian Portuguese must be natural pt-BR with correct diacritics, written as its own essay rather than a word-for-word translation.

Return only schema-valid JSON. Do not wrap it in markdown.`;

export function buildDailyBriefingPrompt(
  headlines: Array<{ title: string }>,
  tags: string[],
): string {
  const headlineList = headlines.map((headline, index) => `${index + 1}. ${headline.title}`).join("\n");

  return `Write today's Daily Trend Briefing from the headlines below. Your reader already saw the news. They need the engineering judgment.

TRENDING HEADLINES (last 48 hours):
${headlineList}

RELATED TOPICS: ${tags.join(", ")}

EDITORIAL REQUIREMENTS:
1. Synthesize the headlines into 2-3 themes. Do not recap them one by one.
2. Open on the sharpest architectural or operational consequence, not on a scene-setting introduction.
3. Be specific: name technologies, patterns, and the constraint they put on a data platform (freshness, contract drift, warehouse cost, lineage, evaluation, access control, or incident response).
4. Take a position. Say what is overhyped, what is actually load-bearing, and what a senior data engineer should do this quarter.
5. End on a concrete recommendation: what to measure, what to stop building, or which interface to harden.
6. Write 320-450 words in each language as flowing paragraphs. No bullet lists inside the editorial fields.
7. Write original analysis. Do not quote or summarize a single article.

IMAGE:
Also return imagePrompt: one sentence describing a clean, modern editorial illustration of THIS briefing's topic and angle. Abstract data infrastructure only (pipelines, streams, contracts, warehouses, model-serving planes). No request for rendered words, letters, numbers, logos, watermarks, or screenshots.

FORMAT your response as JSON with exactly these fields:
{
  "titleEn": "Daily Trend Briefing: [theme in 8 words or fewer]",
  "titlePt": "[the same theme in Brazilian Portuguese, with diacritics]",
  "summaryEn": "2-3 sentences on the trend and the engineering consequence",
  "summaryPt": "the same summary in natural Brazilian Portuguese",
  "whyItMattersEn": "1-2 sentences on why a data team should act today",
  "whyItMattersPt": "the same justification in Brazilian Portuguese",
  "editorialEn": "320-450 word English editorial",
  "editorialPt": "320-450 word Brazilian Portuguese editorial",
  "tags": ${JSON.stringify(tags)},
  "imagePrompt": "one sentence visual concept derived from the editorial, with no text in the image"
}

Keep every required field. Return only the JSON object.`;
}

export function parseBriefingResponse(response: string): BriefingContent {
  const cleaned = response.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    try {
      parsed = JSON.parse(jsonrepair(cleaned));
    } catch (error) {
      throw new Error(`Invalid briefing JSON: ${toErrorMessage(error)}`);
    }
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid briefing JSON: response was not an object");
  }

  const record = parsed as BriefingContent;

  for (const field of BRIEFING_REQUIRED_FIELDS) {
    if (!record[field]) {
      throw new Error(`Missing required field: ${field}`);
    }
  }

  if (!Array.isArray(record.tags) || record.tags.some((tag) => typeof tag !== "string" || !tag.trim())) {
    throw new Error("Missing required field: tags");
  }

  const imagePrompt = typeof record.imagePrompt === "string" ? record.imagePrompt.trim() : "";
  return imagePrompt ? { ...record, imagePrompt } : { ...record, imagePrompt: undefined };
}
