import assert from "node:assert/strict";

import {
  buildLinkedinCta,
  buildLinkedinHook,
  buildLinkedinLocaleCopy,
  buildLinkedinShareCommentary,
  firstSentence,
  stripGenericProofLine,
  stripLeadingHook,
} from "@/lib/linkedin-draft-copy";

const POSTGRES_TITLE =
  "PostgreSQL Temporal Tables for Real‑Time CDC: Reducing Latency and Cost";
const POSTGRES_EXCERPT =
  "Learn how PostgreSQL temporal tables cut CDC latency and storage spend while keeping SLOs intact – a proven pattern for fast‑moving data pipelines.";

const ZSTD_TITLE =
  "Delta Lake ZSTD Compression: Cutting Storage Costs While Boosting Write Throughput";
const ZSTD_EXCERPT =
  "After a sudden spike in storage bills, we applied ZSTD compression to Delta Lake tables, slashing costs 40% and improving write latency. Learn the step‑by‑step fix.";

function assertNoDuplicateHookOrGenericLine(text: string, hook: string) {
  const hookIndex = text.indexOf(hook);
  assert.notEqual(hookIndex, -1);
  assert.equal(text.indexOf(hook, hookIndex + hook.length), -1);
  assert.doesNotMatch(text, /Operational proof is in the GitHub repository/i);
  assert.doesNotMatch(text, /prova operacional está no repositório GitHub/i);
  assert.doesNotMatch(text, /michael\.business/i);
  assert.doesNotMatch(text, /lnkd\.in/i);
}

