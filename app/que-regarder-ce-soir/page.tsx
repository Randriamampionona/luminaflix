import { Clapperboard } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import PageAd from "@/components/ads/page-ad";
import { PageShell } from "@/components/layout/page-shell";
import { RouletteBanner } from "@/components/roulette/roulette-button";
import { Breadcrumbs, Faq, LinkCloud, PosterGrid, SeoHeader } from "@/components/seo/seo-blocks";
import { getTonight, SEO_GENRES, type RankedTitle } from "@/lib/seo-pages";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("seoPages.tonight");
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    alternates: { canonical: "/que-regarder-ce-soir" },
    openGraph: { title: t("metaTitle"), description: t("metaDescription"), type: "website" },
  };
}

/** "What to watch tonight": today's trending titles, the Roulette and Lumina Shorts. */
export default async function TonightPage() {
  const [t, tn, tb, { movies, series }] = await Promise.all([
    getTranslations("seoPages.tonight"),
    getTranslations("seoPages"),
    getTranslations("seoPages.best"),
    getTonight(),
  ]);
  const ranked = (items: typeof movies) => items.map((c) => ({ ...c, overview: "" })) as RankedTitle[];
  return (
    <PageShell>
      <Breadcrumbs
        items={[
          { name: tn("crumbHome"), href: "/" },
          { name: tn("crumbDiscover"), href: "/decouvrir" },
          { name: t("title"), href: "/que-regarder-ce-soir" },
        ]}
      />
      <SeoHeader eyebrow={t("eyebrow")} title={t("title")} intro={t("intro", { movie: movies[0]?.t ?? "—" })} />

      <div className="-mx-4 sm:-mx-6 lg:-mx-8">
        <RouletteBanner />
      </div>

      <Link
        href="/shorts"
        className="group flex items-center gap-4 rounded-3xl border border-pink-500/30 bg-linear-to-r from-pink-500/15 via-rose-500/10 to-amber-400/15 p-4 transition-all hover:-translate-y-0.5 hover:border-pink-400/60 sm:p-5"
      >
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br from-pink-500 to-amber-400 text-white shadow-[0_0_30px_rgba(236,72,153,0.5)]">
          <Clapperboard className="h-6 w-6" aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="block text-base font-black text-foreground">{t("shortsTitle")}</span>
          <span className="block text-xs text-fg-muted">{t("shortsBody")}</span>
        </span>
      </Link>

      <section className="space-y-5">
        <h2 className="text-xl font-black tracking-tight text-foreground sm:text-2xl">{t("movies")}</h2>
        <PosterGrid items={ranked(movies)} listName={t("movies")} />
      </section>
      <PageAd />
      <section className="space-y-5">
        <h2 className="text-xl font-black tracking-tight text-foreground sm:text-2xl">{t("series")}</h2>
        <PosterGrid items={ranked(series)} listName={t("series")} />
      </section>

      <Faq
        items={[
          { q: t("faqQ"), a: t("faqA", { movie: movies[0]?.t ?? "—", series: series[0]?.t ?? "—" }) },
          { q: t("faqRouletteQ"), a: t("faqRouletteA") },
        ]}
      />

      <LinkCloud
        title={tn("byGenre")}
        links={SEO_GENRES.slice(0, 12).map((g) => ({
          label: tb(`films.${g.slug}.plural` as "films.action.plural"),
          href: `/meilleurs/films-${g.slug}`,
        }))}
      />
    </PageShell>
  );
}
