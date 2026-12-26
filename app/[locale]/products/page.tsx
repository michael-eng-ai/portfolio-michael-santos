import Image from "next/image";
import { notFound } from "next/navigation";
import { Check, ExternalLink } from "lucide-react";

import { StructuredData } from "@/components/structured-data";
import { TrackedExternalLink } from "@/components/tracked-external-link";
import { products } from "@/lib/products";
import { buildBreadcrumbJsonLd, buildItemListJsonLd, buildPageMetadata, localizedUrl } from "@/lib/seo";
import { Locale, copy, isLocale, siteConfig } from "@/lib/site";

const path = "/products";

function getIntro(locale: Locale) {
  return {
    title: copy(locale, "Products", "Produtos"),
    description: copy(
      locale,
      "E-books, spreadsheets and skills for AI agents, made by Datasanti Insights.",
      "E-books, planilhas e skills para agentes de IA, feitos pela Datasanti Insights.",
    ),
  };
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    return {};
  }

  const { title, description } = getIntro(locale);

  return {
    ...buildPageMetadata({ locale, title: `${title} | Datasanti Insights`, description, path }),
    // The default author link is Michael's LinkedIn. Products stay on the site only.
    authors: [{ name: siteConfig.name, url: localizedUrl(locale, "/michael") }],
  };
}

export default async function ProductsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  const { title, description } = getIntro(locale);

  return (
    <main className="px-6 pb-20 pt-32 md:px-20 md:pb-28">
      <StructuredData
        data={[
          buildItemListJsonLd({
            locale,
            name: title,
            description,
            path,
            items: products.map((product) => ({
              name: product.name,
              path: `${path}#${product.slug}`,
              description: product.locales[locale].summary,
              image: product.image,
            })),
          }),
          buildBreadcrumbJsonLd(locale, [{ name: "Home", path: "/" }, { name: title }]),
        ]}
      />
      <div className="mx-auto max-w-5xl">
        <h1 className="text-4xl font-extrabold tracking-tight text-gray-900 md:text-6xl">{title}</h1>
        <p className="mt-6 max-w-2xl text-lg leading-8 text-gray-600">
          {description} {copy(locale, "The products are in English.", "Os produtos são em inglês.")}
        </p>

        <div className="mt-12 space-y-8">
          {products.map((product) => {
            const content = product.locales[locale];

            return (
              <article
                key={product.slug}
                id={product.slug}
                className="grid scroll-mt-28 overflow-hidden rounded-3xl border border-gray-200 bg-white md:grid-cols-[2fr_3fr]"
              >
                <div
                  className="relative aspect-[8/7] md:aspect-auto md:min-h-[420px]"
                  style={{ backgroundColor: product.imageBackground }}
                >
                  <Image
                    src={product.image}
                    alt=""
                    fill
                    sizes="(min-width: 768px) 410px, 100vw"
                    className="object-contain"
                  />
                </div>
                <div className="flex flex-col p-8 md:p-10">
                  <p className="text-sm text-gray-500">{content.kind}</p>
                  <h2 className="mt-1 text-2xl font-bold tracking-tight text-gray-950 md:text-3xl">{product.name}</h2>
                  <p className="mt-4 text-base leading-7 text-gray-600">{content.summary}</p>
                  <ul className="mt-5 space-y-2">
                    {content.includes.map((item) => (
                      <li key={item} className="flex gap-3 text-base leading-7 text-gray-800">
                        <Check aria-hidden="true" size={18} className="mt-1.5 shrink-0 text-[var(--primary)]" />
                        {item}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-5 text-sm leading-6 text-gray-600">{content.needs}</p>
                  <div className="mt-6 flex flex-wrap items-center gap-4">
                    {product.url ? (
                      <TrackedExternalLink
                        href={product.url}
                        target="_blank"
                        rel="noopener"
                        eventName="external_link_click"
                        eventParams={{ channel: "product", location: "products_page", cta_id: product.slug, locale }}
                        className="brand-button-primary inline-flex items-center gap-2 rounded-full px-6 py-3 text-base font-bold"
                      >
                        {copy(locale, "See the product", "Ver o produto")}
                        <ExternalLink aria-hidden="true" size={16} />
                      </TrackedExternalLink>
                    ) : (
                      <p className="rounded-full bg-amber-50 px-4 py-2 text-sm font-bold text-amber-800">
                        {copy(locale, "Coming soon", "Em breve")}
                      </p>
                    )}
                    {product.priceUsd ? (
                      <p className="text-base font-semibold text-gray-950">
                        {copy(locale, `US$${product.priceUsd}`, `US$\u00a0${product.priceUsd}`)}
                      </p>
                    ) : null}
                  </div>
                  <p className="mt-6 text-xs leading-5 text-gray-500">{content.notice}</p>
                </div>
              </article>
            );
          })}
        </div>

        <p className="mt-10 text-sm leading-6 text-gray-600">
          {copy(
            locale,
            `Written by ${siteConfig.name} with the help of AI tools.`,
            `Escritos por ${siteConfig.name} com a ajuda de ferramentas de IA.`,
          )}
        </p>
      </div>
    </main>
  );
}
