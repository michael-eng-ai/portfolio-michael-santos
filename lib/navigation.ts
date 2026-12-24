import { Locale, copy, localePath } from "@/lib/site";

export type NavItem = {
  href: string;
  label: string;
  target: string;
};

/** Main menu of the company site. */
export function companyNavItems(locale: Locale): NavItem[] {
  return [
    { href: localePath(locale, "/#services"), label: copy(locale, "What we do", "O que fazemos"), target: "services" },
    { href: localePath(locale, "/#work"), label: copy(locale, "AI projects", "Projetos de IA"), target: "work" },
    { href: localePath(locale, "/articles"), label: copy(locale, "Articles", "Artigos"), target: "articles" },
    { href: localePath(locale, "/news"), label: copy(locale, "News", "Notícias"), target: "news" },
    { href: localePath(locale, "/radar"), label: "Radar", target: "radar" },
  ];
}

/** Menu of Michael's personal area: /michael, /projects and /resume. */
export function profileNavItems(locale: Locale): NavItem[] {
  return [
    { href: localePath(locale, "/michael"), label: copy(locale, "Profile", "Perfil"), target: "profile" },
    { href: localePath(locale, "/projects"), label: copy(locale, "Projects", "Projetos"), target: "projects" },
    { href: localePath(locale, "/resume"), label: copy(locale, "Resume", "Currículo"), target: "resume" },
  ];
}
