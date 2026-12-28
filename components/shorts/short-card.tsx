"use client";

import { Heart, Info, Pause, Play, Share2, Shuffle, Star, Volume2, VolumeX } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { memo, useState } from "react";
import { getInfoHref, getPlayHref, tmdbImage } from "@/lib/media";
import type { ShortItem } from "@/lib/shorts/types";
import { ytThumb } from "@/lib/shorts/youtube";
import { cn } from "@/lib/utils";

const TYPE_KEY = {
  Clip: "clip",
  Teaser: "teaser",
  Trailer: "trailer",
  Featurette: "featurette",
  "Behind the Scenes": "bts",
  Bloopers: "bloopers",
} as const;

interface ShortCardProps {
  item: ShortItem;
  active: boolean;
  liked: boolean;
  soundOn: boolean;
  paused: boolean;
  needTap: boolean;
  /** The video box: the feed's single YouTube player is laid over it when this card is active. */
  boxRef: (el: HTMLDivElement | null) => void;
  progressRef?: (el: HTMLDivElement | null) => void;
  hearts: { id: number; x: number; y: number }[];
  onTap: (event: React.MouseEvent<HTMLDivElement>) => void;
  onLike: () => void;
  onSound: () => void;
  onShare: () => void;
  onOtherVideo: () => void;
  onCta: () => void;
  onInfo: () => void;
}

/**
 * One short: blurred poster backdrop, the horizontal video in the middle
 * (the player itself is the feed's, laid over `boxRef`), the action rail
 * (like, sound, share, info, another video) and the title + "Watch now".
 */
