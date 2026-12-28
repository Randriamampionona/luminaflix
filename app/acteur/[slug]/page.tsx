import type { Metadata } from "next";
import Image from "next/image";
import { notFound, permanentRedirect } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import PageAd from "@/components/ads/page-ad";
import { PageShell } from "@/components/layout/page-shell";
import JsonLd from "@/components/seo/json-ld";
import { Breadcrumbs, Faq, PosterGrid, SeoHeader } from "@/components/seo/seo-blocks";
import { actorHref, getActor, parseActorSlug, slugify } from "@/lib/seo-pages";
import { SITE_URL } from "@/lib/site-url";

type Params = Promise<{ slug: string }>;

async function load(slug: string) {
  const id = parseActorSlug(slug);
  if (!id) return null;
  const actor = await getActor(id);
  return actor ? { actor, canonical: `${id}-${slugify(actor.name) || id}` } : null;
}

// Checks run here too: metadata is resolved before the page streams (real 404 / 308 for search engines).
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const loaded = await load(slug);
  if (!loaded || !loaded.actor.items.length) notFound();
  if (loaded.canonical !== slug) permanentRedirect(`/acteur/${loaded.canonical}`);
  const t = await getTranslations("seoPages.actor");
  const { actor } = loaded;
  const title = t("metaTitle", { name: actor.name });
  const description = t("metaDescription", {
    name: actor.name,
    names: actor.items
      .slice(0, 4)
      .map((i) => i.t)
      .join(", "),
  });
  const image = actor.profile ? `https://image.tmdb.org/t/p/h632${actor.profile}` : undefined;
  return {
    title,
    description,
    alternates: { canonical: `/acteur/${loaded.canonical}` },
    openGraph: { title, description, type: "profile", images: image ? [{ url: image }] : undefined },
  };
}

/** An actor's movies and series: /acteur/3-harrison-ford. */
export default async function ActorPage({ params }: { params: Params }) {
  const { slug } = await params;
  const loaded = await load(slug);
  if (!loaded) notFound();
  if (loaded.canonical !== slug) permanentRedirect(`/acteur/${loaded.canonical}`);
  const { actor } = loaded;
  if (!actor.items.length) notFound();

  const [t, tn, format] = await Promise.all([getTranslations("seoPages.actor"), getTranslations("seoPages"), getFormatter()]);
  const title = t("title", { name: actor.name });
  const bio = actor.biography.split("\n").filter(Boolean).slice(0, 3);
  const born = actor.birthday ? format.dateTime(new Date(actor.birthday), { dateStyle: "long" }) : null;
  const best = [...actor.items].sort((a, b) => b.r * Math.log10(b.vc + 1) - a.r * Math.log10(a.vc + 1))[0];

  return (
    <PageShell>
      <Breadcrumbs
        items={[
          { name: tn("crumbHome"), href: "/" },
          { name: tn("crumbDiscover"), href: "/decouvrir" },
          { name: actor.name, href: actorHref(actor.id, actor.name) },
        ]}
      />
      <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
        {actor.profile && (
          <div className="relative mx-auto aspect-2/3 w-36 shrink-0 overflow-hidden rounded-3xl border border-line-strong shadow-2xl sm:mx-0 sm:w-44">
            <Image
              src={`https://image.tmdb.org/t/p/w342${actor.profile}`}
              alt={actor.name}
              fill
              priority
              sizes="176px"
              className="object-cover"
            />
          </div>
        )}
        <SeoHeader
          eyebrow={t("eyebrow")}
          title={title}
          intro={t("intro", { name: actor.name, count: actor.items.length, best: best?.t ?? "" })}
        >
          {(born || actor.placeOfBirth) && (
            <p className="text-xs font-bold text-fg-subtle">
              {born && t("born", { date: born })}
              {born && actor.placeOfBirth && " · "}
              {actor.placeOfBirth}
            </p>
          )}
        </SeoHeader>
      </div>

      {bio.length > 0 && (
        <section className="max-w-3xl space-y-3 text-sm leading-relaxed text-fg-muted">
          <h2 className="text-lg font-black text-foreground">{t("bio")}</h2>
          {bio.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </section>
      )}

      <section className="space-y-5">
        <h2 className="text-xl font-black tracking-tight text-foreground sm:text-2xl">{t("filmography", { name: actor.name })}</h2>
        <PosterGrid items={actor.items} listName={title} />
      </section>

      <PageAd />

      <Faq
        items={[
          {
            q: t("faqQ", { name: actor.name }),
            a: t("faqA", {
              name: actor.name,
              names: actor.items
                .slice(0, 5)
                .map((i) => i.t)
                .join(", "),
            }),
          },
          ...(best ? [{ q: t("faqBestQ", { name: actor.name }), a: t("faqBestA", { name: actor.name, title: best.t, rating: best.r.toFixed(1) }) }] : []),
        ]}
      />

      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Person",
          name: actor.name,
          url: `${SITE_URL}${actorHref(actor.id, actor.name)}`,
          ...(actor.profile ? { image: `https://image.tmdb.org/t/p/w342${actor.profile}` } : {}),
          ...(actor.birthday ? { birthDate: actor.birthday } : {}),
          ...(actor.placeOfBirth ? { birthPlace: actor.placeOfBirth } : {}),
          jobTitle: actor.department === "Acting" ? "Actor" : actor.department,
        }}
      />
    </PageShell>
  );
}
