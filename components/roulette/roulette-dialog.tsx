"use client";

import { Dices, Film, Info, Loader2, Play, RotateCw, Sparkles, Star, Tv, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { GENRE_CHOICES } from "@/lib/favorite-genres";
import { tmdbImage, type MediaKind } from "@/lib/media";
import { ROULETTE_EVENT } from "@/lib/roulette";
import { cn } from "@/lib/utils";

type KindFilter = "any" | MediaKind;
interface Pick {
  kind: MediaKind;
  id: number;
  title: string;
  year: string;
  rating: number;
  genres: number[];
  poster: string | null;
  backdrop: string | null;
  overview: string;
  runtime: number | null;
  seasons: number | null;
  fr: "vf" | "vostfr" | "both" | "fr";
  trailerKey: string | null;
  playHref: string;
  infoHref: string;
}
type Phase = "idle" | "spinning" | "landing" | "done" | "empty" | "error";

const KIND_FILTERS: { key: KindFilter; icon: typeof Film }[] = [
  { key: "any", icon: Sparkles },
  { key: "movie", icon: Film },
  { key: "tv", icon: Tv },
  { key: "anime", icon: Sparkles },
  { key: "kdrama", icon: Tv },
];
const HISTORY_KEY = "lf_roulette_recent";
/** Poster height in the reel (px) and how many posters the landing scrolls through. */
const ITEM = 168;
const LANDING_ITEMS = 14;

const readRecent = (): string[] => {
  try {
    const list = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]");
    return Array.isArray(list) ? list.slice(0, 40) : [];
  } catch {
    return [];
  }
};

const vibrate = (pattern: number | number[]) => {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // not supported
  }
};

/**
 * "I don't know what to watch — pick one for me": a slot machine of posters
 * that lands on a random, well-rated title the server confirmed can be watched
 * in French right now (app/api/roulette). Filters: kind and genre. Opened from
 * anywhere with openRoulette() (lib/roulette.ts).
 */
