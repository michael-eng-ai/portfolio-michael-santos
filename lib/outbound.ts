import { resolveAnalyticsContext } from "@/lib/analytics-context";

export type LinkKind =
  | "linkedin"
  | "github"
  | "x"
  | "email"
  | "resume_file"
  | "internal_file"
  | "external_other"
  | "internal";

const SITE_HOSTS = new Set(["michael.business", "www.michael.business"]);

/**
 * Describes where a link goes without leaking the full URL or query string,
 * so GA4 can group outbound/CV clicks by `link_kind` and `link_domain`.
 */
export function describeLink(href: string, pathname: string) {
  const { locale, pageType } = resolveAnalyticsContext(pathname);
  const base = { page_type: pageType, locale };

  if (href.startsWith("mailto:")) {
    return { ...base, link_kind: "email" as LinkKind, link_domain: "mailto" };
  }

  let url: URL;
  try {
    url = new URL(href, "https://michael.business");
  } catch {
    return { ...base, link_kind: "external_other" as LinkKind, link_domain: "unknown" };
  }

  const host = url.hostname.toLowerCase();
  const isInternal = SITE_HOSTS.has(host);
  const fileMatch = url.pathname.match(/\.(pdf|md|zip|docx?)$/i);

  let kind: LinkKind;
  if (isInternal) {
    kind = fileMatch ? (url.pathname.startsWith("/resume/") ? "resume_file" : "internal_file") : "internal";
  } else if (host.endsWith("linkedin.com")) {
    kind = "linkedin";
  } else if (host.endsWith("github.com")) {
    kind = "github";
  } else if (host === "x.com" || host.endsWith("twitter.com")) {
    kind = "x";
  } else {
    kind = "external_other";
  }

  return {
    ...base,
    link_kind: kind,
    link_domain: host,
    link_path: isInternal || kind === "github" ? url.pathname.slice(0, 100) : undefined,
    file_ext: fileMatch ? fileMatch[1].toLowerCase() : undefined,
  };
}
