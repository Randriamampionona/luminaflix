import { ChevronRight, Info, Play, Star } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import JsonLd from "@/components/seo/json-ld";
import type { RankedTitle } from "@/lib/seo-pages";
import { getInfoHref, getPlayHref, tmdbImage } from "@/lib/media";
import { SITE_URL } from "@/lib/site-url";
import { type } from "@/lib/typography";
import { cn } from "@/lib/utils";

/**
 * Building blocks of the SEO pages (app/meilleurs, app/similaires, app/acteur,
 * app/nouveautes, app/que-regarder-ce-soir, app/decouvrir). Server components:
 * real links everywhere (crawlable), structured data next to what it describes.
 */

/** Visible breadcrumb + BreadcrumbList structured data. */
export function Breadcrumbs({ items }: { items: { name: string; href: string }[] }) {
  return (
    <>
      <nav aria-label="Breadcrumb" className="text-[11px] font-bold text-fg-subtle">
        <ol className="flex flex-wrap items-center gap-1.5">
          {items.map((item, i) => (
            <li key={item.href} className="flex items-center gap-1.5">
              {i > 0 && <ChevronRight className="h-3 w-3 text-fg-faint" aria-hidden />}
              {i === items.length - 1 ? (
                <span aria-current="page" className="text-fg-muted">
                  {item.name}
                </span>
              ) : (
                <Link href={item.href} className="transition-colors hover:text-brand">
                  {item.name}
                </Link>
              )}
            </li>
          ))}
        </ol>
      </nav>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: items.map((item, i) => ({
            "@type": "ListItem",
            position: i + 1,
            name: item.name,
            item: `${SITE_URL}${item.href}`,
          })),
        }}
      />
    </>
  );
}

/** Page title block of the SEO pages. */
export function SeoHeader({
  eyebrow,
  title,
  intro,
  children,
}: {
  eyebrow: string;
  title: string;
  intro: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="space-y-4">
      <p className={type.eyebrow}>{eyebrow}</p>
      <h1 className="text-3xl leading-[1.05] font-black tracking-tight text-foreground sm:text-5xl">
        {title}
        {!/[?!.…]$/.test(title) && <span className="text-brand">.</span>}
      </h1>
      <p className="max-w-3xl text-sm leading-relaxed text-fg-muted sm:text-base">{intro}</p>
      {children}
    </header>
  );
}

const ldItem = (item: RankedTitle) => ({
  "@type": item.k === "movie" ? "Movie" : "TVSeries",
  name: item.t,
  url: `${SITE_URL}${getInfoHref(item.k, item.id)}`,
  ...(item.pp ? { image: `https://image.tmdb.org/t/p/w500${item.pp}` } : {}),
  ...(item.d ? { datePublished: item.d } : {}),
  ...(item.vc
    ? { aggregateRating: { "@type": "AggregateRating", ratingValue: item.r, ratingCount: item.vc, bestRating: 10, worstRating: 0 } }
    : {}),
});

