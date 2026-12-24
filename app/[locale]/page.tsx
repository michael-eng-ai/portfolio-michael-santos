import { notFound } from "next/navigation";
import {
  ArrowRight,
  Bot,
  Database,
  ExternalLink,
  FileCheck2,
  Gauge,
  Mail,
  SearchCheck,
  ShieldCheck,
  UserCheck,
} from "lucide-react";

import { NewsletterForm } from "@/components/newsletter-form";
import { TrackedExternalLink } from "@/components/tracked-external-link";
import { TrackedLink } from "@/components/tracked-link";
import { companyConfig, companyLocation } from "@/lib/company";
import { getArticles } from "@/lib/site-content";
import { formatDisplayDate } from "@/lib/date";
import { clampText, editorialLimits } from "@/lib/editorial";
import { buildPageMetadata } from "@/lib/seo";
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
      "Datasanti Insights | AI and Data Engineering",
      "Datasanti Insights | IA e Engenharia de Dados",
    ),
    description: copy(
      locale,
      companyConfig.description,
      "A Datasanti Insights cria agentes de IA, buscas sobre o conhecimento da empresa e as plataformas de dados por trás deles, com fonte, aprovação humana e custo medido.",
    ),
    keywords: [
      "AI consulting",
      "AI agents",
      "RAG",
      "LLM observability",
      "consultoria em IA",
      "agentes de IA",
      "consultoria em engenharia de dados",
    ],
  });
}

function getServices(locale: Locale) {
  return [
    {
      icon: Bot,
      title: copy(locale, "AI agents", "Agentes de IA"),
      description: copy(
        locale,
        "Agents that read documents, videos and data, carry out a defined task and stop for approval when the decision belongs to a person.",
        "Agentes que leem documentos, vídeos e dados, fazem uma tarefa definida e param para pedir aprovação quando a decisão é de uma pessoa.",
      ),
    },
    {
      icon: SearchCheck,
      title: copy(locale, "Search over your knowledge", "Busca no conhecimento da empresa"),
      description: copy(
        locale,
        "Your documents become a base that people and assistants can search by word or by meaning. Answers come with the source, so anyone can check them.",
        "Seus documentos viram uma base que pessoas e assistentes consultam por palavra ou por significado. A resposta vem com a fonte, para qualquer um conferir.",
      ),
    },
    {
      icon: Gauge,
      title: copy(locale, "AI quality and cost", "Qualidade e custo da IA"),
      description: copy(
        locale,
        "A record of every step, a quarantine for what breaks a rule and the cost of each model call. You can see what the AI did and what it spent.",
        "Registro de cada etapa, quarentena para o que não passa na regra e custo de cada chamada ao modelo. Você vê o que a IA fez e quanto gastou.",
      ),
    },
    {
      icon: Database,
      title: copy(locale, "Data engineering", "Engenharia de dados"),
      description: copy(
        locale,
        "The base that makes AI reliable: pipelines, lakehouse, streaming and data quality on AWS, Azure and GCP, with Databricks, Snowflake, dbt, Airflow and Kafka.",
        "A base que torna a IA confiável: pipelines, lakehouse, streaming e qualidade de dados na AWS, Azure e GCP, com Databricks, Snowflake, dbt, Airflow e Kafka.",
      ),
    },
  ];
}

type WorkStatus = "public" | "internal" | "prototype";

type WorkItem = {
  title: string;
  status: WorkStatus;
  description: string;
  stack: string[];
  href?: string;
};

