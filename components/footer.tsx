import { TrackedExternalLink } from "@/components/tracked-external-link";
import { TrackedLink } from "@/components/tracked-link";
import { companyConfig, companyLocation } from "@/lib/company";
import { type NavItem, profileNavItems } from "@/lib/navigation";
import { Locale, copy, localePath, siteConfig } from "@/lib/site";

type FooterProps = {
  locale: Locale;
};

const headingClassName = "mb-8 text-[10px] font-black uppercase tracking-[0.3em] text-[var(--accent-mint)]";
const linkClassName =
  "text-xs font-bold uppercase tracking-widest text-gray-500 transition-colors hover:text-gray-900";

function FooterLinks({ locale, items }: { locale: Locale; items: NavItem[] }) {
  return items.map((item) => (
    <li key={item.href}>
      <TrackedLink
        href={item.href}
        eventName="navigation_click"
        eventParams={{ location: "footer", target: item.target, locale }}
        className={linkClassName}
      >
        {item.label}
      </TrackedLink>
    </li>
  ));
}

export function Footer({ locale }: FooterProps) {
  const companyItems: NavItem[] = [
    { href: localePath(locale, "/#services"), label: copy(locale, "What we do", "O que fazemos"), target: "services" },
    { href: localePath(locale, "/#work"), label: copy(locale, "AI projects", "Projetos de IA"), target: "work" },
    { href: localePath(locale, "/products"), label: copy(locale, "Products", "Produtos"), target: "products" },
    { href: localePath(locale, "/#company"), label: copy(locale, "Company", "A empresa"), target: "company" },
    { href: localePath(locale, "/contact"), label: copy(locale, "Contact", "Contato"), target: "contact" },
  ];
  const contentItems: NavItem[] = [
    { href: localePath(locale, "/articles"), label: copy(locale, "Articles", "Artigos"), target: "articles" },
    { href: localePath(locale, "/news"), label: copy(locale, "News", "Notícias"), target: "news" },
    { href: localePath(locale, "/radar"), label: "Tech Radar", target: "radar" },
    { href: localePath(locale, "/newsletter"), label: "Newsletter", target: "newsletter" },
  ];
  const personalLinks = [
    { href: siteConfig.linkedinUrl, label: "LinkedIn", channel: "linkedin", eventName: "contact_click" },
    { href: siteConfig.githubUrl, label: "GitHub", channel: "github", eventName: "external_link_click" },
    { href: siteConfig.xUrl, label: "X", channel: "x", eventName: "external_link_click" },
  ];

  return (
    <footer className="border-t border-gray-200 bg-gray-50 px-6 py-20 md:px-20">
      <div className="mx-auto max-w-7xl">
        <div className="mb-16 grid grid-cols-1 gap-16 md:grid-cols-12">
          <div className="md:col-span-5">
            <div className="mb-6 text-2xl font-black uppercase tracking-tighter text-gray-900">
              {companyConfig.name}
            </div>
            <p className="mb-6 max-w-md text-base leading-7 text-gray-600">
              {copy(
                locale,
                "AI in production, on data you can trust.",
                "IA em produção, com dados em que você confia.",
              )}
            </p>
            <TrackedExternalLink
              href={`mailto:${companyConfig.email}`}
              className="text-sm font-bold text-gray-900 underline decoration-gray-300 underline-offset-4 transition-colors hover:text-[var(--primary)]"
              eventName="contact_click"
              eventParams={{ channel: "email", location: "footer" }}
            >
              {companyConfig.email}
            </TrackedExternalLink>
          </div>

          <div className="grid grid-cols-2 gap-10 md:col-span-7 md:grid-cols-3">
            <div>
              <p className={headingClassName}>{copy(locale, "Company", "Empresa")}</p>
              <ul className="space-y-5">
                <FooterLinks locale={locale} items={companyItems} />
              </ul>
            </div>
            <div>
              <p className={headingClassName}>{copy(locale, "Content", "Conteúdo")}</p>
              <ul className="space-y-5">
                <FooterLinks locale={locale} items={contentItems} />
              </ul>
            </div>
            <div>
              <p className={headingClassName}>{siteConfig.name}</p>
              <ul className="space-y-5">
                <FooterLinks locale={locale} items={profileNavItems(locale)} />
                {personalLinks.map((item) => (
                  <li key={item.href}>
                    <TrackedExternalLink
                      href={item.href}
                      target="_blank"
                      rel="noreferrer"
                      eventName={item.eventName}
                      eventParams={{ channel: item.channel, location: "footer" }}
                      className={linkClassName}
                    >
                      {item.label}
                    </TrackedExternalLink>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div className="space-y-2 border-t border-gray-200 pt-10 text-sm leading-6 text-gray-600">
          <p className="font-semibold text-gray-900">{companyConfig.legalName}</p>
          <p>
            {copy(locale, "Trade name", "Nome fantasia")}: {companyConfig.name} &middot; CNPJ {companyConfig.taxId}{" "}
            &middot; {companyLocation(locale)}
          </p>
          <p>
            &copy; {new Date().getFullYear()} {companyConfig.name}
          </p>
        </div>
      </div>
    </footer>
  );
}
