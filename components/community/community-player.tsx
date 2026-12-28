"use client";

import { Eye, ShieldAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useDockedPlayer } from "@/hooks/use-docked-player";
import { formatViews } from "@/lib/community/format";
import { getDockIframe } from "@/lib/mini-player";
import { cn } from "@/lib/utils";

const AGE_KEY = "lf_community_adult_ok";
const noop = () => () => {};
const readConfirmed = () => {
  try {
    return sessionStorage.getItem(AGE_KEY) === "1";
  } catch {
    return false;
  }
};

/** Watching time a view needs (the server checks it too). */
const VIEW_AFTER_MS = 30_000;

type ViewsAnswer = { ok?: boolean; ticket?: string; views?: number | null } | null;
const postViews = (body: Record<string, string>): Promise<ViewsAnswer> =>
  fetch("/api/community/views", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive: true,
  })
    .then((response) => (response.ok ? (response.json() as Promise<ViewsAnswer>) : null))
    .catch(() => null);

/**
 * Counts a view once the visitor clicked Play and watched 30 s. The player is a
 * cross-origin iframe, so "Play clicked" = the first click inside it (the page
 * loses focus to the iframe). The 30 s only run while the tab is visible; the
 * server refuses a count that comes earlier (app/api/community/views).
 */
function useViewCounter({
  videoId,
  enabled,
  onCounted,
}: {
  videoId: string;
  enabled: boolean;
  onCounted: (views: number) => void;
}) {
  const counted = useRef(onCounted);
  useEffect(() => {
    counted.current = onCounted;
  });
  useEffect(() => {
    if (!enabled) return;
    let phase: "idle" | "starting" | "watching" | "done" = "idle";
    let ticket = "";
    let watched = 0;
    let last = 0;

    const begin = () => {
      if (phase !== "idle") return;
      phase = "starting";
      void postViews({ id: videoId, step: "start" }).then((answer) => {
        if (phase !== "starting") return;
        if (!answer?.ticket) {
          phase = "done";
          return;
        }
        // The 30 s start when the server's ticket is in hand (so the server always sees ≥ 30 s).
        ticket = answer.ticket;
        phase = "watching";
        last = performance.now();
      });
    };
    // The iframe lives in the mini-player dock (lib/mini-player.ts).
    const playClicked = () => {
      const iframe = getDockIframe();
      return iframe !== null && document.activeElement === iframe;
    };
    const onBlur = () => window.setTimeout(() => playClicked() && begin(), 0);
    const tick = () => {
      if (phase === "idle" && playClicked()) begin();
      if (phase !== "watching") return;
      const now = performance.now();
      if (document.visibilityState === "visible") watched += now - last;
      last = now;
      if (watched < VIEW_AFTER_MS) return;
      phase = "done";
      void postViews({ id: videoId, step: "count", ticket }).then((answer) => {
        if (typeof answer?.views === "number") counted.current(answer.views);
      });
    };
    const onVisibility = () => {
      if (phase !== "watching") return;
      const now = performance.now();
      // Tab hidden: keep the time watched until now. Tab back: the hidden time doesn't count.
      if (document.visibilityState === "hidden") watched += now - last;
      last = now;
    };

    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVisibility);
    const timer = window.setInterval(tick, 1000);
    return () => {
      phase = "done";
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(timer);
    };
  }, [enabled, videoId]);
}

/**
 * The community player: DoodStream's embed in an <iframe> (no FR/EN servers).
 * 18+ videos first ask the visitor to confirm their age (remembered for the visit).
 * Shows the view count (YouTube style: 1.2K, 3M…) and counts a view after
 * Play + 30 s of watching (approved videos only).
 */
export default function CommunityPlayer({
  videoId,
  embedUrl,
  title,
  adult,
  views: initialViews,
  countViews,
}: {
  videoId: string;
  embedUrl: string;
  title: string;
  adult: boolean;
  views: number;
  /** Count views on this video (approved ones only). */
  countViews: boolean;
}) {
  const t = useTranslations("community.player");
  const locale = useLocale();
  const [clicked, setClicked] = useState(false);
  const [views, setViews] = useState(initialViews);
  const box = useRef<HTMLDivElement>(null);
  // Already confirmed earlier in this visit (read after hydration; the server renders the question).
  const remembered = useSyncExternalStore(noop, readConfirmed, () => false);
  const confirmed = !adult || clicked || remembered;
  useViewCounter({ videoId, enabled: confirmed && countViews, onCounted: setViews });
  // The video plays in the persistent dock over this box; it floats in the
  // mini-player when the visitor browses away after starting it.
  const docked = useDockedPlayer({
    active: confirmed,
    anchorRef: box,
    src: embedUrl,
    title,
    engaged: false,
    meta: { kind: "community", mediaId: videoId },
  });

  return (
    <div
      ref={box}
      className={cn(
        "relative overflow-hidden rounded-3xl border border-line-strong bg-black shadow-[0_30px_80px_-30px_rgba(6,182,212,0.45)]",
        docked && "z-2 bg-transparent pointer-events-none [&>*]:pointer-events-auto",
      )}
    >
      <span
        className="pointer-events-none absolute top-3 left-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-bold text-white shadow-lg ring-1 ring-white/15 backdrop-blur-sm sm:top-4 sm:left-4 sm:text-xs"
        aria-label={t("views", { count: views, formatted: formatViews(views, locale) })}
      >
        <Eye className="h-3.5 w-3.5 text-cyan-300" aria-hidden />
        <span suppressHydrationWarning>{t("views", { count: views, formatted: formatViews(views, locale) })}</span>
      </span>
      {confirmed ? (
        // Drawn by the dock right under this box.
        <div aria-label={title} className="block aspect-video w-full pointer-events-none!" />
      ) : (
        <div
          data-no-smartlink
          className="flex aspect-video w-full flex-col items-center justify-center gap-4 p-6 text-center"
        >
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-red-600/20 text-red-400">
            <ShieldAlert className="h-7 w-7" aria-hidden />
          </span>
          <p className="text-lg font-black text-white">{t("ageTitle")}</p>
          <p className="max-w-md text-sm text-white/70">{t("ageBody")}</p>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => {
                try {
                  sessionStorage.setItem(AGE_KEY, "1");
                } catch {
                  // ignore
                }
                setClicked(true);
              }}
              className="rounded-2xl bg-red-600 px-5 py-3 text-xs font-black tracking-widest text-white uppercase hover:bg-red-500"
            >
              {t("ageConfirm")}
            </button>
            <button
              type="button"
              onClick={() => history.back()}
              className="rounded-2xl border border-white/25 px-5 py-3 text-xs font-black tracking-widest text-white uppercase hover:bg-white/10"
            >
              {t("ageBack")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
