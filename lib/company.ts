import { Locale, copy } from "@/lib/site";

/**
 * Datasanti Insights is the organization behind michael.business.
 * `siteConfig` in lib/site.ts still describes Michael, who signs the articles
 * and owns the /michael, /projects and /resume pages.
 */
export const companyConfig = {
  name: "Datasanti Insights",
  shortName: "Datasanti",
  legalName: "MICHAEL BARBOSA DOS SANTOS CONSULTORIA EM TI LTDA",
  taxId: "61.574.502/0001-10",
  email: "contact@michael.business",
  title: "Datasanti Insights | AI and Data Engineering",
  description:
    "Datasanti Insights builds AI agents, search over company knowledge and the data platforms behind them, with sources, human approval and measured cost.",
  city: "João Pessoa",
  region: "PB",
  countryCode: "BR",
} as const;

export function companyLocation(locale: Locale) {
  return `${companyConfig.city}, ${companyConfig.region}, ${copy(locale, "Brazil", "Brasil")}`;
}
