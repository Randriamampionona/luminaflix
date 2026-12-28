"use client";

import { ArrowDown, ExternalLink, Loader2, Megaphone, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { useTranslations } from "next-intl";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import AdsterraNativeBanner, { adsterraNativeLoaded, clickAdsterraNative } from "@/components/ads/adsterra-native-banner";
import type { AdEntry } from "@/lib/shorts/types";
import { loadVastAd, ping, type VastAd, type VastEvent } from "@/lib/shorts/vast";
import { cn } from "@/lib/utils";

/** "[shorts-ads]" logs in the browser console (test mode: /shorts?ads=test). */
export const adsLog = (...args: unknown[]) => console.info("[shorts-ads]", ...args);

/** How long a native banner may take to show something before the card gives up. */
const NATIVE_TIMEOUT_MS = 7000;

interface AdCardProps {
  entry: AdEntry;
  /** The card on screen. */
  active: boolean;
  /** On screen or next: the ad is loaded ahead of time. */
  near: boolean;
  soundOn: boolean;
  /** "Ignore": straight to the next short. */
  onIgnore: () => void;
  /** No ad could be loaded for this card. */
  onFailed: (uid: string) => void;
}

/**
 * An ad between shorts — Adsterra Native Banner or a HilltopAds VAST 3.0
 * video — styled like the feed. No like / share / Watch now: "Learn more"
 * (= a click on the ad) and "Ignore" (next short). The feed never moves
 * away from an ad by itself: only "Ignore" or a swipe.
 */
/** Lets the ad slot say what "Learn more" does for its ad. */
type LearnMore = (action: () => void) => void;

function AdCard({ entry, active, near, soundOn, onIgnore, onFailed }: AdCardProps) {
  const t = useTranslations("shorts.ads");
  /** Set by the ad slot: what "Learn more" does for this ad. */
  const learnMore = useRef<() => void>(() => {});
  const setLearnMore = useCallback<LearnMore>((action) => {
    learnMore.current = action;
  }, []);

  return (
    <article
      className="relative h-full w-full snap-start snap-always overflow-hidden bg-black"
      aria-label={t("label")}
      data-no-smartlink
    >
      <div className="absolute inset-0 bg-[radial-gradient(120%_80%_at_50%_20%,rgba(236,72,153,0.22),transparent_60%),radial-gradient(90%_70%_at_80%_90%,rgba(6,182,212,0.18),transparent_60%)]" />

      <div className="absolute inset-0 mx-auto flex w-full max-w-[calc(100dvh*0.5625)] flex-col md:my-3 md:h-[calc(100%-1.5rem)] md:overflow-hidden md:rounded-3xl md:bg-black/30 md:ring-1 md:ring-white/10">
        <div className="absolute inset-x-0 top-[4.25rem] z-20 flex items-center gap-2 px-4">
          <span className="flex items-center gap-1 rounded-md bg-amber-400 px-2 py-0.5 text-[10px] font-black tracking-wider text-black uppercase">
            <Megaphone className="h-3 w-3" aria-hidden />
            {t("label")}
          </span>
          <span className="truncate text-[11px] font-semibold text-white/60">{t("supports")}</span>
        </div>

        {entry.empty ? (
          <div className="absolute inset-x-6 top-[36%] z-10 -translate-y-1/2 rounded-3xl border border-white/10 bg-white/5 p-6 text-center text-sm font-bold text-white/60">
            {t("empty")}
          </div>
        ) : entry.format === "vast" ? (
          <VastSlot entry={entry} active={active} near={near} soundOn={soundOn} onFailed={onFailed} learnMore={setLearnMore} />
        ) : (
          <NativeSlot entry={entry} near={near} onFailed={onFailed} learnMore={setLearnMore} />
        )}

        {/* Learn more / Ignore */}
        <div className="absolute inset-x-0 bottom-0 z-20 space-y-3 bg-linear-to-t from-black via-black/85 to-transparent px-4 pt-14 pb-[calc(env(safe-area-inset-bottom,0px)+1.1rem)]">
          <div>
            <p className="text-lg leading-tight font-black text-white">{t("title")}</p>
            <p className="mt-1 text-xs text-white/60">{t("body")}</p>
          </div>
          <div className="grid grid-cols-[1fr_auto] gap-2.5">
            <button
              type="button"
              disabled={entry.empty}
              onClick={() => learnMore.current()}
              className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-white py-3.5 disabled:cursor-default disabled:opacity-40 text-sm font-black tracking-widest text-black uppercase shadow-[0_10px_40px_-10px_rgba(255,255,255,0.6)] transition-transform active:scale-[0.98]"
            >
              <ExternalLink className="h-4 w-4" aria-hidden />
              {t("learnMore")}
            </button>
            <button
              type="button"
              onClick={onIgnore}
              className="flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-white/25 bg-white/5 px-5 py-3.5 text-sm font-black tracking-widest text-white uppercase backdrop-blur-sm transition-colors hover:bg-white/10 active:scale-[0.98]"
            >
              {t("ignore")}
              <ArrowDown className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

/* ---------- Adsterra Native Banner ---------- */

function NativeSlot({
  entry,
  near,
  onFailed,
  learnMore,
}: {
  entry: AdEntry;
  near: boolean;
  onFailed: (uid: string) => void;
  learnMore: LearnMore;
}) {
  const t = useTranslations("shorts.ads");
  const [ready, setReady] = useState(false);
  const failedRef = useRef(onFailed);
  useEffect(() => {
    failedRef.current = onFailed;
  });

  // Mounted only near the screen: Adsterra fills one container per page.
  useEffect(() => {
    if (!near) return;
    const started = Date.now();
    let loaded = false;
    let failed = false;
    const timer = setInterval(() => {
      if (adsterraNativeLoaded()) {
        clearInterval(timer);
        loaded = true;
        setReady(true);
        adsLog("native banner loaded", entry.uid);
      } else if (Date.now() - started > NATIVE_TIMEOUT_MS) {
        clearInterval(timer);
        failed = true;
        adsLog("native banner: nothing loaded → card skipped", entry.uid);
        failedRef.current(entry.uid);
      }
    }, 400);
    return () => {
      clearInterval(timer);
      // Swiped away before the banner showed anything (it is removed when the card leaves).
      // (Not on the instant re-run of effects in development.)
      if (!loaded && !failed && Date.now() - started > 1500) failedRef.current(entry.uid);
    };
  }, [near, entry.uid]);

  // "Learn more" = a click on the banner's ad.
  useEffect(() => {
    learnMore(() => {
      const clicked = clickAdsterraNative();
      adsLog("learn more → native banner", clicked ? "clicked" : "nothing to click");
    });
  }, [learnMore]);

  return (
    <div className="absolute inset-x-3 top-[7rem] bottom-48 z-10 flex items-center justify-center">
      <div className="max-h-full w-full overflow-y-auto rounded-3xl border border-white/10 bg-white/95 p-3 text-black shadow-[0_30px_80px_-20px_rgba(0,0,0,0.9)] [&_a]:text-black">
        {near && <AdsterraNativeBanner />}
        {!ready && (
          <p className="flex items-center justify-center gap-2 py-10 text-xs font-bold text-black/50">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            {t("loading")}
          </p>
        )}
      </div>
    </div>
  );
}

/* ---------- HilltopAds VAST video ---------- */

function VastSlot({
  entry,
  active,
  near,
  soundOn,
  onFailed,
  learnMore,
}: {
  entry: AdEntry;
  active: boolean;
  near: boolean;
  soundOn: boolean;
  onFailed: (uid: string) => void;
  learnMore: LearnMore;
}) {
  const t = useTranslations("shorts.ads");
  const [ad, setAd] = useState<VastAd | null>(null);
  const [muted, setMuted] = useState(!soundOn);
  const [ended, setEnded] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const fired = useRef(new Set<string>());
  const failedRef = useRef(onFailed);
  useEffect(() => {
    failedRef.current = onFailed;
  });

  const track = (event: VastEvent, once = true) => {
    if (!ad || (once && fired.current.has(event))) return;
    fired.current.add(event);
    ping(ad.tracking[event]);
    adsLog("vast event:", event);
  };

  // Load the ad ahead of time (when the card is next), once — it finishes even if
  // the visitor swipes on, so the card is ready if they come back.
  const requested = useRef(false);
  useEffect(() => {
    if (!near || requested.current) return;
    requested.current = true;
    adsLog("vast: requesting an ad", entry.uid);
    void loadVastAd().then((loaded) => {
      if (!loaded) {
        adsLog("vast: no ad → card skipped", entry.uid);
        failedRef.current(entry.uid);
        return;
      }
      adsLog("vast: ad received", loaded.title ?? "", loaded.mediaUrl);
      setAd(loaded);
    });
  }, [near, entry.uid]);

  // On screen: play (muted unless the feed's sound is on); off screen: pause.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !ad) return;
    if (active) {
      video.muted = muted;
      void video.play().catch(() => {
        // Sound refused by the browser: muted then.
        video.muted = true;
        setMuted(true);
        void video.play().catch(() => {});
      });
    } else {
      video.pause();
    }
  }, [active, ad, muted]);

  const onPlay = () => {
    if (!ad) return;
    if (!fired.current.has("impression")) {
      fired.current.add("impression");
      ping(ad.impressions);
      adsLog("vast: impression");
      track("creativeView");
      track("start");
    } else {
      track("resume", false);
    }
  };
  const onTime = () => {
    const video = videoRef.current;
    if (!video || !ad) return;
    const duration = video.duration || ad.duration || 1;
    const ratio = video.currentTime / duration;
    if (progressRef.current) progressRef.current.style.width = `${Math.min(100, ratio * 100)}%`;
    if (ratio >= 0.25) track("firstQuartile");
    if (ratio >= 0.5) track("midpoint");
    if (ratio >= 0.75) track("thirdQuartile");
  };

  // "Learn more" = the ad's click: click tracking + the advertiser's page.
  useEffect(() => {
    learnMore(() => {
      if (!ad?.clickThrough) return adsLog("learn more → no click-through in this ad");
      ping(ad.clickTracking);
      window.open(ad.clickThrough, "_blank", "noopener");
      videoRef.current?.pause();
      adsLog("learn more → click-through opened");
    });
  }, [ad, learnMore]);

  return (
    <div className="absolute inset-x-0 top-[36%] z-10 aspect-video w-full -translate-y-1/2 overflow-hidden bg-black shadow-[0_20px_60px_-10px_rgba(0,0,0,0.9)]">
      {ad ? (
        <video
          ref={videoRef}
          src={ad.mediaUrl}
          playsInline
          preload="auto"
          muted={muted}
          onPlay={onPlay}
          onPause={() => !ended && track("pause", false)}
          onTimeUpdate={onTime}
          onEnded={() => {
            track("complete");
            setEnded(true);
          }}
          onError={() => {
            ping(ad.errors, { ERRORCODE: "405" });
            failedRef.current(entry.uid);
          }}
          className="h-full w-full object-contain"
        />
      ) : (
        <div className="flex h-full items-center justify-center text-white/50">
          <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
        </div>
      )}
      {ad && (
        <>
          <button
            type="button"
            onClick={() => {
              const next = !muted;
              setMuted(next);
              track(next ? "mute" : "unmute", false);
            }}
            aria-label={muted ? t("unmute") : t("mute")}
            className="absolute right-2 bottom-3 z-10 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm"
          >
            {muted ? <VolumeX className="h-4 w-4" aria-hidden /> : <Volume2 className="h-4 w-4" aria-hidden />}
          </button>
          {ended && (
            <button
              type="button"
              onClick={() => {
                const video = videoRef.current;
                if (!video) return;
                setEnded(false);
                video.currentTime = 0;
                void video.play().catch(() => {});
              }}
              className="absolute inset-0 z-10 flex cursor-pointer items-center justify-center bg-black/50 text-white"
              aria-label={t("replay")}
            >
              <span className="flex items-center gap-2 rounded-full bg-black/60 px-4 py-2 text-xs font-black">
                <RotateCcw className="h-4 w-4" aria-hidden />
                {t("replay")}
              </span>
            </button>
          )}
          <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/15">
            <div ref={progressRef} className={cn("h-full w-0 bg-amber-400")} />
          </div>
        </>
      )}
    </div>
  );
}

export default memo(AdCard);
