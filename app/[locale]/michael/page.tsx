import { notFound } from "next/navigation";
import { ArrowRight, Download, Linkedin, Mail } from "lucide-react";

import { TrackedExternalLink } from "@/components/tracked-external-link";
import { TrackedLink } from "@/components/tracked-link";
import { clampText, editorialLimits } from "@/lib/editorial";
import { getProjects } from "@/lib/content";
import { buildPageMetadata } from "@/lib/seo";
import { getDefaultResumeDocument, getResumePdfPath } from "@/lib/resume";
import { Locale, copy, isLocale, localePath, siteConfig } from "@/lib/site";

export const revalidate = 600;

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
      "Michael Santos | Senior Data Engineer",
      "Michael Santos | Engenheiro de Dados Sênior",
    ),
    description: copy(
      locale,
      "Senior data engineer working with lakehouse, batch, CDC and streaming on AWS, Azure and GCP. Résumé and open-source projects.",
      "Engenheiro de dados sênior com lakehouse, batch, CDC e streaming na AWS, Azure e GCP. Currículo e projetos de código aberto.",
    ),
    path: "/michael",
    imageUrl: siteConfig.profileSocialImage,
    keywords: [
      "data engineering portfolio",
      "data pipeline architecture",
      "lakehouse design",
      "real-time analytics",
      "CDC pipeline",
      "dbt databricks",
      "AI data infrastructure",
      "business intelligence automation",
    ],
  });
}

