import { Download, UploadCloud } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import PageAd from "@/components/ads/page-ad";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import JsonLd from "@/components/seo/json-ld";
import VideoTutorial, {
  type TutorialMedia,
  type TutorialMethod,
  type TutorialStep,
  type TutorialTexts,
} from "@/components/tutorial/video-tutorial";
import { SITE_URL } from "@/lib/site-url";
import { cn } from "@/lib/utils";

type Tab = "download" | "share";

/** The two tutorials: their texts (locales namespace) and media (public/tutorials). */
const TUTORIALS: Record<Tab, { namespace: "downloadTutorial" | "shareTutorial"; media: TutorialMedia; uploadDate: string; duration: string }> = {
  download: {
    namespace: "downloadTutorial",
    media: {
      video: "/tutorials/download-tutorial.mp4",
      poster: "/tutorials/download-tutorial-poster.webp",
      imageDir: "/tutorials/download",
      imageWidth: 1280,
      imageHeight: 668,
      finalHref: "/search",
    },
    uploadDate: "2026-11-20",
    duration: "PT1M2S",
  },
  share: {
    namespace: "shareTutorial",
    media: {
      video: "/tutorials/share-tutorial.mp4",
      poster: "/tutorials/share-tutorial-poster.webp",
      imageDir: "/tutorials/share",
      imageWidth: 1280,
      imageHeight: 649,
      finalHref: "/community/upload",
    },
    uploadDate: "2026-12-02",
    duration: "PT1M",
  },
};

const TEXT_KEYS = [
  "watchVideo",
  "watchVideoSub",
  "readSteps",
  "videoTitle",
  "chapters",
  "adsTitle",
  "adsBody",
  "adsTip",
  "stepsTitle",
  "stepLabel",
  "watchStep",
  "finalTitle",
  "finalBody",
  "finalCta",
  "replay",
] as const;

const tabOf = (value: string | string[] | undefined): Tab => (value === "share" ? "share" : "download");

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const tab = tabOf((await searchParams).tab);
  const [t, tt] = await Promise.all([getTranslations("tutorial"), getTranslations(TUTORIALS[tab].namespace)]);
  const { media } = TUTORIALS[tab];
  return {
    title: tt("metaTitle"),
    description: t("metaDescription"),
    alternates: { canonical: tab === "share" ? "/tutorial?tab=share" : "/tutorial" },
    openGraph: {
      title: tt("metaTitle"),
      description: tt("metaDescription"),
      images: [{ url: media.poster, width: 1280, height: 720 }],
      videos: [{ url: media.video, width: 1920, height: 1080, type: "video/mp4" }],
    },
  };
}

/**
 * /tutorial — the video tutorials, one tab each: download a movie (default) and
 * share a video with the Community (?tab=share). /download-tutorial redirects here.
 */
export default async function TutorialPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const tab = tabOf((await searchParams).tab);
  const { namespace, media, uploadDate, duration } = TUTORIALS[tab];
  const [t, tt] = await Promise.all([getTranslations("tutorial"), getTranslations(namespace)]);
  const steps = tt.raw("steps") as TutorialStep[];
  const methods = tt.has("methods") ? (tt.raw("methods") as TutorialMethod[]) : [];
  const texts = Object.fromEntries(
    [...TEXT_KEYS, ...(methods.length ? (["methodsTitle"] as const) : [])].map((k) => [k, tt.raw(k) as string]),
  ) as unknown as TutorialTexts;
  const pageUrl = `${SITE_URL}/tutorial${tab === "share" ? "?tab=share" : ""}`;

  const tabs: { key: Tab; href: string; icon: typeof Download }[] = [
    { key: "download", href: "/tutorial", icon: Download },
    { key: "share", href: "/tutorial?tab=share", icon: UploadCloud },
  ];

  return (
    <PageShell>
      {/* Search engines: a HowTo with its video (the tutorial of this tab) */}
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "HowTo",
          name: tt("metaTitle"),
          description: tt("metaDescription"),
          image: `${SITE_URL}${media.poster}`,
          totalTime: "PT1M",
          video: {
            "@type": "VideoObject",
            name: texts.videoTitle,
            description: tt("metaDescription"),
            thumbnailUrl: `${SITE_URL}${media.poster}`,
            contentUrl: `${SITE_URL}${media.video}`,
            uploadDate,
            duration,
          },
          step: steps.map((s, i) => ({
            "@type": "HowToStep",
            position: i + 1,
            name: s.title,
            text: s.body,
            image: `${SITE_URL}${media.imageDir}/${s.image}.webp`,
            url: `${pageUrl}#steps`,
          })),
        }}
      />
      <PageHeader eyebrow={t("eyebrow")} title={t("title")} accent={t("accent")} description={t("description")} />

      {/* Tabs: one tutorial at a time, each with its own address */}
      <nav aria-label={t("tabsLabel")} className="-mt-4 mb-10 grid gap-3 sm:mb-14 sm:grid-cols-2">
        {tabs.map(({ key, href, icon: Icon }) => {
          const active = key === tab;
          return (
            <Link
              key={key}
              href={href}
              scroll={false}
              replace
              aria-current={active ? "page" : undefined}
              className={cn(
                "group flex items-center gap-4 rounded-3xl border p-4 transition-all sm:p-5",
                active
                  ? "border-cyan-500/60 bg-cyan-500/10 shadow-[0_18px_50px_-24px_rgba(6,182,212,0.8)]"
                  : "border-line bg-surface hover:-translate-y-0.5 hover:border-cyan-500/40",
              )}
            >
              <span
                className={cn(
                  "flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl transition-colors",
                  active ? "bg-cyan-500 text-black" : "bg-tint-strong text-fg-soft group-hover:text-brand",
                )}
              >
                <Icon className="h-5 w-5" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block text-base font-black tracking-tight text-foreground">{t(`tabs.${key}.title`)}</span>
                <span className="block text-xs font-semibold text-fg-muted">{t(`tabs.${key}.body`)}</span>
              </span>
            </Link>
          );
        })}
      </nav>

      <VideoTutorial key={tab} media={media} steps={steps} methods={methods} texts={texts} />
      <PageAd />
    </PageShell>
  );
}
