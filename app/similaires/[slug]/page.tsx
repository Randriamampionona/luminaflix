import { Info, Play, Star } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import PageAd from "@/components/ads/page-ad";
import { PageShell } from "@/components/layout/page-shell";
import { Breadcrumbs, Faq, LinkCloud, PosterGrid, SeoHeader } from "@/components/seo/seo-blocks";
import { getInfoHref, getPlayHref, tmdbImage } from "@/lib/media";
import { getSimilar, getSimilarSlug, parseSimilarSlug, similarHref } from "@/lib/seo-pages";

type Params = Promise<{ slug: string }>;

async function load(slug: string) {
  const parsed = parseSimilarSlug(slug);
  if (!parsed) return null;
  const [data, canonical] = await Promise.all([getSimilar(parsed.type, parsed.id), getSimilarSlug(parsed.type, parsed.id)]);
  return data && canonical ? { ...parsed, data, canonical } : null;
}

// Checks run here too: metadata is resolved before the page streams (real 404 / 308 for search engines).
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const loaded = await load(slug);
  if (!loaded || !loaded.data.items.length) notFound();
  if (loaded.canonical !== slug) permanentRedirect(`/similaires/${loaded.canonical}`);
  const t = await getTranslations("seoPages.similar");
  const { source, items } = loaded.data;
  const kindKey = loaded.type === "movie" ? "movies" : "series";
  const title = t(`${kindKey}.metaTitle`, { title: source.title });
  const description = t(`${kindKey}.metaDescription`, {
    title: source.title,
    names: items
      .slice(0, 3)
      .map((i) => i.t)
      .join(", "),
  });
  const image = tmdbImage(source.backdrop || source.poster);
  return {
    title,
    description,
    alternates: { canonical: `/similaires/${loaded.canonical}` },
    openGraph: { title, description, type: "website", images: image ? [{ url: image }] : undefined },
    twitter: { card: "summary_large_image", title, description },
  };
}

/** "Movies like X" / "Series like X": /similaires/film-969681-spider-man-brand-new-day. */
export default async function SimilarPage({ params }: { params: Params }) {
  const { slug } = await params;
  const loaded = await load(slug);
  if (!loaded) notFound();
  if (loaded.canonical !== slug) permanentRedirect(`/similaires/${loaded.canonical}`);
  const { source, items } = loaded.data;
  if (!items.length) notFound();

  const [t, tn, tg] = await Promise.all([
    getTranslations("seoPages.similar"),
    getTranslations("seoPages"),
    getTranslations("genres"),
  ]);
  const kindKey = loaded.type === "movie" ? "movies" : "series";
  const title = t(`${kindKey}.title`, { title: source.title });
  const genres = source.genres
    .map((g) => (tg.has(`g${g}` as "g28") ? tg(`g${g}` as "g28") : null))
    .filter(Boolean)
    .slice(0, 3);
  const poster = tmdbImage(source.poster);

  return (
    <PageShell>
      <Breadcrumbs
        items={[
          { name: tn("crumbHome"), href: "/" },
          { name: tn("crumbDiscover"), href: "/decouvrir" },
          { name: title, href: `/similaires/${loaded.canonical}` },
        ]}
      />
      <SeoHeader
        eyebrow={t("eyebrow")}
        title={title}
        intro={t(`${kindKey}.intro`, {
          title: source.title,
          count: items.length,
          genres: genres.join(", ") || "—",
          first: items[0].t,
          second: items[1]?.t ?? items[0].t,
        })}
      />

      {/* The title itself */}
      <section className="flex gap-4 rounded-3xl border border-line bg-surface p-4 sm:gap-6 sm:p-5">
        <Link href={getInfoHref(source.kind, source.id)} className="relative aspect-2/3 w-24 shrink-0 overflow-hidden rounded-xl bg-elevated sm:w-28">
          {poster && <Image src={poster} alt={tn("posterAlt", { title: source.title })} fill sizes="112px" className="object-cover" />}
        </Link>
        <div className="min-w-0 space-y-2">
          <p className="text-[10px] font-black tracking-[0.25em] text-brand uppercase">{t("youLiked")}</p>
          <h2 className="text-lg leading-tight font-black text-foreground sm:text-2xl">
            {source.title} {source.year && <span className="text-sm font-bold text-fg-subtle">({source.year})</span>}
          </h2>
          <p className="flex items-center gap-1 text-xs font-bold text-amber-500">
            <Star className="h-3.5 w-3.5 fill-current" aria-hidden />
            {source.rating.toFixed(1)}
            {genres.length > 0 && <span className="ml-2 font-medium text-fg-subtle">{genres.join(" · ")}</span>}
          </p>
          {source.overview && <p className="line-clamp-3 text-xs leading-relaxed text-fg-muted sm:text-sm">{source.overview}</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            <Link
              href={getPlayHref(source.kind, source.id)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-3 py-1.5 text-[10px] font-black tracking-widest text-black uppercase"
            >
              <Play className="h-3 w-3 fill-black" aria-hidden />
              {tn("watch")}
            </Link>
            <Link
              href={getInfoHref(source.kind, source.id)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line-strong px-3 py-1.5 text-[10px] font-black tracking-widest text-fg-muted uppercase"
            >
              <Info className="h-3 w-3" aria-hidden />
              {tn("trailerInfo")}
            </Link>
          </div>
        </div>
      </section>

      <section className="space-y-5">
        <h2 className="text-xl font-black tracking-tight text-foreground sm:text-2xl">{t(`${kindKey}.listTitle`, { title: source.title })}</h2>
        <PosterGrid items={items} listName={title} />
      </section>

      <PageAd />

      <Faq
        items={[
          {
            q: t(`${kindKey}.faqQ`, { title: source.title }),
            a: t(`${kindKey}.faqA`, {
              title: source.title,
              names: items
                .slice(0, 5)
                .map((i) => i.t)
                .join(", "),
            }),
          },
          { q: t("faqWhereQ", { title: source.title }), a: t("faqWhereA", { title: source.title }) },
        ]}
      />

      <LinkCloud
        title={t("more")}
        links={items.slice(0, 12).map((i) => ({
          label: t(`${i.k === "movie" ? "movies" : "series"}.short`, { title: i.t }),
          href: similarHref(i.k === "movie" ? "movie" : "tv", i.id, i.t),
        }))}
      />
    </PageShell>
  );
}
