import { restorePortugueseDiacritics } from "@/lib/portuguese-text";

export const locales = ["en", "pt"] as const;

export type Locale = (typeof locales)[number];

export const defaultLocale: Locale = "en";

export const localeMetadata = {
  en: {
    bcp47: "en-US",
    openGraph: "en_US",
    label: "English",
  },
  pt: {
    bcp47: "pt-BR",
    openGraph: "pt_BR",
    label: "Portuguese",
  },
} as const;

export const siteConfig = {
  name: "Michael Santos",
  role: "Data Engineering & AI",
  title: "Michael Barbosa Santos | Senior Data Engineer",
  tagline: "Growth starts with your data.",
  description:
    "Turning raw data into real-time decisions. Data pipelines, lakehouse architectures, and AI infrastructure that drive business growth.",
  url: "https://michael.business",
  location: "João Pessoa, Brazil",
  email: "eng.michaelbarbosa@hotmail.com",
  linkedinUrl: "https://www.linkedin.com/in/michael-bs/",
  githubUrl: "https://github.com/michael-eng-ai",
  xUrl: "https://x.com/michael_ai_4o",
  twitterHandle: "@michael_ai_4o",
  defaultSocialImage: "/opengraph-image",
  profileSocialImage: "/profile-card.png",
  keywords: [
    "data engineering",
    "artificial intelligence",
    "AI strategy",
    "modern data platform",
    "business intelligence",
    "digital strategy",
    "data architecture",
    "machine learning operations",
    "portfolio",
    "data engineer portfolio",
    "lakehouse architecture",
    "dbt",
    "databricks",
    "snowflake",
    "apache spark",
    "data pipeline",
    "MLOps",
    "real-time analytics",
    "CDC pipeline",
    "engenharia de dados",
    "inteligência artificial",
    "plataforma de dados",
    "arquitetura de dados",
    "estratégia digital",
  ],
};

export function isLocale(value: string): value is Locale {
  return locales.includes(value as Locale);
}

export function copy(locale: Locale, en: string, pt: string) {
  // Portuguese UI strings are authored without diacritics in many places;
  // restore the common ones at render time so the PT site reads correctly.
  return locale === "pt" ? restorePortugueseDiacritics(pt) : en;
}

export function localePath(locale: Locale, path = "") {
  const normalized = path.startsWith("/") ? path : `/${path}`;

  // "/#services" is a section of the home page: /pt#services, not /pt/#services.
  if (normalized.startsWith("/#")) {
    return `/${locale}${normalized.slice(1)}`;
  }

  return `/${locale}${normalized === "/" ? "" : normalized}`;
}

/**
 * Sections that belong to Michael's personal area. Their URLs did not move when
 * the company took over the home page, because LinkedIn posts, X posts, article
 * bodies link to them. The old /resume addresses redirect to LinkedIn in next.config.mjs.
 */
export const profileSections = ["michael", "projects"] as const;

export function isProfilePath(pathname: string) {
  const segments = pathname.split("/").filter(Boolean);
  const section = isLocale(segments[0] ?? "") ? segments[1] : segments[0];

  return (profileSections as readonly string[]).includes(section ?? "");
}

export function resolveRequestLocale(input: {
  acceptLanguage?: string | null;
  preferredLocale?: string | null;
}) {
  if (input.preferredLocale && isLocale(input.preferredLocale)) {
    return input.preferredLocale;
  }

  const acceptLanguage = input.acceptLanguage?.toLowerCase() ?? "";

  if (acceptLanguage.includes("pt")) {
    return "pt";
  }

  if (acceptLanguage.includes("en")) {
    return "en";
  }

  return defaultLocale;
}
