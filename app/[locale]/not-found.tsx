"use client";

import { usePathname } from "next/navigation";

import { TrackedLink } from "@/components/tracked-link";
import { resolveAnalyticsContext } from "@/lib/analytics-context";
import { copy, localePath } from "@/lib/site";

export default function LocaleNotFound() {
  const pathname = usePathname();
  const resolved = resolveAnalyticsContext(pathname).locale ?? "en";

  return (
    <main className="px-6 pb-24 pt-36 md:px-20">
      <div className="mx-auto max-w-2xl">
        <p className="text-sm font-bold uppercase tracking-[0.3em] text-[var(--primary-strong)]">404</p>
        <h1 className="mt-3 text-4xl font-extrabold tracking-tight text-gray-950">
          {copy(resolved, "Page not found", "Página não encontrada")}
        </h1>
        <p className="mt-4 text-lg text-gray-600">
          {copy(
            resolved,
            "The requested content does not exist or is no longer available. Try one of these instead:",
            "O conteúdo pedido não existe ou não está mais disponível. Tente um destes:",
          )}
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <TrackedLink
            href={localePath(resolved)}
            eventName="navigation_click"
            eventParams={{ location: "not_found", target: "home", locale: resolved }}
            className="brand-button-primary rounded-full px-6 py-3 text-sm font-bold"
          >
            {copy(resolved, "Home", "Início")}
          </TrackedLink>
          <TrackedLink
            href={localePath(resolved, "/articles")}
            eventName="navigation_click"
            eventParams={{ location: "not_found", target: "articles", locale: resolved }}
            className="brand-button-secondary rounded-full px-6 py-3 text-sm font-bold"
          >
            Insights
          </TrackedLink>
          <TrackedLink
            href={localePath(resolved, "/resume")}
            eventName="navigation_click"
            eventParams={{ location: "not_found", target: "resume", locale: resolved }}
            className="brand-button-secondary rounded-full px-6 py-3 text-sm font-bold"
          >
            {copy(resolved, "Resume", "Currículo")}
          </TrackedLink>
        </div>
      </div>
    </main>
  );
}
