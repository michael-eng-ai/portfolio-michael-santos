import Image from "next/image";
import { ArrowRight } from "lucide-react";

import { TrackedExternalLink } from "@/components/tracked-external-link";
import { TrackedLink } from "@/components/tracked-link";
import { formatDisplayDate } from "@/lib/date";
import { NewsReference } from "@/lib/content";
import { clampText, editorialLimits, sourceInitials } from "@/lib/editorial";
import { isUntranslated } from "@/lib/news-original";
import { Locale, copy, localePath } from "@/lib/site";
import { getTagLabel } from "@/lib/tags";

type NewsCardProps = {
  item: NewsReference;
  locale: Locale;
  location?: string;
};

function isRasterNewsImage(imageUrl?: string | null): boolean {
  return Boolean(imageUrl && /\.(jpe?g|png|webp)(\?|$)/i.test(imageUrl));
}

export function NewsCard({
  item,
  locale,
  location = "news_index",
}: NewsCardProps) {
  const content = item.locales[locale];
  const summary = clampText(content.summary, editorialLimits.newsSummaryMax);
  const showImage = isRasterNewsImage(item.imageUrl);

  return (
    <article
      className={`group overflow-hidden bg-white transition-all duration-500 monolith-shadow hover:bg-gray-50 ${showImage ? "" : "p-8 md:p-10"}`}
    >
      {showImage && item.imageUrl ? (
        <div className="relative aspect-[3/2] w-full">
          <Image
            src={item.imageUrl}
            alt={content.title}
            fill
            sizes="(max-width: 768px) 100vw, 50vw"
            className="object-cover"
          />
        </div>
      ) : null}
      <div className={showImage ? "p-8 md:p-10" : undefined}>
        <time className="text-[10px] font-black uppercase tracking-[0.3em] text-gray-500">
          {sourceInitials(item.sourceName)} — {formatDisplayDate(item.publishedAt, locale)}
          {isUntranslated(item, locale) ? " — Em inglês" : ""}
        </time>
        <h3 className="mb-4 mt-4 text-xl font-bold uppercase leading-tight tracking-tight text-gray-900 transition-colors group-hover:text-[var(--primary)] md:text-2xl">
          {clampText(content.title, editorialLimits.cardTitleMax)}
        </h3>
        <div className="mb-4 flex flex-wrap gap-2">
          {item.tags.slice(0, 3).map((tag) => (
            <span key={tag} className="rounded bg-[var(--accent-mint)]/10 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-[var(--accent-mint)]">
              {getTagLabel(tag)}
            </span>
          ))}
        </div>
        <p className="mb-8 font-light leading-relaxed text-gray-500">
          {summary}
        </p>
        <div className="flex items-center gap-6">
          <TrackedLink
            href={localePath(locale, `/news/${item.slug}`)}
            eventName="content_card_click"
            eventParams={{ content_type: "news", slug: item.slug, location, locale }}
            className="flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-gray-900 transition hover:text-[var(--primary)]"
          >
            {copy(locale, "Read Analysis", "Ler Análise")}
            <ArrowRight size={14} aria-hidden="true" className="text-[var(--primary)] transition-transform group-hover:translate-x-1" />
          </TrackedLink>
          <TrackedExternalLink
            href={item.sourceUrl}
            target="_blank"
            rel="noreferrer"
            eventName="external_link_click"
            eventParams={{ channel: "source", location: `${location}_source`, slug: item.slug }}
            className="text-xs font-bold uppercase tracking-[0.2em] text-gray-500 transition hover:text-gray-700"
          >
            {copy(locale, "Source", "Fonte")}
          </TrackedExternalLink>
        </div>
      </div>
    </article>
  );
}
