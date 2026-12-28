import { CalendarDays, Clapperboard, Moon, Trophy } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import PageAd from "@/components/ads/page-ad";
import { PageShell } from "@/components/layout/page-shell";
import { Breadcrumbs, LinkCloud, SeoHeader } from "@/components/seo/seo-blocks";
import { MOVIE_TO_TV_GENRE } from "@/lib/discovery";
import { actorHref, bestSlug, getPopularActors, getSimilarSitemapTitles, SEO_GENRES, similarHref } from "@/lib/seo-pages";
import { type } from "@/lib/typography";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("seoPages.discover");
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    alternates: { canonical: "/decouvrir" },
    openGraph: { title: t("metaTitle"), description: t("metaDescription"), type: "website" },
  };
}

/** Hub of every discovery page: best-of lists, "similar to", actors, new releases, tonight, Shorts. */
export default async function DiscoverPage() {
  const [t, tn, tb, actors, titles] = await Promise.all([
    getTranslations("seoPages.discover"),
    getTranslations("seoPages"),
    getTranslations("seoPages.best"),
    getPopularActors(1),
    getSimilarSitemapTitles(),
  ]);
  const now = new Date().getFullYear();
  const years = Array.from({ length: 6 }, (_, i) => now - i);
  const highlights = [
    { href: "/que-regarder-ce-soir", icon: Moon, title: t("tonight"), body: t("tonightBody"), tone: "from-violet-500 to-fuchsia-500" },
    { href: "/nouveautes", icon: CalendarDays, title: t("news"), body: t("newsBody"), tone: "from-cyan-500 to-sky-500" },
    { href: "/shorts", icon: Clapperboard, title: t("shorts"), body: t("shortsBody"), tone: "from-pink-500 to-amber-400" },
    { href: `/meilleurs/films-${now}`, icon: Trophy, title: t("bestYear", { year: now }), body: t("bestYearBody"), tone: "from-amber-400 to-orange-500" },
  ];

  return (
    <PageShell>
      <Breadcrumbs
        items={[
          { name: tn("crumbHome"), href: "/" },
          { name: tn("crumbDiscover"), href: "/decouvrir" },
        ]}
      />
      <SeoHeader eyebrow={t("eyebrow")} title={t("title")} intro={t("intro")} />

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {highlights.map(({ href, icon: Icon, title, body, tone }) => (
          <li key={href}>
            <Link
              href={href}
              className="group flex h-full gap-3 rounded-3xl border border-line bg-surface p-4 transition-all hover:-translate-y-0.5 hover:border-cyan-500/40"
            >
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br ${tone} text-white`}>
                <Icon className="h-5 w-5" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-black text-foreground">{title}</span>
                <span className="block text-xs leading-snug text-fg-muted">{body}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <section className="space-y-6">
        <h2 className={type.h2}>{t("bestTitle")}</h2>
        <LinkCloud
          title={t("byKind")}
          links={(["films", "series", "anime", "k-dramas"] as const).map((k) => ({
            label: tb("title", { label: tb(`kinds.${k}.plural`), period: tb("period.all") }),
            href: `/meilleurs/${k}`,
          }))}
        />
        <LinkCloud
          title={t("movieGenres")}
          links={SEO_GENRES.map((g) => ({ label: tb(`films.${g.slug}.plural` as "films.action.plural"), href: `/meilleurs/${bestSlug("films", g.slug, null)}` }))}
        />
        <LinkCloud
          title={t("seriesGenres")}
          links={SEO_GENRES.filter((g) => MOVIE_TO_TV_GENRE[g.id]).map((g) => ({
            label: tb(`series.${g.slug}.plural` as "series.action.plural"),
            href: `/meilleurs/${bestSlug("series", g.slug, null)}`,
          }))}
        />
        <LinkCloud
          title={t("byYear")}
          links={years.flatMap((y) => [
            { label: tb("title", { label: tb("kinds.films.plural"), period: tb("period.year", { year: y }) }), href: `/meilleurs/films-${y}` },
            { label: tb("title", { label: tb("kinds.series.plural"), period: tb("period.year", { year: y }) }), href: `/meilleurs/series-${y}` },
          ])}
        />
      </section>

      <PageAd />

      <section className="space-y-6">
        <h2 className={type.h2}>{t("similarTitle")}</h2>
        <LinkCloud
          title={t("similarMovies")}
          links={titles.movies.slice(0, 24).map((m) => ({ label: m.t, href: similarHref("movie", m.id, m.t) }))}
        />
        <LinkCloud
          title={t("similarSeries")}
          links={titles.tv.slice(0, 18).map((m) => ({ label: m.t, href: similarHref("tv", m.id, m.t) }))}
        />
      </section>

      {actors.length > 0 && (
        <section className="space-y-5">
          <h2 className={type.h2}>{t("actorsTitle")}</h2>
          <ul className="grid grid-cols-3 gap-4 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-9">
            {actors.slice(0, 18).map((p) => (
              <li key={p.id}>
                <Link href={actorHref(p.id, p.name)} className="group block text-center">
                  <span className="relative mx-auto block aspect-square w-full max-w-24 overflow-hidden rounded-full border border-line-strong bg-elevated">
                    <Image
                      src={`https://image.tmdb.org/t/p/w185${p.profile_path}`}
                      alt={p.name}
                      fill
                      sizes="96px"
                      className="object-cover transition-transform duration-500 group-hover:scale-110"
                    />
                  </span>
                  <span className="mt-2 block truncate text-xs font-bold text-foreground group-hover:text-brand">{p.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </PageShell>
  );
}
