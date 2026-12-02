import {
  getRequiredWriteDatabaseEnvKeys,
  updateNewsRowBySlug,
} from "@/lib/database";
import {
  buildProtectedNewsSlugSet,
  readPostedLinkedinNewsSlugs,
  readPostedNewsSlugsFromDrafts,
  selectNewsSlugsToDeactivate,
  type NewsSocialPostingFields,
} from "@/lib/news-retention";
import { queryPostgres } from "@/lib/postgres";
import { toErrorMessage, withRetry } from "@/lib/runtime";

const KEEP_ACTIVE_COUNT = 10;

type ActiveNewsRow = {
  slug: string;
  posted_to_linkedin_at: string | null;
  posted_to_x_at: string | null;
  linkedin_post_status: string | null;
  x_post_status: string | null;
};

async function fetchActiveNewsRows(): Promise<NewsSocialPostingFields[]> {
  const { rows } = await queryPostgres<ActiveNewsRow>(
    `select slug, posted_to_linkedin_at, posted_to_x_at, linkedin_post_status, x_post_status
     from public.news
     where is_active = true
     order by published_at desc`,
  );

  return rows.map((row) => ({
    slug: row.slug,
    postedToLinkedinAt: row.posted_to_linkedin_at,
    postedToXAt: row.posted_to_x_at,
    linkedinPostStatus: row.linkedin_post_status,
    xPostStatus: row.x_post_status,
  }));
}

async function main(): Promise<void> {
  const missingDatabaseEnv = getRequiredWriteDatabaseEnvKeys().filter((key) => !process.env[key]);

  if (missingDatabaseEnv.length > 0) {
    console.error(`ERROR: Missing required database env vars: ${missingDatabaseEnv.join(", ")}`);
    process.exit(1);
  }

  const activeRows = await fetchActiveNewsRows();
  const allActiveSlugs = activeRows.map((row) => row.slug);
  const [deliverySlugs, draftSlugs] = await Promise.all([
    readPostedLinkedinNewsSlugs(),
    readPostedNewsSlugsFromDrafts(),
  ]);
  const protectedSlugs = buildProtectedNewsSlugSet({
    deliverySlugs,
    draftSlugs,
    postedRows: activeRows,
  });
  const toDeactivate = selectNewsSlugsToDeactivate(
    allActiveSlugs,
    protectedSlugs,
    KEEP_ACTIVE_COUNT,
  );

  if (toDeactivate.length === 0) {
    console.log(
      `No cleanup needed. ${allActiveSlugs.length} active items; slugs already posted to LinkedIn or X are kept.`,
    );
    return;
  }

  console.log(
    `Found ${allActiveSlugs.length} active items. Deactivating ${toDeactivate.length} oldest unprotected slugs.`,
  );

  let deactivated = 0;
  for (const slug of toDeactivate) {
    try {
      await withRetry(
        () => updateNewsRowBySlug(slug, { is_active: false }),
        {
          attempts: 3,
          delayMs: 500,
          shouldRetry: (error) => toErrorMessage(error).length > 0,
        },
      );
      deactivated += 1;
    } catch (updateError: unknown) {
      console.warn(`SKIPPED deactivation: ${slug} -- ${toErrorMessage(updateError)}`);
    }
  }

  console.log(
    `CLEANUP: deactivated ${deactivated} items; LinkedIn/X-posted slugs and daily briefings were kept.`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
