import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  buildProtectedNewsSlugSet,
  collectNewsSlugsFromPublishedDraft,
  isDailyTrendBriefingSlug,
  isNewsRowSharedOnSocial,
  isProtectedNewsSlug,
  newsSlugFromSiteUrl,
  readPostedLinkedinNewsSlugs,
  readPostedNewsSlugsFromDrafts,
  selectNewsSlugsToDeactivate,
} from "@/lib/news-retention";

async function run() {
  assert.equal(isDailyTrendBriefingSlug("daily-trend-briefing-2026-11-24"), true);
  assert.equal(isDailyTrendBriefingSlug("daily-trend-briefing-2026-11-24-extra"), false);
  assert.equal(isDailyTrendBriefingSlug("streaming-governance-2026"), false);

  assert.equal(
    newsSlugFromSiteUrl(
      "https://michael.business/pt/news/daily-trend-briefing-2026-11-24?utm_source=linkedin",
    ),
    "daily-trend-briefing-2026-11-24",
  );
  assert.equal(newsSlugFromSiteUrl("/en/news/streaming-governance-2026"), "streaming-governance-2026");
  assert.equal(newsSlugFromSiteUrl("https://www.linkedin.com/feed/update/urn:li:share:1"), null);

  assert.equal(
    isNewsRowSharedOnSocial({
      slug: "posted-news",
      postedToLinkedinAt: "2026-11-24T11:34:16.071Z",
    }),
    true,
  );
  assert.equal(isNewsRowSharedOnSocial({ slug: "x-news", xPostStatus: "posted" }), true);
  assert.equal(isNewsRowSharedOnSocial({ slug: "pending", xPostStatus: "pending" }), false);

  const delivery = new Set(["streaming-governance-2026", "daily-trend-briefing-2026-11-30"]);
  const protectedSlugs = buildProtectedNewsSlugSet({
    deliverySlugs: delivery,
    draftSlugs: ["from-draft-news"],
    postedRows: [
      { slug: "db-linkedin-news", postedToLinkedinAt: "2026-11-20T10:00:00.000Z" },
      { slug: "pending-news", linkedinPostStatus: "pending" },
    ],
  });
  assert.equal(isProtectedNewsSlug("daily-trend-briefing-2026-11-24", protectedSlugs), true);
  assert.equal(isProtectedNewsSlug("streaming-governance-2026", protectedSlugs), true);
  assert.equal(isProtectedNewsSlug("from-draft-news", protectedSlugs), true);
  assert.equal(isProtectedNewsSlug("db-linkedin-news", protectedSlugs), true);
  assert.equal(isProtectedNewsSlug("pending-news", protectedSlugs), false);
  assert.equal(isProtectedNewsSlug("some-other-news", protectedSlugs), false);

  const active = [
    "fresh-news-1",
    "daily-trend-briefing-2026-12-01",
    "fresh-news-2",
    "daily-trend-briefing-2026-11-24",
    "streaming-governance-2026",
    "old-news-3",
    "old-news-4",
    "old-news-5",
  ];

  assert.deepEqual(selectNewsSlugsToDeactivate(active, protectedSlugs, 10), []);
  assert.deepEqual(selectNewsSlugsToDeactivate(active, protectedSlugs, 2), [
    "old-news-3",
    "old-news-4",
    "old-news-5",
  ]);
  assert.deepEqual(selectNewsSlugsToDeactivate(active, protectedSlugs, 1), [
    "fresh-news-2",
    "old-news-3",
    "old-news-4",
    "old-news-5",
  ]);
  assert.ok(
    !selectNewsSlugsToDeactivate(active, protectedSlugs, 1).includes("daily-trend-briefing-2026-11-24"),
  );
  assert.ok(
    !selectNewsSlugsToDeactivate(active, protectedSlugs, 1).includes("streaming-governance-2026"),
  );

  const dir = await mkdtemp(path.join(tmpdir(), "news-delivery-"));
  const filePath = path.join(dir, "linkedin-news-delivery.json");
  await writeFile(
    filePath,
    JSON.stringify({
      "daily-trend-briefing-2026-11-24": { postedAt: "2026-11-24T11:34:16.071Z" },
      "streaming-governance-2026": { postedAt: "2026-11-23T10:26:46.055Z" },
    }),
    "utf8",
  );
  const fromFile = await readPostedLinkedinNewsSlugs(filePath);
  assert.equal(fromFile.has("daily-trend-briefing-2026-11-24"), true);
  assert.equal(fromFile.has("streaming-governance-2026"), true);
  assert.equal((await readPostedLinkedinNewsSlugs(path.join(dir, "missing.json"))).size, 0);

  assert.deepEqual(
    collectNewsSlugsFromPublishedDraft({
      status: "published",
      publishedUrl: "https://www.linkedin.com/feed/update/urn:li:share:1",
      urls: {
        en: "https://michael.business/en/news/streaming-governance-2026?utm_source=linkedin",
        pt: "https://michael.business/pt/news/streaming-governance-2026?utm_source=linkedin",
      },
    }),
    ["streaming-governance-2026"],
  );
  assert.deepEqual(
    collectNewsSlugsFromPublishedDraft({
      status: "draft",
      urls: { en: "https://michael.business/en/news/not-posted-yet" },
    }),
    [],
  );

  const draftDir = path.join(dir, "linkedin");
  await mkdir(draftDir);
  await writeFile(
    path.join(draftDir, "article-published.json"),
    JSON.stringify({
      status: "published",
      publishedUrl: "https://www.linkedin.com/feed/update/urn:li:share:2",
      urls: {
        en: "https://michael.business/en/articles/some-article",
      },
    }),
    "utf8",
  );
  await writeFile(
    path.join(draftDir, "news-published.json"),
    JSON.stringify({
      status: "published",
      urls: {
        pt: "https://michael.business/pt/news/from-draft-news",
      },
    }),
    "utf8",
  );
  const fromDrafts = await readPostedNewsSlugsFromDrafts([draftDir]);
  assert.equal(fromDrafts.has("from-draft-news"), true);
  assert.equal(fromDrafts.has("some-article"), false);

  console.log("news-retention.test.ts: all assertions passed");
}

await run();