function ShortCard({
  item,
  active,
  liked,
  soundOn,
  paused,
  needTap,
  boxRef,
  progressRef,
  hearts,
  onTap,
  onLike,
  onSound,
  onShare,
  onOtherVideo,
  onCta,
  onInfo,
}: ShortCardProps) {
  const t = useTranslations("shorts");
  const tg = useTranslations("genres");
  const [expanded, setExpanded] = useState(false);
  const poster = tmdbImage(item.poster);
  const genres = item.genres
    .map((g) => (tg.has(`g${g}` as "g28") ? tg(`g${g}` as "g28") : null))
    .filter(Boolean)
    .slice(0, 2);
  const frLabel = item.fr === "both" ? "VF · VOSTFR" : item.fr === "vostfr" ? "VOSTFR" : "VF";

  return (
    <article className="relative h-full w-full snap-start snap-always overflow-hidden bg-black" aria-label={item.title}>
      {/* Backdrop: the poster, blurred */}
      {poster && (
        <Image
          src={poster}
          alt=""
          fill
          sizes="(min-width: 768px) 50vw, 100vw"
          className="scale-125 object-cover opacity-55 blur-2xl"
          priority={active}
        />
      )}
      <div className="absolute inset-0 bg-linear-to-b from-black/60 via-black/25 to-black/85" />

      {/* The 9:16 column */}
      <div className="absolute inset-0 mx-auto w-full max-w-[calc(100dvh*0.5625)] md:my-3 md:h-[calc(100%-1.5rem)] md:overflow-hidden md:rounded-3xl md:bg-black/30 md:shadow-[0_30px_80px_-20px_rgba(0,0,0,0.9)] md:ring-1 md:ring-white/10">
        {/* Tap layer: sound / pause / double-tap like */}
        <div data-no-smartlink data-tap-layer className="absolute inset-0 z-10 cursor-pointer" onClick={onTap} aria-hidden />

        {/* Video type + name, and "another video of this title" */}
        <div className="pointer-events-none absolute inset-x-0 top-[4.25rem] z-20 flex items-center gap-2 px-4">
          <span className="shrink-0 rounded-md bg-white/15 px-2 py-0.5 text-[10px] font-black tracking-wider text-white uppercase backdrop-blur-md">
            {t(`types.${TYPE_KEY[item.video.type]}`)}
          </span>
          <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-white/70">{item.video.name}</span>
          {item.videos.length > 1 && (
            <button
              type="button"
              data-no-smartlink
              onClick={onOtherVideo}
              className="pointer-events-auto flex shrink-0 cursor-pointer items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-black text-white backdrop-blur-md transition-colors hover:bg-white/25 active:scale-95"
            >
              <Shuffle className="h-3 w-3" aria-hidden />
              {t("otherVideo")}
            </button>
          )}
        </div>

        {/* Video box */}
        <div
          ref={boxRef}
          className="absolute inset-x-0 top-[36%] z-0 aspect-video w-full -translate-y-1/2 overflow-hidden bg-black shadow-[0_20px_60px_-10px_rgba(0,0,0,0.9)]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- YouTube thumbnail (the image loader is TMDB-only) */}
          <img src={ytThumb(item.video.key)} alt="" className="h-full w-full scale-[1.34] object-cover" loading={active ? "eager" : "lazy"} />
        </div>

        {/* Center states */}
        {active && (needTap || paused) && (
          <div className="pointer-events-none absolute inset-x-0 top-[36%] z-20 flex -translate-y-1/2 justify-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black/55 text-white ring-1 ring-white/20 backdrop-blur-md animate-in zoom-in-75 duration-200">
              {needTap ? <Play className="h-7 w-7 translate-x-0.5 fill-white" aria-hidden /> : <Pause className="h-7 w-7 fill-white" aria-hidden />}
            </span>
          </div>
        )}
        {active && !soundOn && !needTap && (
          <div className="pointer-events-none absolute inset-x-0 top-[calc(36%+min(28.2vw,8.6rem))] z-20 flex justify-center">
            <span className="flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 text-[11px] font-black text-white ring-1 ring-white/20 backdrop-blur-md motion-safe:animate-pulse">
              <VolumeX className="h-3.5 w-3.5" aria-hidden />
              {t("tapForSound")}
            </span>
          </div>
        )}
        {hearts.map((h) => (
          <Heart
            key={h.id}
            className="pointer-events-none absolute z-30 h-24 w-24 fill-pink-500 text-pink-500 drop-shadow-[0_6px_20px_rgba(236,72,153,0.8)] motion-safe:animate-[shorts-heart_900ms_ease-out_forwards]"
            style={{ left: h.x, top: h.y }}
            aria-hidden
          />
        ))}

        {/* Action rail */}
        <div data-no-smartlink className="absolute right-2 bottom-32 z-20 flex flex-col items-center gap-2.5 sm:right-3">
          <RailButton label={liked ? t("liked") : t("like")} onClick={onLike} active={liked}>
            <Heart className={cn("h-6 w-6 transition-transform", liked ? "scale-110 fill-pink-500 text-pink-500" : "text-white")} aria-hidden />
          </RailButton>
          <RailButton label={soundOn ? t("soundOn") : t("soundOff")} onClick={onSound}>
            {soundOn ? <Volume2 className="h-6 w-6 text-white" aria-hidden /> : <VolumeX className="h-6 w-6 text-white" aria-hidden />}
          </RailButton>
          <RailButton label={t("share")} onClick={onShare}>
            <Share2 className="h-5 w-5 text-white" aria-hidden />
          </RailButton>
          <Link
            href={getInfoHref(item.k, item.id)}
            onClick={onInfo}
            className="flex flex-col items-center gap-1 text-[10px] font-bold text-white drop-shadow"
          >
            <span className="relative block h-10 w-10 overflow-hidden rounded-xl ring-2 ring-white/80">
              {poster ? <Image src={poster} alt="" fill sizes="44px" className="object-cover" /> : <Info className="m-2.5 h-6 w-6" />}
            </span>
            {t("info")}
          </Link>
        </div>

        {/* Title + Watch now */}
        <div className="absolute inset-x-0 bottom-0 z-20 space-y-2.5 bg-linear-to-t from-black via-black/80 to-transparent px-4 pt-16 pb-[calc(env(safe-area-inset-bottom,0px)+1.1rem)]">
          <div className="pr-16">
            <h2 className="line-clamp-2 text-xl leading-tight font-black text-white drop-shadow-md">{item.title}</h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-bold text-white/80">
              <span className="rounded bg-cyan-500 px-1.5 py-0.5 text-[9px] font-black tracking-wider text-black">{frLabel}</span>
              {item.year && <span>{item.year}</span>}
              {item.rating > 0 && (
                <span className="flex items-center gap-0.5 text-amber-300">
                  <Star className="h-3 w-3 fill-current" aria-hidden />
                  {item.rating.toFixed(1)}
                </span>
              )}
              <span className="text-white/60">{t(`kinds.${item.k}`)}</span>
              {genres.length > 0 && <span className="truncate text-white/60">{genres.join(" · ")}</span>}
            </p>
            {item.overview && (
              <button
                type="button"
                data-no-smartlink
                onClick={() => setExpanded((v) => !v)}
                className={cn(
                  "mt-1.5 cursor-pointer text-left text-xs leading-relaxed text-white/75",
                  expanded ? "max-h-40 overflow-y-auto" : "line-clamp-2",
                )}
              >
                {item.overview}
              </button>
            )}
          </div>
          <Link
            href={getPlayHref(item.k, item.id)}
            onClick={onCta}
            className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-cyan-500 py-3.5 text-sm font-black tracking-widest text-black uppercase shadow-[0_10px_40px_-8px_rgba(6,182,212,0.9)] transition-transform active:scale-[0.98]"
          >
            <Play className="h-5 w-5 fill-black" aria-hidden />
            {t("watchNow")}
          </Link>
        </div>

        {/* Progress of the segment */}
        <div className="absolute inset-x-0 bottom-0 z-30 h-[3px] bg-white/15">
          {active && <div ref={progressRef} className="h-full w-0 bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.9)]" />}
        </div>
      </div>
    </article>
  );
}

function RailButton({
  label,
  onClick,
  active,
  children,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      className="flex cursor-pointer flex-col items-center gap-1 text-[10px] font-bold text-white drop-shadow transition-transform active:scale-90"
    >
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/35 backdrop-blur-sm">{children}</span>
      {label}
    </button>
  );
}

export default memo(ShortCard);