/** Only what is running today, or a prototype labeled as one. */
function getWork(locale: Locale): WorkItem[] {
  return [
    {
      title: copy(locale, "Agent Factory", "Fábrica de Agentes"),
      status: "internal",
      description: copy(
        locale,
        "It takes a video or document, checks its claims against sources and turns what is useful into instructions for AI agents. Nothing is stored without a person's approval. In a second cycle, seven agents specify, build, test and publish a web page.",
        "Recebe um vídeo ou documento, confere as afirmações em fontes e transforma o que é útil em instruções para agentes de IA. Nada é guardado sem a aprovação de uma pessoa. Em outro ciclo, sete agentes especificam, constroem, testam e publicam uma página.",
      ),
      stack: ["Python", "n8n", "Gemini", "Docker"],
    },
    {
      title: copy(locale, "AI knowledge base", "Base de conhecimento com IA"),
      status: "internal",
      description: copy(
        locale,
        "It keeps ideas that were already checked, links related subjects and finds answers by word or by meaning. An AI assistant reads the base through a read-only connection.",
        "Guarda ideias já conferidas, liga assuntos parecidos e encontra respostas por palavra ou por significado. Um assistente de IA consulta a base por uma conexão que só permite leitura.",
      ),
      stack: ["PostgreSQL", "pgvector", "MCP"],
    },
    {
      title: "Global Live Data",
      status: "public",
      description: copy(
        locale,
        "An open-data portal with weather, earthquakes, sports, exchange rates and elections in English, Portuguese and Spanish, showing when each figure was updated.",
        "Portal de dados abertos com clima, terremotos, esportes, câmbio e eleições em português, inglês e espanhol, mostrando quando cada dado foi atualizado.",
      ),
      stack: ["Next.js", "TypeScript", copy(locale, "Open data", "Dados abertos")],
      href: "https://global-live-data.vercel.app",
    },
    {
      title: copy(locale, "Advisor that cites sources", "Consultor que cita fontes"),
      status: "prototype",
      description: copy(
        locale,
        "An agent that answers with the source of each statement. When it lacks support, it is designed to stop and ask a person.",
        "Um agente que responde com a fonte de cada afirmação. Quando falta base, ele foi feito para parar e perguntar a uma pessoa.",
      ),
      stack: ["LangGraph", "RAG", "Python"],
    },
  ];
}

function getPrinciples(locale: Locale) {
  return [
    {
      icon: FileCheck2,
      title: copy(locale, "Answers with sources", "Resposta com fonte"),
      description: copy(
        locale,
        "People can open the source and check it for themselves.",
        "Quem lê pode abrir a origem e conferir por conta própria.",
      ),
    },
    {
      icon: UserCheck,
      title: copy(locale, "People decide", "Pessoas decidem"),
      description: copy(
        locale,
        "Steps that matter wait for human approval.",
        "Os passos que importam esperam a aprovação humana.",
      ),
    },
    {
      icon: Gauge,
      title: copy(locale, "Cost in plain sight", "Custo à vista"),
      description: copy(
        locale,
        "Each model call is recorded with its time and cost.",
        "Cada chamada ao modelo fica registrada com tempo e custo.",
      ),
    },
    {
      icon: ShieldCheck,
      title: copy(locale, "Protected data", "Dados protegidos"),
      description: copy(
        locale,
        "Each agent reads only what its task needs.",
        "Cada agente lê só o que a tarefa dele precisa.",
      ),
    },
  ];
}

const statusClassName: Record<WorkStatus, string> = {
  public: "bg-emerald-50 text-emerald-800",
  internal: "bg-blue-50 text-blue-800",
  prototype: "bg-amber-50 text-amber-800",
};

const sectionTitleClassName =
  "text-3xl font-extrabold tracking-tight text-gray-900 sm:text-4xl md:text-5xl";