export default async function ProfilePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;

  if (!isLocale(rawLocale)) {
    notFound();
  }

  const locale = rawLocale as Locale;
  const resumePdfPath = getResumePdfPath(getDefaultResumeDocument(locale));
  const projects = await getProjects();
  const featuredProjects = projects.filter((project) => project.featured).slice(0, 3);

  return (
    <main>
      {/* Hero */}
      <section className="relative overflow-hidden px-6 pb-20 pt-28 md:px-20 md:pb-24 md:pt-32">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_12%_22%,rgba(37,99,235,0.22),transparent_28%),radial-gradient(circle_at_82%_14%,rgba(124,58,237,0.16),transparent_22%),linear-gradient(180deg,#f7fbff_0%,#eef5ff_42%,#ffffff_100%)]" />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[var(--primary)]/30 to-transparent" />
        <div className="relative mx-auto max-w-7xl">
          <div className="mx-auto max-w-4xl text-center">
            <span className="mb-6 inline-flex rounded-full border border-[var(--primary)]/15 bg-white/70 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-[var(--primary-strong)] shadow-sm backdrop-blur sm:tracking-[0.28em]">
              {copy(locale, "Senior Data Engineer · João Pessoa, Brazil", "Engenheiro de Dados Sênior · João Pessoa, Brasil")}
            </span>
            <h1 className="text-4xl font-extrabold leading-[0.98] tracking-tighter text-gray-950 sm:text-5xl md:text-7xl">
              {copy(locale, "Michael Santos", "Michael Santos")}
              <br />
              <span className="gradient-text">
                {copy(locale, "Data pipelines that hold up in production.", "Pipelines de dados que aguentam produção.")}
              </span>
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-lg leading-8 text-gray-600 sm:text-xl">
              {copy(
                locale,
                "I design and run cloud data platforms on AWS, Azure and GCP: lakehouse, batch, CDC and streaming, with data quality and governance, in regulated, data-intensive environments.",
                "Projeto e opero plataformas de dados em nuvem na AWS, Azure e GCP: lakehouse, batch, CDC e streaming, com qualidade e governança de dados, em ambientes regulados e de dados intensivos.",
              )}
            </p>
            <ul className="mx-auto mt-6 flex max-w-2xl flex-wrap justify-center gap-2" aria-label={copy(locale, "Main stack", "Stack principal")}>
              {["Spark / PySpark", "Databricks", "dbt", "Airflow", "Terraform", "Kafka", "SQL", "AWS", "Azure", "GCP"].map((tech) => (
                <li key={tech} className="rounded-full border border-gray-300 bg-white/80 px-3 py-1 text-xs font-semibold text-gray-800">
                  {tech}
                </li>
              ))}
            </ul>
            <div className="mt-10 flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-center sm:gap-4">
              <TrackedExternalLink
                href={resumePdfPath}
                target="_blank"
                rel="noopener"
                eventName="resume_view_click"
                eventParams={{ location: "profile_hero", target: "pdf", cta_id: "profile_hero_resume", locale }}
                className="brand-button-primary inline-flex items-center justify-center gap-2 rounded-full px-8 py-4 text-base font-bold sm:text-lg"
              >
                <Download aria-hidden="true" size={18} />
                {copy(locale, "Résumé (PDF)", "Currículo (PDF)")}
              </TrackedExternalLink>
              <TrackedExternalLink
                href={siteConfig.linkedinUrl}
                target="_blank"
                rel="noopener"
                eventName="contact_click"
                eventParams={{ channel: "linkedin", location: "profile_hero", cta_id: "profile_hero_linkedin", locale }}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-gray-300 bg-white px-8 py-4 text-base font-bold text-gray-900 transition hover:border-gray-400 hover:bg-gray-50 sm:text-lg"
              >
                <Linkedin aria-hidden="true" size={18} />
                LinkedIn
              </TrackedExternalLink>
              <TrackedExternalLink
                href={`mailto:${siteConfig.email}`}
                eventName="contact_click"
                eventParams={{ channel: "email", location: "profile_hero", cta_id: "profile_hero_email", locale }}
                className="inline-flex items-center justify-center gap-2 rounded-full border border-gray-300 bg-white px-8 py-4 text-base font-bold text-gray-900 transition hover:border-gray-400 hover:bg-gray-50 sm:text-lg"
              >
                <Mail aria-hidden="true" size={18} />
                E-mail
              </TrackedExternalLink>
            </div>
            <div className="mt-6 flex flex-wrap justify-center gap-x-6 gap-y-3 text-sm text-gray-700">
              <TrackedLink
                href={localePath(locale, "/projects")}
                eventName="navigation_click"
                eventParams={{ location: "profile_hero", target: "projects", locale }}
                className="inline-flex items-center gap-2 transition hover:text-[var(--primary)]"
              >
                {copy(locale, "See case studies", "Ver casos de sucesso")}
                <ArrowRight aria-hidden="true" size={14} />
              </TrackedLink>
              <TrackedExternalLink
                href={siteConfig.githubUrl}
                target="_blank"
                rel="noopener"
                eventName="external_link_click"
                eventParams={{ channel: "github", location: "profile_hero", cta_id: "profile_hero_github", locale }}
                className="inline-flex items-center gap-2 transition hover:text-[var(--primary)]"
              >
                {copy(locale, "Code on GitHub", "Código no GitHub")}
                <ArrowRight aria-hidden="true" size={14} />
              </TrackedExternalLink>
              <TrackedLink
                href={localePath(locale, "/articles")}
                eventName="navigation_click"
                eventParams={{ location: "profile_hero", target: "articles", locale }}
                className="inline-flex items-center gap-2 transition hover:text-[var(--primary)]"
              >
                {copy(locale, "Read the insights", "Ler os insights")}
                <ArrowRight aria-hidden="true" size={14} />
              </TrackedLink>
            </div>
          </div>
        </div>
      </section>

      {/* Credibility Strip */}
      <section className="border-y border-gray-200 bg-gray-50 px-6 py-10 md:px-20 md:py-12">
        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-8 md:grid-cols-4 md:gap-12">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-gray-500">
              {copy(locale, "Cloud Platforms", "Plataformas Cloud")}
            </p>
            <p className="mt-2 text-sm font-bold leading-relaxed text-gray-900">
              AWS &middot; Azure &middot; GCP
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-gray-500">
              {copy(locale, "Data Stack", "Stack de Dados")}
            </p>
            <p className="mt-2 text-sm font-bold leading-relaxed text-gray-900">
              Databricks &middot; Snowflake &middot; dbt &middot; Airflow
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-gray-500">
              {copy(locale, "Pipelines in Production", "Pipelines em Producao")}
            </p>
            <p className="mt-2 text-sm font-bold leading-relaxed text-gray-900">
              {copy(locale, "Batch, CDC & Real-Time Streaming", "Batch, CDC & Streaming em Tempo Real")}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-gray-500">
              {copy(locale, "Everything Open Source", "Tudo Open Source")}
            </p>
            <p className="mt-2 text-sm font-bold leading-relaxed text-gray-900">
              {copy(locale, "Code, architecture & docs on GitHub", "Codigo, arquitetura & docs no GitHub")}
            </p>
          </div>
        </div>
      </section>

      {/* Strategic Matrix - Business Cases */}
      <section className="section-alt px-6 py-24 md:px-20 md:py-32">
        <div className="mx-auto max-w-7xl">
          <div className="mb-20">
            <h2 className="mb-4 text-3xl font-extrabold uppercase tracking-tight text-gray-900 sm:text-4xl md:text-5xl">
              {copy(locale, "Open-source projects", "Projetos de código aberto")}
            </h2>
            <p className="max-w-2xl text-base font-light leading-relaxed text-gray-500 md:text-lg">
              {copy(
                locale,
                "Portfolio projects with code, architecture and documentation on GitHub.",
                "Projetos de portfólio com código, arquitetura e documentação no GitHub.",
              )}
            </p>
          </div>

          <div className="space-y-28">
            {featuredProjects.map((project, idx) => {
              const content = project.locales[locale];
              const isReverse = idx % 2 !== 0;
              return (
                <div key={project.slug} className="grid items-center gap-0 md:grid-cols-2">
                  <div className={`monolith-shadow relative bg-gray-100 p-8 sm:p-12 md:p-20 ${isReverse ? "md:order-2" : "md:order-1"}`}>
                    <span className="absolute right-10 top-10 text-7xl font-black text-gray-200">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <h3 className="mb-6 text-2xl font-bold uppercase tracking-tight text-gray-500">
                      {copy(locale, "The Challenge", "O Desafio")}
                    </h3>
                    <p className="text-lg leading-relaxed text-gray-500 italic">
                      &ldquo;{clampText(content.businessProblem, 200)}&rdquo;
                    </p>
                  </div>

                  <div className={`monolith-shadow relative z-10 border-l-4 border-[var(--accent-mint)] bg-white p-8 sm:p-12 md:p-20 ${isReverse ? "md:order-1 md:-mr-12" : "md:order-2 md:-ml-12 md:-mt-12"}`}>
                    <div className="mb-6 flex items-center gap-3 text-[var(--accent-mint)]">
                      <span className="text-xs font-bold uppercase tracking-widest">
                        {copy(locale, "Solution", "Solucao")}: {project.stack.slice(0, 2).join(" + ")}
                      </span>
                    </div>
                    <h4 className="mb-6 text-3xl font-extrabold tracking-tighter text-gray-900 md:text-4xl">
                      {clampText(content.title, editorialLimits.cardTitleMax)}
                    </h4>
                    <p className="mb-8 text-lg leading-relaxed text-gray-600">
                      {clampText(content.summary, 180)}
                    </p>
                    <TrackedLink
                      href={localePath(locale, `/projects/${project.slug}`)}
                      eventName="content_card_click"
                      eventParams={{ content_type: "project", slug: project.slug, location: "profile_featured_cases", locale }}
                      className="inline-flex items-center gap-3 text-xs font-bold uppercase tracking-[0.3em] text-gray-900 transition hover:text-[var(--primary)]"
                    >
                      {copy(locale, "Read Case Study", "Ver Caso de Sucesso")}
                      <ArrowRight aria-hidden="true" size={14} className="text-[var(--primary)]" />
                    </TrackedLink>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-20 text-center">
            <TrackedLink
              href={localePath(locale, "/projects")}
              eventName="navigation_click"
              eventParams={{ location: "profile_cases", target: "projects", locale }}
              className="brand-button-secondary inline-flex items-center justify-center gap-2 rounded-full px-8 py-4 text-base font-bold"
            >
              {copy(locale, "See all projects", "Ver todos os projetos")}
              <ArrowRight aria-hidden="true" size={16} />
            </TrackedLink>
          </div>
        </div>
      </section>
    </main>
  );
}
