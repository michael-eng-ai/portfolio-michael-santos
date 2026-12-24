import { notFound } from "next/navigation";
import { Mail } from "lucide-react";

import { TrackedExternalLink } from "@/components/tracked-external-link";
import { TrackedLink } from "@/components/tracked-link";
import { companyConfig, companyLocation } from "@/lib/company";
import { buildPageMetadata } from "@/lib/seo";
import { Locale, copy, isLocale, localePath, siteConfig } from "@/lib/site";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;

  if (!isLocale(rawLocale)) {
    return {};
  }

  const locale = rawLocale as Locale;

  return buildPageMetadata({
    locale,
    title: copy(
      locale,
      "Contact | Datasanti Insights",
      "Contato | Datasanti Insights",
    ),
    description: copy(
      locale,
      "Talk to Datasanti Insights about AI agents, knowledge search and data platforms.",
      "Fale com a Datasanti Insights sobre agentes de IA, busca no conhecimento da empresa e plataformas de dados.",
    ),
    path: "/contact",
    keywords: ["contact", "consulting", "AI consulting"],
  });
}

export default async function ContactPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;

  if (!isLocale(rawLocale)) {
    notFound();
  }

  const locale = rawLocale as Locale;

  return (
    <main className="px-6 pb-20 pt-32 md:px-20 md:pb-28">
      <div className="mx-auto max-w-5xl">
        <h1 className="text-4xl font-extrabold tracking-tight text-gray-900 md:text-6xl">
          {copy(locale, "Talk to Datasanti", "Fale com a Datasanti")}
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-8 text-gray-600">
          {copy(
            locale,
            "Tell us what you want to solve with AI or data, and which data you have today. That is enough to start.",
            "Conte o que você quer resolver com IA ou dados e quais dados tem hoje. Isso já basta para começar.",
          )}
        </p>

        <div className="mt-12 grid gap-6 lg:grid-cols-2">
          <TrackedExternalLink
            href={`mailto:${companyConfig.email}`}
            className="group flex flex-col rounded-3xl border border-gray-200 bg-white p-8 transition hover:border-gray-300 hover:bg-gray-50 md:p-10"
            eventName="contact_click"
            eventParams={{ channel: "email", location: "contact_page" }}
          >
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-[var(--primary)]">
              <Mail aria-hidden="true" size={24} />
            </span>
            <span className="mt-6 text-sm text-gray-500">E-mail</span>
            <span className="link-safe-break mt-1 text-xl font-bold tracking-tight text-gray-950 transition-colors group-hover:text-[var(--primary)] sm:text-2xl">
              {companyConfig.email}
            </span>
          </TrackedExternalLink>

          <div className="rounded-3xl border border-gray-200 bg-gray-50 p-8 md:p-10">
            <p className="text-sm text-gray-500">{companyConfig.name}</p>
            <p className="mt-1 text-base font-semibold leading-7 text-gray-950">{companyConfig.legalName}</p>
            <p className="mt-4 text-base leading-7 text-gray-600">
              CNPJ {companyConfig.taxId}
              <br />
              {companyLocation(locale)}
            </p>
          </div>
        </div>

        <p className="mt-10 text-base leading-7 text-gray-600">
          {copy(
            locale,
            `Looking for ${siteConfig.name}'s résumé or personal projects?`,
            `Procura o currículo ou os projetos pessoais de ${siteConfig.name}?`,
          )}{" "}
          <TrackedLink
            href={localePath(locale, "/michael")}
            eventName="navigation_click"
            eventParams={{ location: "contact_page", target: "profile", locale }}
            className="font-bold text-[var(--primary)] hover:text-[var(--primary-strong)]"
          >
            {copy(locale, "See the profile", "Veja o perfil")}
          </TrackedLink>
        </p>
      </div>
    </main>
  );
}