export default async function CompanyHomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: rawLocale } = await params;

  if (!isLocale(rawLocale)) {
    notFound();
  }

  const locale = rawLocale as Locale;
  const latestArticles = (await getArticles()).slice(0, 3);
  const statusLabel: Record<WorkStatus, string> = {
    public: copy(locale, "Live, open to everyone", "No ar, aberto a todos"),
    internal: copy(locale, "Live, internal use", "No ar, uso interno"),
    prototype: copy(locale, "Tested prototype", "Protótipo testado"),
  };
  const legalDetails = [
    { label: copy(locale, "Legal name", "Razão social"), value: companyConfig.legalName },
    { label: copy(locale, "Trade name", "Nome fantasia"), value: companyConfig.name },
    { label: "CNPJ", value: companyConfig.taxId },
    {
      label: copy(locale, "Activity", "Atividade"),
      value: copy(locale, "Information technology consulting", "Consultoria em tecnologia da informação"),
    },
    { label: copy(locale, "Head office", "Sede"), value: companyLocation(locale) },
  ];

  return (
    <main>
      {/* Hero */}
      <section className="relative overflow-hidden px-6 pb-20 pt-32 md:px-20 md:pb-28 md:pt-40">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_12%_22%,rgba(37,99,235,0.22),transparent_28%),radial-gradient(circle_at_82%_14%,rgba(124,58,237,0.16),transparent_22%),linear-gradient(180deg,#f7fbff_0%,#eef5ff_42%,#ffffff_100%)]" />
        <div className="relative mx-auto max-w-4xl text-center">
          <p className="mb-6 inline-flex rounded-full border border-[var(--primary)]/15 bg-white/70 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-[var(--primary-strong)] shadow-sm backdrop-blur">
            {copy(locale, "AI and data consulting", "Consultoria em IA e dados")}
          </p>
          <h1 className="text-4xl font-extrabold leading-[1.02] tracking-tighter text-gray-950 sm:text-5xl md:text-7xl">
            {copy(locale, "AI in production,", "IA em produção,")}{" "}
            <span className="gradient-text">
              {copy(locale, "on data you can trust.", "com dados em que você confia.")}
            </span>
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg leading-8 text-gray-600 sm:text-xl">
            {copy(
              locale,
              "Datasanti Insights builds AI agents, search over your company's knowledge and the data platforms behind them.",
              "A Datasanti Insights cria agentes de IA, buscas sobre o conhecimento da sua empresa e as plataformas de dados por trás deles.",
            )}
          </p>
          <div className="mt-10 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center sm:gap-4">
            <TrackedLink
              href={localePath(locale, "/contact")}
              eventName="contact_click"
              eventParams={{ channel: "contact_page", location: "home_hero", cta_id: "home_hero_contact", locale }}
              className="brand-button-primary inline-flex items-center justify-center gap-2 rounded-full px-8 py-4 text-base font-bold sm:text-lg"
            >
              <Mail aria-hidden="true" size={18} />
              {copy(locale, "Talk to Datasanti", "Falar com a Datasanti")}
            </TrackedLink>
            <TrackedLink
              href={localePath(locale, "/#work")}
              eventName="navigation_click"
              eventParams={{ location: "home_hero", target: "work", locale }}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-gray-300 bg-white px-8 py-4 text-base font-bold text-gray-900 transition hover:border-gray-400 hover:bg-gray-50 sm:text-lg"
            >
              {copy(locale, "See what we have built", "Ver o que já construímos")}
            </TrackedLink>
          </div>
        </div>
      </section>

      {/* Services */}
      <section id="services" className="scroll-mt-20 px-6 py-20 md:px-20 md:py-28">
        <div className="mx-auto max-w-7xl">
          <h2 className={sectionTitleClassName}>{copy(locale, "What we do", "O que fazemos")}</h2>
          <div className="mt-12 grid gap-6 md:grid-cols-2">
            {getServices(locale).map((service) => (
              <article key={service.title} className="section-card rounded-3xl p-8 md:p-10">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-[var(--primary)]">
                  <service.icon aria-hidden="true" size={24} />
                </span>
                <h3 className="mt-6 text-2xl font-bold tracking-tight text-gray-950">{service.title}</h3>
                <p className="mt-3 text-base leading-7 text-gray-600">{service.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Work */}
      <section id="work" className="section-alt scroll-mt-20 px-6 py-20 md:px-20 md:py-28">
        <div className="mx-auto max-w-7xl">
          <h2 className={sectionTitleClassName}>{copy(locale, "What we have built", "O que já construímos")}</h2>
          <p className="mt-4 max-w-2xl text-lg leading-8 text-gray-600">
            {copy(
              locale,
              "Our own projects, each marked with its current stage.",
              "Projetos próprios, cada um com o estágio em que está.",
            )}
          </p>
          <div className="mt-12 grid gap-6 md:grid-cols-2">
            {getWork(locale).map((item) => (
              <article key={item.title} className="flex flex-col rounded-3xl border border-gray-200 bg-white p-8 md:p-10">
                <p className={`self-start rounded-full px-3 py-1 text-xs font-bold ${statusClassName[item.status]}`}>
                  {statusLabel[item.status]}
                </p>
                <h3 className="mt-5 text-2xl font-bold tracking-tight text-gray-950">{item.title}</h3>
                <p className="mt-3 text-base leading-7 text-gray-600">{item.description}</p>
                <ul className="mt-6 flex flex-wrap gap-2" aria-label={copy(locale, "Technologies", "Tecnologias")}>
                  {item.stack.map((tech) => (
                    <li key={tech} className="rounded-full border border-gray-200 px-3 py-1 text-xs font-semibold text-gray-700">
                      {tech}
                    </li>
                  ))}
                </ul>
                {item.href ? (
                  <TrackedExternalLink
                    href={item.href}
                    target="_blank"
                    rel="noopener"
                    eventName="external_link_click"
                    eventParams={{ channel: "product", location: "home_work", cta_id: "home_work_global_live_data", locale }}
                    className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-[var(--primary)] hover:text-[var(--primary-strong)]"
                  >
                    {copy(locale, "Open the portal", "Abrir o portal")}
                    <ExternalLink aria-hidden="true" size={16} />
                  </TrackedExternalLink>
                ) : null}
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Principles */}
      <section className="px-6 py-20 md:px-20 md:py-28">
        <div className="mx-auto max-w-7xl">
          <h2 className={sectionTitleClassName}>{copy(locale, "How we work with AI", "Como trabalhamos com IA")}</h2>
          <div className="mt-12 grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
            {getPrinciples(locale).map((principle) => (
              <div key={principle.title}>
                <principle.icon aria-hidden="true" size={28} className="text-[var(--accent-mint)]" />
                <h3 className="mt-5 text-xl font-bold tracking-tight text-gray-950">{principle.title}</h3>
                <p className="mt-2 text-base leading-7 text-gray-600">{principle.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Company */}
      <section id="company" className="section-deep scroll-mt-20 px-6 py-20 md:px-20 md:py-28">
        <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-2 lg:items-start">
          <div>
            <h2 className={sectionTitleClassName}>{copy(locale, "The company", "A empresa")}</h2>
            <p className="mt-6 text-lg leading-8 text-gray-600">
              {copy(
                locale,
                "Datasanti Insights is a Brazilian technology consultancy led by Michael Santos, a senior data engineer who works with cloud data platforms and applied AI.",
                "A Datasanti Insights é uma consultoria brasileira de tecnologia conduzida por Michael Santos, engenheiro de dados sênior que trabalha com plataformas de dados em nuvem e IA aplicada.",
              )}
            </p>
            <TrackedLink
              href={localePath(locale, "/michael")}
              eventName="navigation_click"
              eventParams={{ location: "home_company", target: "profile", locale }}
              className="mt-6 inline-flex items-center gap-2 text-base font-bold text-[var(--primary)] hover:text-[var(--primary-strong)]"
            >
              {copy(locale, `Meet ${siteConfig.name}`, `Conheça ${siteConfig.name}`)}
              <ArrowRight aria-hidden="true" size={16} />
            </TrackedLink>
          </div>
          <dl className="rounded-3xl border border-gray-200 bg-white p-8 md:p-10">
            {legalDetails.map((detail) => (
              <div key={detail.label} className="border-b border-gray-100 py-4 first:pt-0 last:border-0 last:pb-0">
                <dt className="text-sm text-gray-500">{detail.label}</dt>
                <dd className="mt-1 text-base font-semibold text-gray-950">{detail.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Articles */}
      <section className="px-6 py-20 md:px-20 md:py-28">
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <h2 className={sectionTitleClassName}>{copy(locale, "Latest articles", "Artigos recentes")}</h2>
            <TrackedLink
              href={localePath(locale, "/articles")}
              eventName="navigation_click"
              eventParams={{ location: "home_articles", target: "articles", locale }}
              className="inline-flex items-center gap-2 text-base font-bold text-[var(--primary)] hover:text-[var(--primary-strong)]"
            >
              {copy(locale, "See all articles", "Ver todos os artigos")}
              <ArrowRight aria-hidden="true" size={16} />
            </TrackedLink>
          </div>
          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {latestArticles.map((article) => (
              <TrackedLink
                key={article.slug}
                href={localePath(locale, `/articles/${article.slug}`)}
                eventName="content_card_click"
                eventParams={{ content_type: "article", slug: article.slug, location: "home_articles", locale }}
                className="group flex flex-col rounded-3xl border border-gray-200 bg-white p-8 transition hover:border-gray-300 hover:bg-gray-50"
              >
                <time dateTime={article.publishedAt} className="text-sm text-gray-500">
                  {formatDisplayDate(article.publishedAt, locale)}
                </time>
                <h3 className="mt-4 text-xl font-bold leading-snug tracking-tight text-gray-950 transition-colors group-hover:text-[var(--primary)]">
                  {clampText(article.locales[locale].title, editorialLimits.cardTitleMax)}
                </h3>
                <p className="mt-3 text-base leading-7 text-gray-600">
                  {clampText(article.locales[locale].excerpt, 120)}
                </p>
              </TrackedLink>
            ))}
          </div>
        </div>
      </section>

      {/* Newsletter */}
      <section className="px-6 pb-20 md:px-20 md:pb-28">
        <div className="mx-auto max-w-7xl">
          <NewsletterForm
            locale={locale}
            source="home-main-cta"
            title={copy(
              locale,
              "One short email a week on data and AI.",
              "Um e-mail curto por semana sobre dados e IA.",
            )}
            description={copy(
              locale,
              "What changed in the market and what it means for people who build with data.",
              "O que mudou no mercado e o que isso significa para quem constrói com dados.",
            )}
          />
        </div>
      </section>
    </main>
  );
}
