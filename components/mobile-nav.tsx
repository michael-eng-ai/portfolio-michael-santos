"use client";

import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";

import { trackEvent } from "@/lib/analytics";
import { companyNavItems, profileNavItems } from "@/lib/navigation";
import { Locale, copy, isProfilePath, localePath, siteConfig } from "@/lib/site";

type MobileNavProps = {
  locale: Locale;
};

export function MobileNav({ locale }: MobileNavProps) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const pathname = usePathname();

  useEffect(() => { setMounted(true); }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [open]);

  const inProfile = isProfilePath(pathname);
  const navItems = inProfile
    ? [
        ...profileNavItems(locale),
        { href: localePath(locale), label: copy(locale, "Datasanti website", "Site da Datasanti"), target: "home" },
      ]
    : [
        ...companyNavItems(locale),
        { href: localePath(locale, "/newsletter"), label: "Newsletter", target: "newsletter" },
        { href: localePath(locale, "/contact"), label: copy(locale, "Contact", "Contato"), target: "contact" },
        { href: localePath(locale, "/michael"), label: siteConfig.name, target: "profile" },
      ];

  const panel = open ? (
    <div className="fixed inset-x-0 bottom-0 top-[80px] z-50 overflow-y-auto bg-white xl:hidden">
      <nav id="mobile-navigation" className="container-shell flex flex-col gap-1 py-6">
        {navItems.map((item) => {
          const isActive = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => {
                trackEvent("navigation_click", {
                  location: "mobile_nav",
                  target: item.target,
                  locale,
                });
                // Links to a section of the current page do not change the pathname.
                setOpen(false);
              }}
              className={`rounded-2xl px-5 py-4 text-lg font-medium transition ${
                isActive
                  ? "bg-gray-100 text-gray-900"
                  : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  ) : null;

  return (
    <div className="xl:hidden">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
        aria-controls="mobile-navigation"
        className="flex h-11 w-11 items-center justify-center rounded-xl border border-gray-200 bg-white text-gray-700 transition hover:bg-gray-50"
      >
        {open ? <X aria-hidden="true" size={20} /> : <Menu aria-hidden="true" size={20} />}
      </button>

      {mounted && panel && createPortal(panel, document.body)}
    </div>
  );
}
