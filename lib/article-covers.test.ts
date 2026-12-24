import assert from "node:assert/strict";

import {
  coverHasOwnText,
  isGenericSvgCover,
  isRasterArticleCover,
} from "@/lib/article-covers";
import { resolveSocialShareImage } from "@/lib/seo";

function run() {
  assert.equal(isRasterArticleCover("/images/articles/foo.jpg"), true);
  assert.equal(isRasterArticleCover("/images/articles/foo.png"), true);
  assert.equal(isRasterArticleCover("/images/articles/foo.svg"), false);
  assert.equal(isGenericSvgCover("/images/articles/platform-modernization-patterns.svg"), true);
  assert.equal(isGenericSvgCover(undefined), true);

  assert.equal(resolveSocialShareImage("/images/articles/foo.jpg"), "/images/articles/foo.jpg");
  assert.equal(resolveSocialShareImage("/images/articles/foo.svg"), null);
  assert.equal(resolveSocialShareImage(undefined), null);

  assert.equal(coverHasOwnText("/images/projects/rag-knowledge-case.svg"), true);
  assert.equal(coverHasOwnText("/images/articles/foo.png"), true);
  assert.equal(coverHasOwnText("/images/articles/foo.jpg"), false);
  assert.equal(coverHasOwnText("/images/news/daily-trend-briefing-2026-12-24.png"), false);

  console.log("article-covers.test.ts: all assertions passed");
}

run();