function run() {
  assert.equal(
    firstSentence("Fresher ops data matters. CDC closes the gap."),
    "Fresher ops data matters."
  );

  const title =
    "Agentic Databases Explained: AI Creates 4x More DBs Than Engineers";
  const excerpt =
    "Agentic databases with sub-10-second lifespans now dominate Lakebase. Discover strategies to manage faster iteration.";

  const hookEn = buildLinkedinHook({
    locale: "en",
    sourceType: "article",
    title,
    excerpt,
  });

  assert.notEqual(hookEn, title);
  assert.equal(
    hookEn,
    "Agentic databases with sub-10-second lifespans now dominate Lakebase."
  );

  const titleOnlyHook = buildLinkedinHook({
    locale: "en",
    sourceType: "article",
    title,
    excerpt: title,
  });
  assert.notEqual(titleOnlyHook, title);
  assert.match(titleOnlyHook, /business pressure/i);

  const projectHookPt = buildLinkedinHook({
    locale: "pt",
    sourceType: "project",
    title: "Lakehouse Platform: Databricks on AWS",
    excerpt: "Lakehouse Platform: Databricks on AWS",
  });
  assert.match(projectHookPt, /pressão real de entrega/i);

  const articleCta = buildLinkedinCta({
    locale: "en",
    sourceType: "article",
    hasProof: true,
  });
  assert.match(articleCta, /full article/i);
  assert.match(articleCta, /GitHub/i);
  assert.doesNotMatch(
    articleCta,
    /full story on the site and use GitHub as the operational proof point/i
  );

  const projectCta = buildLinkedinCta({
    locale: "pt",
    sourceType: "project",
    hasProof: false,
  });
  assert.match(projectCta, /case do projeto/i);

  const copy = buildLinkedinLocaleCopy({
    locale: "en",
    sourceType: "article",
    title,
    excerpt,
    hasProof: true,
  });
  assert.equal(copy.hook, hookEn);
  assert.equal(copy.body, "Discover strategies to manage faster iteration.");
  assert.doesNotMatch(copy.body, /Operational proof/i);
  assert.equal(copy.cta, articleCta);
  const assembled = buildLinkedinShareCommentary(copy);
  assertNoDuplicateHookOrGenericLine(assembled, copy.hook);
  assert.match(assembled, /Discover strategies to manage faster iteration/);

  // Real PostgreSQL post: the excerpt is a single sentence, so the body must
  // not repeat the hook or append the generic GitHub filler line.
  const postgres = buildLinkedinLocaleCopy({
    locale: "en",
    sourceType: "article",
    title: POSTGRES_TITLE,
    excerpt: POSTGRES_EXCERPT,
    hasProof: true,
  });
  assert.equal(postgres.hook, POSTGRES_EXCERPT);
  assert.equal(postgres.body, "");
  assert.doesNotMatch(postgres.body, /Operational proof/i);
  const postgresPost = buildLinkedinShareCommentary(postgres);
  assert.equal(
    postgresPost,
    `${POSTGRES_EXCERPT}\n\nRead the full article on the site, then open GitHub for operational proof.`
  );
  assertNoDuplicateHookOrGenericLine(postgresPost, postgres.hook);

  // Excerpt equals the hook after normalize: body stays empty, commentary is hook + CTA.
  const excerptEqualsHookPt =
    "Tabelas temporais no PostgreSQL reduzem a latência de CDC sem inflar o armazenamento.";
  const excerptOnlyHookPt = buildLinkedinLocaleCopy({
    locale: "pt",
    sourceType: "article",
    title: "Tabelas temporais no PostgreSQL para CDC em tempo real",
    excerpt: excerptEqualsHookPt,
    hasProof: true,
  });
  assert.equal(excerptOnlyHookPt.hook, excerptEqualsHookPt);
  assert.equal(excerptOnlyHookPt.body, "");
  assert.equal(
    buildLinkedinShareCommentary(excerptOnlyHookPt),
    `${excerptEqualsHookPt}\n\nLeia o artigo completo no site e abra o GitHub como prova operacional.`
  );
  assertNoDuplicateHookOrGenericLine(
    buildLinkedinShareCommentary(excerptOnlyHookPt),
    excerptOnlyHookPt.hook
  );

  // Real ZSTD post: keep the second sentence, drop the repeated hook + filler.
  const zstd = buildLinkedinLocaleCopy({
    locale: "en",
    sourceType: "article",
    title: ZSTD_TITLE,
    excerpt: ZSTD_EXCERPT,
    hasProof: true,
  });
  assert.equal(
    zstd.hook,
    "After a sudden spike in storage bills, we applied ZSTD compression to Delta Lake tables, slashing costs 40% and improving write latency."
  );
  assert.equal(zstd.body, "Learn the step‑by‑step fix.");
  assert.doesNotMatch(zstd.body, /Operational proof/i);
  const zstdPost = buildLinkedinShareCommentary(zstd);
  assert.equal(
    zstdPost,
    `${zstd.hook}\n\n${zstd.body}\n\nRead the full article on the site, then open GitHub for operational proof.`
  );
  assertNoDuplicateHookOrGenericLine(zstdPost, zstd.hook);

  // Already-generated drafts still have the old duplication; publish-time
  // commentary must sanitize them (including the Portuguese proof line).
  const stalePostgresCommentary = buildLinkedinShareCommentary({
    hook: POSTGRES_EXCERPT,
    body: `${POSTGRES_EXCERPT}\n\nOperational proof is in the GitHub repository referenced in this post.`,
    cta: "Read the full article on the site, then open GitHub for operational proof.",
  });
  assert.equal(stalePostgresCommentary, postgresPost);

  const staleZstdCommentary = buildLinkedinShareCommentary({
    hook: zstd.hook,
    body: `${ZSTD_EXCERPT}\n\nOperational proof is in the GitHub repository referenced in this post.`,
    cta: zstd.cta,
  });
  assert.equal(staleZstdCommentary, zstdPost);

  const stalePt = buildLinkedinShareCommentary({
    hook: "Gancho em português.",
    body: "Gancho em português. Detalhe útil.\n\nA prova operacional está no repositório GitHub referenciado neste post.",
    cta: "Leia o artigo completo no site e abra o GitHub como prova operacional.",
  });
  assert.equal(
    stalePt,
    "Gancho em português.\n\nDetalhe útil.\n\nLeia o artigo completo no site e abra o GitHub como prova operacional."
  );
  assert.equal(
    stripGenericProofLine(
      "Keep this.\n\nOperational proof is in the GitHub repository referenced in this post."
    ),
    "Keep this."
  );
  assert.equal(stripLeadingHook(POSTGRES_EXCERPT, POSTGRES_EXCERPT), "");

  // Excerpt that starts with the title should keep the first sentence as the
  // hook (not the generic "business pressure" fallback) and leave the rest
  // of the excerpt as the body.
  const duckdbTitle = "DuckDB Out-of-Core Memory Spills in S3 Parquet Scans";
  const duckdbExcerpt =
    "DuckDB Out-of-Core Memory Spills in S3 Parquet Scans crash pod workers during high-throughput loads. Tune buffer limits to prevent OOM errors and cut cloud costs.";
  const duckdb = buildLinkedinLocaleCopy({
    locale: "en",
    sourceType: "article",
    title: duckdbTitle,
    excerpt: duckdbExcerpt,
    hasProof: true,
  });
  assert.equal(
    duckdb.hook,
    "DuckDB Out-of-Core Memory Spills in S3 Parquet Scans crash pod workers during high-throughput loads."
  );
  assert.equal(
    duckdb.body,
    "Tune buffer limits to prevent OOM errors and cut cloud costs."
  );
  assert.doesNotMatch(duckdb.hook, /business pressure/i);
  const duckdbPost = buildLinkedinShareCommentary(duckdb);
  assertNoDuplicateHookOrGenericLine(duckdbPost, duckdb.hook);

  console.log("linkedin-draft-copy.test.ts: all assertions passed");
}

run();
