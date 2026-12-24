import { notFound } from "next/navigation";
import { NewsletterForm } from "@/components/newsletter-form";
import { buildPageMetadata } from "@/lib/seo";
import { Locale, copy, isLocale } from "@/lib/site";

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
      "Newsletter On AI, Data Platforms, And Digital Strategy",
      "Newsletter Sobre IA, Plataformas de Dados e Estratégia Digital",
    ),
    description: copy(
      locale,
      "Weekly executive signals on data engineering, AI adoption, and digital growth opportunities.",
      "Sinais executivos semanais sobre engenharia de dados, adoção de IA e oportunidades de crescimento digital.",
    ),
    path: "/newsletter",
    keywords: ["newsletter", "AI newsletter", "data platform newsletter"],
  });
}

export default async function NewsletterPage({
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
    <main className="px-6 pb-20 pt-28 md:px-20">
      <div className="mx-auto max-w-7xl grid gap-8 lg:grid-cols-[1fr_0.95fr]">
        <section className="section-card rounded-2xl p-6 sm:p-8 md:p-10">
          <p className="text-xs font-medium uppercase tracking-[0.3em] text-[var(--primary)]">
            {copy(locale, "Newsletter", "Newsletter")}
          </p>
          <h1 className="mt-3 text-3xl font-semibold text-gray-900 sm:text-4xl md:text-5xl">
            {copy(
              locale,
              "Stay ahead of the curve on digital strategy, AI, and modern platforms.",
              "Fique à frente sobre estratégia digital, IA e plataformas modernas.",
            )}
          </h1>
          <p className="mt-4 text-base text-gray-600 sm:text-lg">
            {copy(
              locale,
              "Subscribers get curated executive intelligence: the market shifts worth watching, the cases worth studying, and the patterns worth adopting.",
              "Assinantes recebem inteligência executiva curada: as mudanças de mercado que importam, os casos que valem a pena estudar e os padrões que vale a pena adotar.",
            )}
          </p>
          <ul className="mt-8 space-y-3 text-gray-600">
            <li>- {copy(locale, "Curated signals on where digital investment is moving", "Sinais curados sobre para onde caminha o investimento digital")}</li>
            <li>- {copy(locale, "Executive-ready analysis on growth and efficiency levers", "Análises prontas para liderança sobre alavancas de crescimento e eficiência")}</li>
            <li>- {copy(locale, "Proven execution cases that connect strategy to results", "Casos de execução comprovados que conectam estratégia a resultados")}</li>
          </ul>
        </section>

        <NewsletterForm locale={locale} source="newsletter-page" />
      </div>
    </main>
  );
}
