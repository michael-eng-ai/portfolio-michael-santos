import { type Locale, localePath, siteConfig } from "@/lib/site";

type KnownSlugs = {
  articles: ReadonlySet<string>;
  projects: ReadonlySet<string>;
};

/** Case studies that articles mention by a name the site never used. */
const PROJECT_ALIASES: Record<string, string> = {
  "streaming-radar-api": "streaming-kafka-fastapi",
};

/** Accounts that are not Michael's, written in a few articles before his own projects' names. */
const WRONG_GITHUB_ACCOUNT = /https:\/\/github\.com\/(?:michael-business\/|michaelbusiness\/|michael\/business-)([a-z0-9-]+)(?=[)\s])/g;

/** Placeholder address left in the references of one article, before his own projects' names. */
const PLACEHOLDER_SITE = /\]\(https:\/\/portfolio\.example\.com\/([a-z0-9-]+)\)/g;

const CODE = /(```[\s\S]*?```|`[^`\n]*`)/g;
const SITE_LINK = new RegExp(
  `\\]\\((?:${siteConfig.url.replace(/\./g, "\\.")})?/(articles|news|projects)(?:/([a-z0-9-]+))?/?([?#][^)\\s]*)?(?=[)\\s])`,
  "g",
);

function targetPath(section: string, slug: string | undefined, known: KnownSlugs) {
  if (!slug) {
    return `/${section}`;
  }

  if (section === "projects") {
    const project = PROJECT_ALIASES[slug] ?? slug;
    return known.projects.has(project) ? `/projects/${project}` : "/projects";
  }

  // Some articles link to a news item as if it were an article. A news item that
  // is no longer stored sends the reader to the news list.
  return section === "articles" && known.articles.has(slug) ? `/articles/${slug}` : `/news/${slug}`;
}

/**
 * Links written inside articles have no language ("/projects/x"), and the site
 * only has pages under /en and /pt. Point them to the page in the reader's
 * language when the article is shown; the article files stay as they are.
 */
export function localizeArticleLinks(body: string, locale: Locale, known: KnownSlugs) {
  return body
    .split(CODE)
    .map((part, index) =>
      index % 2 === 1
        ? part
        : part
            .replace(
              SITE_LINK,
              (_match, section: string, slug: string | undefined, suffix = "") =>
                `](${localePath(locale, targetPath(section, slug, known))}${suffix}`,
            )
            .replace(
              PLACEHOLDER_SITE,
              (_match, slug: string) => `](${localePath(locale, targetPath("projects", slug, known))})`,
            )
            .replace(WRONG_GITHUB_ACCOUNT, (match, repository: string) =>
              known.projects.has(repository) ? `${siteConfig.githubUrl}/${repository}` : match,
            ),
    )
    .join("");
}