/** Numbered ranking (best-of lists) with ItemList structured data. */
export async function RankedList({ items, listName }: { items: RankedTitle[]; listName: string }) {
  const t = await getTranslations("seoPages");
  const tg = await getTranslations("genres");
  const genreName = (id: number) => (tg.has(`g${id}` as "g28") ? tg(`g${id}` as "g28") : null);
  return (
    <>
      <ol className="space-y-3">
        {items.map((item, i) => {
          const poster = tmdbImage(item.pp);
          const genres = item.g.map(genreName).filter(Boolean).slice(0, 3);
          return (
            <li
              key={`${item.k}-${item.id}`}
              className="group relative flex gap-3 overflow-hidden rounded-2xl border border-line bg-surface p-3 transition-colors hover:border-cyan-500/40 sm:gap-5 sm:p-4"
            >
              <span
                className={cn(
                  "absolute top-2 left-2 z-10 flex h-7 min-w-7 items-center justify-center rounded-lg px-1.5 text-xs font-black shadow-lg",
                  i < 3 ? "bg-cyan-500 text-black" : "bg-black/75 text-white",
                )}
              >
                {i + 1}
              </span>
              <Link
                href={getInfoHref(item.k, item.id)}
                className="relative aspect-2/3 w-20 shrink-0 overflow-hidden rounded-xl bg-elevated sm:w-24"
              >
                {poster && (
                  <Image
                    src={poster}
                    alt={t("posterAlt", { title: item.t })}
                    fill
                    sizes="96px"
                    className="object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                )}
              </Link>
              <div className="min-w-0 flex-1 space-y-1.5">
                <h2 className="text-base leading-tight font-black text-foreground sm:text-lg">
                  <Link href={getInfoHref(item.k, item.id)} className="hover:text-brand">
                    {item.t}
                  </Link>
                  {item.y && <span className="ml-2 text-sm font-bold text-fg-subtle">({item.y})</span>}
                </h2>
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-bold text-fg-subtle">
                  <span className="flex items-center gap-1 text-amber-500">
                    <Star className="h-3.5 w-3.5 fill-current" aria-hidden />
                    {item.r.toFixed(1)}
                    <span className="font-medium text-fg-faint">/10</span>
                  </span>
                  <span>{t("votes", { count: item.vc })}</span>
                  {genres.length > 0 && <span className="truncate">{genres.join(" · ")}</span>}
                </p>
                {item.overview && <p className="line-clamp-2 text-xs leading-relaxed text-fg-muted sm:text-sm">{item.overview}</p>}
                <div className="flex flex-wrap gap-2 pt-1">
                  <Link
                    href={getPlayHref(item.k, item.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-3 py-1.5 text-[10px] font-black tracking-widest text-black uppercase transition-transform hover:scale-105"
                  >
                    <Play className="h-3 w-3 fill-black" aria-hidden />
                    {t("watch")}
                  </Link>
                  <Link
                    href={getInfoHref(item.k, item.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-line-strong px-3 py-1.5 text-[10px] font-black tracking-widest text-fg-muted uppercase transition-colors hover:text-foreground"
                  >
                    <Info className="h-3 w-3" aria-hidden />
                    {t("trailerInfo")}
                  </Link>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: listName,
          numberOfItems: items.length,
          itemListElement: items.map((item, i) => ({ "@type": "ListItem", position: i + 1, item: ldItem(item) })),
        }}
      />
    </>
  );
}

/** Poster grid (similar titles, an actor's filmography, new releases). */
export async function PosterGrid({ items, listName }: { items: RankedTitle[]; listName?: string }) {
  const t = await getTranslations("seoPages");
  return (
    <>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {items.map((item) => {
          const poster = tmdbImage(item.pp);
          return (
            <li key={`${item.k}-${item.id}`} className="group">
              <div className="relative aspect-2/3 overflow-hidden rounded-xl border border-line bg-elevated shadow-lg">
                <Link href={getInfoHref(item.k, item.id)} className="absolute inset-0">
                  {poster && (
                    <Image
                      src={poster}
                      alt={t("posterAlt", { title: item.t })}
                      fill
                      sizes="(min-width: 1024px) 200px, (min-width: 640px) 30vw, 50vw"
                      className="object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  )}
                </Link>
                <span className="pointer-events-none absolute top-2 left-2 flex items-center gap-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-black text-amber-300">
                  <Star className="h-3 w-3 fill-current" aria-hidden />
                  {item.r.toFixed(1)}
                </span>
                <Link
                  href={getPlayHref(item.k, item.id)}
                  aria-label={t("watchTitle", { title: item.t })}
                  className="absolute right-2 bottom-2 flex h-9 w-9 items-center justify-center rounded-full bg-cyan-500 text-black shadow-[0_0_25px_rgba(6,182,212,0.6)] transition-transform hover:scale-110 sm:opacity-0 sm:group-hover:opacity-100"
                >
                  <Play className="h-4 w-4 translate-x-px fill-black" aria-hidden />
                </Link>
              </div>
              <h3 className="mt-2 truncate text-xs font-bold text-foreground">
                <Link href={getInfoHref(item.k, item.id)} className="hover:text-brand">
                  {item.t}
                </Link>
              </h3>
              {item.y && <p className="text-[10px] font-bold text-fg-subtle">{item.y}</p>}
            </li>
          );
        })}
      </ul>
      {listName && (
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "ItemList",
            name: listName,
            numberOfItems: items.length,
            itemListElement: items.map((item, i) => ({ "@type": "ListItem", position: i + 1, item: ldItem(item) })),
          }}
        />
      )}
    </>
  );
}

/** Questions & answers (visible) + FAQPage structured data. */
export async function Faq({ items }: { items: { q: string; a: string }[] }) {
  const t = await getTranslations("seoPages");
  if (!items.length) return null;
  return (
    <section aria-labelledby="faq-title" className="space-y-4">
      <h2 id="faq-title" className={type.h2}>
        {t("faqTitle")}
      </h2>
      <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
        {items.map((item) => (
          <details key={item.q} className="group px-5 py-4 [&_summary::-webkit-details-marker]:hidden">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-bold text-foreground">
              {item.q}
              <ChevronRight className="h-4 w-4 shrink-0 text-brand transition-transform group-open:rotate-90" aria-hidden />
            </summary>
            <p className="mt-3 text-sm leading-relaxed text-fg-muted">{item.a}</p>
          </details>
        ))}
      </div>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: items.map((item) => ({
            "@type": "Question",
            name: item.q,
            acceptedAnswer: { "@type": "Answer", text: item.a },
          })),
        }}
      />
    </section>
  );
}

/** Chips of related pages (internal links). */
export function LinkCloud({ title, links }: { title: string; links: { label: string; href: string }[] }) {
  if (!links.length) return null;
  return (
    <section className="space-y-3">
      <h2 className={type.meta}>{title}</h2>
      <ul className="flex flex-wrap gap-2">
        {links.map((link) => (
          <li key={link.href}>
            <Link
              href={link.href}
              className="inline-flex rounded-full border border-line-strong bg-surface px-3.5 py-2 text-xs font-bold text-fg-muted transition-colors hover:border-cyan-500/50 hover:text-foreground"
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
