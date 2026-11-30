import assert from "node:assert/strict";

import { buildLinkedinShareCommentary } from "@/lib/linkedin-draft-copy";
import {
  buildLinkedinPublishedUrl,
  buildLinkedinUgcShareContent,
  publishLinkedinDraft,
  requiresLinkedinEditorialApproval,
} from "@/lib/linkedin";

import type { LinkedinDraft } from "@/lib/content";

async function run() {
  assert.equal(buildLinkedinPublishedUrl(null), null);
  assert.equal(buildLinkedinPublishedUrl(""), null);
  assert.equal(buildLinkedinPublishedUrl("unknown"), null);
  assert.equal(
    buildLinkedinPublishedUrl("urn:li:ugcPost:123"),
    "https://www.linkedin.com/feed/update/urn%3Ali%3AugcPost%3A123"
  );
  assert.equal(
    buildLinkedinPublishedUrl(
      "https://www.linkedin.com/feed/update/urn:li:ugcPost:9"
    ),
    "https://www.linkedin.com/feed/update/urn:li:ugcPost:9"
  );
  for (const sourceType of ["article", "signal"] as const) {
    assert.equal(
      requiresLinkedinEditorialApproval({ sourceType, status: "draft" }),
      true
    );
    assert.equal(
      requiresLinkedinEditorialApproval({ sourceType, status: "approved" }),
      false
    );
  }
  assert.equal(
    requiresLinkedinEditorialApproval({
      sourceType: "project",
      status: "draft",
    }),
    false
  );

  // The shared publisher (also used by the API route) must stop an unapproved
  // article before inspecting metadata, credentials or sending a request.
  const result = await publishLinkedinDraft({
    sourceType: "article",
    status: "draft",
  } as LinkedinDraft);
  assert.equal(result.published, false);
  assert.match(
    "reason" in result ? result.reason : "",
    /requires? editorial approval/i
  );

  const siteUrl =
    "https://michael.business/en/articles/postgresql-temporal-tables-for-real-time-cdc-reducing-latency-and-cost?utm_source=linkedin&utm_medium=social&utm_campaign=postgresql-temporal-tables-for-real-time-cdc-reducing-latency-and-cost&utm_content=en";
  const hook =
    "Learn how PostgreSQL temporal tables cut CDC latency and storage spend while keeping SLOs intact – a proven pattern for fast‑moving data pipelines.";
  const commentary = buildLinkedinShareCommentary({
    hook,
    body: `${hook}\n\nOperational proof is in the GitHub repository referenced in this post.`,
    cta: "Read the full article on the site, then open GitHub for operational proof.",
  });
  assert.doesNotMatch(commentary, /michael\.business|lnkd\.in|github\.com/i);

  // Even when an image asset is also available, the site URL must win so the
  // OG card is attached instead of an IMAGE share plus a raw shortened URL.
  const share = buildLinkedinUgcShareContent({
    commentary,
    articleUrl: siteUrl,
    title: hook,
    description: hook,
    imageAssetUrn: "urn:li:digitalmediaAsset:fake",
  });
  assert.equal(share.shareMediaCategory, "ARTICLE");
  const media = "media" in share ? share.media[0] : undefined;
  assert.equal(
    media && "originalUrl" in media ? media.originalUrl : undefined,
    siteUrl
  );
  assert.equal(share.shareCommentary.text, commentary);
  assert.doesNotMatch(share.shareCommentary.text, /https?:\/\//);

  const imageOnly = buildLinkedinUgcShareContent({
    commentary: "Photo only",
    imageAssetUrn: "urn:li:digitalmediaAsset:fake",
  });
  assert.equal(imageOnly.shareMediaCategory, "IMAGE");

  console.log("linkedin-publish-url.test.ts: ok");
}

await run();
