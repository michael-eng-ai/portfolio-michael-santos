import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

import { buildPendingDeliveryQuery } from "@/lib/news-delivery";

function assertInOrder(file: string, parts: string[]) {
  const source = readFileSync(file, "utf8");
  const positions = parts.map((part) => source.indexOf(part));
  assert.ok(positions.every((position) => position >= 0), `${file}: a step is missing`);
  assert.deepEqual(positions, [...positions].sort((left, right) => left - right), `${file}: wrong order`);
}

function run() {
  // The curation and the clean-up take news off the site, so the analysis comes after both.
  const steps = ["content:curate:news", "content:cleanup:news", "content:enrich:news"];
  assertInOrder(".github/workflows/news-sync.yml", steps);
  assertInOrder("scripts/run-worker-task.ts", steps);

  // The clean-up drops the oldest news first, so the newest are analysed first.
  assert.match(
    readFileSync("lib/database.ts", "utf8"),
    /editorial_analysis is null and is_active = true order by published_at desc limit \$1/,
  );

  // An analysis alone must not put a news item in the LinkedIn queue.
  const linkedin = buildPendingDeliveryQuery("linkedin", 25, { requireEditorial: true, dailyBriefingsOnly: true });
  assert.match(linkedin.text, /posted_to_linkedin_at is null and editorial_analysis is not null and slug ~ \$2 /);
  assert.equal(linkedin.values[0], 25);
  const slugFilter = new RegExp(linkedin.values[1] as string);
  assert.ok(slugFilter.test("daily-trend-briefing-2026-12-26"));
  assert.ok(!slugFilter.test("the-new-stack-fermion-neutrino-2-local-e797f67b"));
  assert.match(readFileSync("scripts/post-to-linkedin.ts", "utf8"), /dailyBriefingsOnly: true/);

  // Turning X posting on must not publish the backlog or ordinary news.
  const x = buildPendingDeliveryQuery("x", 50, { dailyBriefingsOnly: true, maxAgeDays: 3 });
  assert.equal(
    x.text,
    "select * from public.news where is_active = true and posted_to_x_at is null and slug ~ $2 and published_at > now() - make_interval(days => $3::int) order by published_at asc limit $1",
  );
  assert.deepEqual(x.values, [50, linkedin.values[1], 3]);
  assert.match(readFileSync("scripts/post-news-to-x.ts", "utf8"), /dailyBriefingsOnly: true,\s+maxAgeDays: MAX_BRIEFING_AGE_DAYS/);

  // GitHub owns every step now: no workflow hands work to the virtual machine, and X stays off by default.
  for (const file of readdirSync(".github/workflows")) {
    assert.doesNotMatch(readFileSync(`.github/workflows/${file}`, "utf8"), /VM_OWNS_/, file);
  }
  assert.match(readFileSync(".github/workflows/news-sync.yml", "utf8"), /vars\.X_POSTING_ENABLED == 'true'/);

  console.log("news-pipeline-order.test.ts: all assertions passed");
}

run();