export default function RouletteDialog() {
  const t = useTranslations("roulette");
  const tg = useTranslations("genres");
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<KindFilter>("any");
  const [genre, setGenre] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [pick, setPick] = useState<Pick | null>(null);
  const [posters, setPosters] = useState<(string | null)[]>([]);
  const [reel, setReel] = useState<(string | null)[]>([]);
  const reelRef = useRef<HTMLDivElement>(null);
  const run = useRef(0);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(ROULETTE_EVENT, onOpen);
    return () => window.removeEventListener(ROULETTE_EVENT, onOpen);
  }, []);

  // Reel posters, once per visit.
  useEffect(() => {
    if (!open || posters.length) return;
    fetch("/api/roulette")
      .then((r) => r.json() as Promise<{ posters: (string | null)[] }>)
      .then((d) => setPosters(d.posters.filter(Boolean)))
      .catch(() => {});
  }, [open, posters.length]);

  const spin = useCallback(async () => {
    const id = ++run.current;
    setPhase("spinning");
    setPick(null);
    vibrate(15);
    const started = Date.now();
    try {
      const res = await fetch("/api/roulette", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, genre, exclude: readRecent() }),
      });
      const data = (await res.json()) as { pick: Pick | null; reel: (string | null)[] };
      if (id !== run.current) return;
      // Spin at least 1.2 s: the suspense is part of the fun.
      await new Promise((r) => setTimeout(r, Math.max(0, 1200 - (Date.now() - started))));
      if (id !== run.current) return;
      if (!res.ok) return setPhase("error");
      if (!data.pick) return setPhase("empty");
      const pool = [...data.reel, ...posters].filter((p) => p && p !== data.pick!.poster);
      const strip = Array.from({ length: LANDING_ITEMS }, (_, i) => pool[i % Math.max(1, pool.length)] ?? null);
      setReel([...strip, data.pick.poster, pool[0] ?? null]);
      setPick(data.pick);
      setPhase("landing");
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify([`${data.pick.kind}:${data.pick.id}`, ...readRecent()].slice(0, 40)));
      } catch {
        // not remembered
      }
    } catch {
      if (id === run.current) setPhase("error");
    }
  }, [kind, genre, posters]);

  // Landing: the reel decelerates and stops on the pick.
  useEffect(() => {
    if (phase !== "landing") return;
    const node = reelRef.current;
    if (!node) return;
    node.style.transition = "none";
    node.style.transform = "translateY(0)";
    void node.offsetHeight;
    node.style.transition = "transform 1900ms cubic-bezier(0.12, 0.8, 0.18, 1)";
    node.style.transform = `translateY(-${LANDING_ITEMS * ITEM}px)`;
    const ticks = [300, 650, 1000, 1300, 1550].map((ms) => setTimeout(() => vibrate(8), ms));
    const done = setTimeout(() => {
      vibrate([20, 40, 30]);
      setPhase("done");
    }, 1950);
    return () => {
      ticks.forEach(clearTimeout);
      clearTimeout(done);
    };
  }, [phase]);

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      run.current++;
      setPhase("idle");
      setPick(null);
    }
  };

  const busy = phase === "spinning" || phase === "landing";
  const backdrop = tmdbImage(pick?.backdrop || pick?.poster);
  const frLabel = pick ? (pick.fr === "both" ? "VF · VOSTFR" : pick.fr === "vostfr" ? "VOSTFR" : "VF") : "";
  const spinPosters = posters.length ? posters : Array.from({ length: 8 }, () => null);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        data-no-smartlink
        className="dark max-h-[calc(100dvh-1.5rem)] max-w-[calc(100%-1.5rem)] grid-cols-1 gap-0 overflow-x-hidden overflow-y-auto border-white/10 bg-zinc-950 p-0 text-white shadow-[0_40px_120px_-30px_rgba(6,182,212,0.6)] sm:max-w-2xl sm:rounded-3xl"
      >
        {/* Ambient backdrop of the pick */}
        {phase === "done" && backdrop && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <Image src={backdrop} alt="" fill sizes="700px" className="scale-110 object-cover opacity-25 blur-2xl" />
            <div className="absolute inset-0 bg-linear-to-b from-zinc-950/40 via-zinc-950/80 to-zinc-950" />
          </div>
        )}

        <div className="relative min-w-0 p-5 sm:p-7">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label={t("close")}
            className="absolute top-3 right-3 z-10 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-white/60 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>

          <div className="flex items-center gap-3 pr-10">
            <span className="flex h-11 w-11 shrink-0 rotate-6 items-center justify-center rounded-2xl bg-linear-to-br from-fuchsia-500 to-cyan-500 shadow-[0_0_30px_rgba(217,70,239,0.5)]">
              <Dices className={cn("h-6 w-6 text-white", busy && "animate-spin")} aria-hidden />
            </span>
            <div className="min-w-0">
              <DialogTitle className="text-lg leading-tight font-black tracking-tight sm:text-xl">{t("title")}</DialogTitle>
              <DialogDescription className="mt-0.5 text-xs text-white/60">{t("subtitle")}</DialogDescription>
            </div>
          </div>

          {/* Filters */}
          <div className={cn("mt-5 space-y-3 transition-opacity", busy && "pointer-events-none opacity-50")}>
            <div className="flex flex-wrap gap-1.5">
              {KIND_FILTERS.map(({ key, icon: Icon }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setKind(key)}
                  aria-pressed={kind === key}
                  className={cn(
                    "flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-black tracking-wide uppercase transition-all",
                    kind === key
                      ? "border-cyan-400 bg-cyan-500 text-black"
                      : "border-white/15 bg-white/5 text-white/70 hover:border-white/30 hover:text-white",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden />
                  {t(`kinds.${key}`)}
                </button>
              ))}
            </div>
            <div className="no-scrollbar -mx-5 flex gap-1.5 overflow-x-auto px-5 sm:-mx-7 sm:px-7">
              <button
                type="button"
                onClick={() => setGenre(null)}
                aria-pressed={genre === null}
                className={cn(
                  "shrink-0 cursor-pointer rounded-full border px-3 py-1.5 text-[11px] font-bold whitespace-nowrap transition-all",
                  genre === null ? "border-fuchsia-400 bg-fuchsia-500/20 text-fuchsia-200" : "border-white/10 text-white/60 hover:text-white",
                )}
              >
                {t("allGenres")}
              </button>
              {GENRE_CHOICES.map(({ id, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setGenre(id)}
                  aria-pressed={genre === id}
                  className={cn(
                    "flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold whitespace-nowrap transition-all",
                    genre === id
                      ? "border-fuchsia-400 bg-fuchsia-500/20 text-fuchsia-200"
                      : "border-white/10 text-white/60 hover:text-white",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden />
                  {tg(`g${id}` as "g28")}
                </button>
              ))}
            </div>
          </div>

          {/* Slot machine */}
          {phase !== "done" && (
            <div className="relative mx-auto mt-6 h-[184px] w-[124px] overflow-hidden rounded-2xl border-2 border-fuchsia-400/60 bg-black shadow-[0_0_0_6px_rgba(217,70,239,0.12),0_0_60px_-10px_rgba(217,70,239,0.7)]">
              {phase === "idle" || phase === "empty" || phase === "error" ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 p-3 text-center">
                  <Dices className="h-10 w-10 text-fuchsia-300 motion-safe:animate-[gift-hop_2.8s_ease-in-out_infinite]" aria-hidden />
                  <span className="text-[10px] font-black tracking-widest text-white/50 uppercase">{t("ready")}</span>
                </div>
              ) : (
                <div
                  ref={reelRef}
                  className={cn(phase === "spinning" && "motion-safe:animate-[roulette-spin_0.45s_linear_infinite]")}
                >
                  {(phase === "spinning" ? [...spinPosters, ...spinPosters] : reel).map((poster, i) => (
                    <div key={i} className="relative h-[168px] w-full p-2" style={{ height: ITEM }}>
                      <div className={cn("relative h-full w-full overflow-hidden rounded-lg bg-white/5", phase === "spinning" && "blur-[2px]")}>
                        {poster && <Image src={tmdbImage(poster)!} alt="" fill sizes="124px" className="object-cover" />}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="pointer-events-none absolute inset-x-0 top-0 h-6 bg-linear-to-b from-black to-transparent" />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-linear-to-t from-black to-transparent" />
            </div>
          )}

          {phase === "spinning" && (
            <p className="mt-3 flex items-center justify-center gap-2 text-xs font-bold text-white/60" role="status">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" aria-hidden />
              {t("searching")}
            </p>
          )}
          {phase === "empty" && <p className="mt-3 text-center text-sm text-amber-300">{t("empty")}</p>}
          {phase === "error" && <p className="mt-3 text-center text-sm text-red-300">{t("error")}</p>}

          {/* Result */}
          {phase === "done" && pick && (
            <div className="mt-6 flex flex-col gap-5 animate-in fade-in zoom-in-95 duration-500 sm:flex-row">
              <div className="relative mx-auto aspect-2/3 w-36 shrink-0 overflow-hidden rounded-2xl border border-white/15 shadow-[0_20px_60px_-15px_rgba(217,70,239,0.7)] sm:mx-0 sm:w-40">
                {pick.poster && <Image src={tmdbImage(pick.poster)!} alt={pick.title} fill sizes="160px" className="object-cover" />}
                <span className="absolute bottom-2 left-2 rounded bg-black/75 px-1.5 py-0.5 text-[9px] font-black tracking-wider ring-1 ring-cyan-400/60">
                  {frLabel}
                </span>
              </div>
              <div className="min-w-0 flex-1 space-y-3 text-center sm:text-left">
                <p className="text-[10px] font-black tracking-[0.25em] text-fuchsia-300 uppercase">{t("yourPick")}</p>
                <h3 className="text-2xl leading-tight font-black tracking-tight">{pick.title}</h3>
                <p className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs font-bold text-white/70 sm:justify-start">
                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase">{t(`kinds.${pick.kind}`)}</span>
                  {pick.year && <span>{pick.year}</span>}
                  <span className="flex items-center gap-1 text-amber-300">
                    <Star className="h-3.5 w-3.5 fill-current" aria-hidden />
                    {pick.rating.toFixed(1)}
                  </span>
                  {pick.runtime ? <span>{t("minutes", { count: pick.runtime })}</span> : null}
                  {pick.seasons ? <span>{t("seasons", { count: pick.seasons })}</span> : null}
                </p>
                {pick.genres.length > 0 && (
                  <p className="text-[11px] text-white/50">{pick.genres.map((g) => tg(`g${g}` as "g28")).join(" · ")}</p>
                )}
                {pick.overview && <p className="line-clamp-4 text-sm leading-relaxed text-white/80">{pick.overview}</p>}
                <div className="flex flex-wrap justify-center gap-2 pt-1 sm:justify-start">
                  <Link
                    href={pick.playHref}
                    onClick={() => onOpenChange(false)}
                    className="flex items-center gap-2 rounded-2xl bg-cyan-500 px-5 py-3 text-xs font-black tracking-widest text-black uppercase shadow-[0_0_40px_rgba(6,182,212,0.5)] transition-transform hover:scale-105 active:scale-95"
                  >
                    <Play className="h-4 w-4 fill-black" aria-hidden />
                    {t("watch")}
                  </Link>
                  <Link
                    href={pick.infoHref}
                    onClick={() => onOpenChange(false)}
                    className="flex items-center gap-2 rounded-2xl border border-white/15 bg-white/5 px-4 py-3 text-xs font-black tracking-widest uppercase transition-colors hover:bg-white/10"
                  >
                    <Info className="h-4 w-4" aria-hidden />
                    {t("info")}
                  </Link>
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => void spin()}
            disabled={busy}
            className="group mt-6 flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-linear-to-r from-fuchsia-500 via-violet-500 to-cyan-500 px-6 py-4 text-sm font-black tracking-wide text-white uppercase shadow-[0_15px_40px_-12px_rgba(168,85,247,0.8)] transition-all hover:brightness-110 active:scale-[0.98] disabled:cursor-wait disabled:opacity-70"
          >
            {phase === "done" || phase === "empty" || phase === "error" ? (
              <RotateCw className="h-5 w-5 transition-transform duration-500 group-hover:rotate-180" aria-hidden />
            ) : (
              <Dices className={cn("h-5 w-5", busy && "animate-spin")} aria-hidden />
            )}
            {phase === "done" || phase === "empty" || phase === "error" ? t("again") : busy ? t("spinning") : t("spin")}
          </button>
          <p className="mt-2.5 text-center text-[10px] text-white/40">{t("note")}</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
