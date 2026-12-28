import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import PageAd from "@/components/ads/page-ad";
import { PageShell } from "@/components/layout/page-shell";
import { Breadcrumbs, Faq, LinkCloud, RankedList, SeoHeader } from "@/components/seo/seo-blocks";
import { MOVIE_TO_TV_GENRE } from "@/lib/discovery";
import { bestSlug, getBestList, parseBestSlug, SEO_GENRES, type BestList } from "@/lib/seo-pages";
import { tmdbImage } from "@/lib/media";

type Params = Promise<{ slug: string }>;

/** Label of a list in the visitor's language: "films d'horreur", "K-dramas"… */
async function labels(list: BestList) {
  const t = await getTranslations("seoPages.best");
  const key = list.genre ? `${list.kind === "films" ? "films" : "series"}.${list.genre.slug}` : `kinds.${list.kind}`;
  const plural = t(`${key}.plural` as "kinds.films.plural");
  const singular = t(`${key}.singular` as "kinds.films.singular");
  const period = list.year ? t("period.year", { year: list.year }) : t("period.all");
  return { t, plural, singular, period };
}

// Checks run here too: metadata is resolved before the page streams, so search
// engines get a real 404 / 308 instead of a soft one.
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const list = parseBestSlug(slug);
  if (!list) notFound();
  if (list.slug !== slug) permanentRedirect(`/meilleurs/${list.slug}`);
  const [{ t, plural, period }, { items }] = await Promise.all([labels(list), getBestList(list)]);
  if (!items.length) notFound();
  const title = t("metaTitle", { count: items.length, label: plural, period });
  const description = t("metaDescription", {
    count: items.length,
    label: plural,
    period,
    names: items
      .slice(0, 3)
      .map((i) => i.t)
      .join(", "),
  });
  const image = tmdbImage(items[0]?.bp || items[0]?.pp);
  return {
    title,
    description,
    alternates: { canonical: `/meilleurs/${list.slug}` },
    openGraph: { title, description, type: "website", images: image ? [{ url: image }] : undefined },
    twitter: { card: "summary_large_image", title, description },
  };
}

/**
 * Best-of lists: /meilleurs/films, /meilleurs/films-horreur, /meilleurs/films-horreur-2026,
 * /meilleurs/series-comedie, /meilleurs/anime-2025, /meilleurs/k-dramas… (lib/seo-pages.ts).
 */
export default async function BestOfPage({ params }: { params: Params }) {
  const { slug } = await params;
  const list = parseBestSlug(slug);
  if (!list) notFound();
  if (list.slug !== slug) permanentRedirect(`/meilleurs/${list.slug}`);

  const [{ t, plural, singular, period }, { items, minVotes }, tn] = await Promise.all([
    labels(list),
    getBestList(list),
    getTranslations("seoPages"),
  ]);
  if (!items.length) notFound();
  const [first, second, third] = items;
  const title = t("title", { label: plural, period });

  // Related lists: same kind other years, other genres, the other kind.
  const now = new Date().getFullYear();
  const yearLinks = Array.from({ length: 6 }, (_, i) => now - i)
    .filter((y) => y !== list.year)
    .map((y) => ({
      label: t("linkYear", { year: y }),
      href: `/meilleurs/${bestSlug(list.kind, list.genre?.slug ?? null, y)}`,
    }));
  if (list.year) yearLinks.unshift({ label: t("period.all"), href: `/meilleurs/${bestSlug(list.kind, list.genre?.slug ?? null, null)}` });
  const genreLinks =
    list.kind === "films" || list.kind === "series"
      ? SEO_GENRES.filter((g) => g.slug !== list.genre?.slug && (list.kind === "films" || MOVIE_TO_TV_GENRE[g.id])).map((g) => ({
          label: t(`${list.kind === "films" ? "films" : "series"}.${g.slug}.plural` as "films.action.plural"),
          href: `/meilleurs/${bestSlug(list.kind, g.slug, null)}`,
        }))
      : [];
  const otherKinds = (["films", "series", "anime", "k-dramas"] as const)
    .filter((k) => k !== list.kind)
    .map((k) => ({ label: t(`kinds.${k}.plural`), href: `/meilleurs/${bestSlug(k, null, list.year)}` }));

  return (
    <PageShell>
      <Breadcrumbs
        items={[
          { name: tn("crumbHome"), href: "/" },
          { name: tn("crumbDiscover"), href: "/decouvrir" },
          { name: title, href: `/meilleurs/${list.slug}` },
        ]}
      />
      <SeoHeader
        eyebrow={t("eyebrow")}
        title={title}
        intro={t("intro", {
          count: items.length,
          label: plural,
          period,
          first: first.t,
          firstRating: first.r.toFixed(1),
          second: second?.t ?? first.t,
          third: third?.t ?? second?.t ?? first.t,
        })}
      />

      <RankedList items={items} listName={title} />

      <PageAd />

      <Faq
        items={[
          {
            q: t("faq.bestQ", { singular, period }),
            a: t("faq.bestA", { title: first.t, year: first.y || "—", rating: first.r.toFixed(1), votes: first.vc }),
          },
          { q: t("faq.whereQ", { label: plural }), a: t("faq.whereA") },
          { q: t("faq.howQ"), a: t("faq.howA", { min: minVotes }) },
        ]}
      />

      <div className="space-y-6">
        <LinkCloud title={t("moreYears")} links={yearLinks} />
        <LinkCloud title={t("moreGenres")} links={genreLinks} />
        <LinkCloud title={t("moreKinds")} links={otherKinds} />
      </div>
    </PageShell>
  );
}
