"use client";

import { usePathname } from "next/navigation";

import { LocaleToggle } from "@/components/locale-toggle";
import { MobileNav } from "@/components/mobile-nav";
import { TrackedLink } from "@/components/tracked-link";
import { companyConfig } from "@/lib/company";
import { companyNavItems, profileNavItems } from "@/lib/navigation";
import { Locale, copy, isProfilePath, localePath, siteConfig } from "@/lib/site";

type HeaderProps = {
  locale: Locale;
};

export function Header({ locale }: HeaderProps) {
  const inProfile = isProfilePath(usePathname());
  const navItems = inProfile ? profileNavItems(locale) : companyNavItems(locale);

  return (
    <header className="fixed top-0 z-50 w-full border-b border-gray-200/50 bg-white/80 backdrop-blur-xl">
      <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-6">
        <TrackedLink
          href={localePath(locale, inProfile ? "/michael" : "/")}
          eventName="navigation_click"
          eventParams={{ location: "header", target: inProfile ? "profile" : "home", locale }}
          className="text-lg font-black uppercase tracking-tighter text-gray-900 sm:text-xl"
        >
          {inProfile ? (
            siteConfig.name
          ) : (
            <>
              {companyConfig.shortName}
              <span className="hidden text-[var(--primary)] sm:inline"> Insights</span>
            </>
          )}
        </TrackedLink>

        <nav className="hidden items-center gap-7 xl:gap-10 lg:flex">
          {navItems.map((item) => (
            <TrackedLink
              key={item.href}
              href={item.href}
              eventName="navigation_click"
              eventParams={{ location: "header", target: item.target, locale }}
              className="text-xs font-bold uppercase tracking-widest text-gray-500 transition-colors hover:text-[var(--primary)]"
            >
              {item.label}
            </TrackedLink>
          ))}
        </nav>

        <div className="flex items-center gap-4">
          <LocaleToggle locale={locale} />
          {inProfile ? (
            <TrackedLink
              href={localePath(locale)}
              eventName="navigation_click"
              eventParams={{ location: "header", target: "home", locale }}
              className="brand-button-secondary hidden px-5 py-2.5 text-sm font-bold tracking-tight sm:inline-flex"
            >
              {copy(locale, "Datasanti website", "Site da Datasanti")}
            </TrackedLink>
          ) : (
            <TrackedLink
              href={localePath(locale, "/contact")}
              eventName="navigation_click"
              eventParams={{ location: "header", target: "contact", locale }}
              className="brand-button-primary hidden px-6 py-2.5 text-sm font-bold tracking-tight sm:inline-flex"
            >
              {copy(locale, "Contact us", "Fale conosco")}
            </TrackedLink>
          )}
          <MobileNav locale={locale} />
        </div>
      </div>
    </header>
  );
}
