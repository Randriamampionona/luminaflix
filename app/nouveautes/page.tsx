import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import PageAd from "@/components/ads/page-ad";
import { PageShell } from "@/components/layout/page-shell";
import { Breadcrumbs, LinkCloud, PosterGrid, SeoHeader } from "@/components/seo/seo-blocks";
import { getNewReleases, type RankedTitle } from "@/lib/seo-pages";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("seoPages.news");
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    alternates: { canonical: "/nouveautes" },
    openGraph: { title: t("metaTitle"), description: t("metaDescription"), type: "website" },
  };
}

const asRanked = (items: Awaited<ReturnType<typeof getNewReleases>>["movies"]) =>
  items.map((c) => ({ ...c, overview: "" })) as RankedTitle[];

/** New movies (released in the last weeks) and series with new episodes. */
export default async function NewReleasesPage() {
  const [t, tn, { movies, series }] = await Promise.all([
    getTranslations("seoPages.news"),
    getTranslations("seoPages"),
    getNewReleases(),
  ]);
  return (
    <PageShell>
      <Breadcrumbs
        items={[
          { name: tn("crumbHome"), href: "/" },
          { name: tn("crumbDiscover"), href: "/decouvrir" },
          { name: t("title"), href: "/nouveautes" },
        ]}
      />
      <SeoHeader
        eyebrow={t("eyebrow")}
        title={t("title")}
        intro={t("intro", { movie: movies[0]?.t ?? "—", series: series[0]?.t ?? "—" })}
      />
      {movies.length > 0 && (
        <section className="space-y-5">
          <h2 className="text-xl font-black tracking-tight text-foreground sm:text-2xl">{t("movies")}</h2>
          <PosterGrid items={asRanked(movies)} listName={t("movies")} />
        </section>
      )}
      <PageAd />
      {series.length > 0 && (
        <section className="space-y-5">
          <h2 className="text-xl font-black tracking-tight text-foreground sm:text-2xl">{t("series")}</h2>
          <PosterGrid items={asRanked(series)} listName={t("series")} />
        </section>
      )}
      <LinkCloud
        title={tn("related")}
        links={[
          { label: tn("links.tonight"), href: "/que-regarder-ce-soir" },
          { label: tn("links.bestYear", { year: new Date().getFullYear() }), href: `/meilleurs/films-${new Date().getFullYear()}` },
          { label: tn("links.shorts"), href: "/shorts" },
          { label: tn("links.discover"), href: "/decouvrir" },
        ]}
      />
    </PageShell>
  );
}
