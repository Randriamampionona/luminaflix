"use client";

import { ArrowLeft, ChevronDown, ChevronUp, Clapperboard, Loader2, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { adUnitOn } from "@/lib/ad-control/client";
import { isAdFreeNow } from "@/lib/ad-free";
import { readFavoriteGenres } from "@/lib/favorite-genres";
import { closeMiniPlayer } from "@/lib/mini-player";
import {
  isLiked,
  markBadVideo,
  markShown,
  markUnplayable,
  nextCandidates,
  pickVideo,
  recordAction,
  recordLike,
  recordView,
  seedProfile,
  toItem,
  topGenres,
} from "@/lib/shorts/engine";
import {
  isAd,
  shortHref,
  type AdEntry,
  type FeedEntry,
  type InitialShort,
  type ResolveResult,
  type ShortCandidate,
  type ShortItem,
} from "@/lib/shorts/types";
import { loadYouTubeApi, YT_STATE, ytThumb, type YTPlayer } from "@/lib/shorts/youtube";
import type { MediaKind } from "@/lib/media";
import AdCard, { adsLog } from "./ad-card";
import ShortCard from "./short-card";
import ShortsSearch from "./shorts-search";

const SOUND_KEY = "lf_shorts_sound";
const HINT_KEY = "lf_shorts_swipe_hint";
const AHEAD = 5;
type Lang = "fr" | "en";

/**
 * Shorts between two ad cards: 3 to 5, never the same gap twice in a row so the
 * rhythm isn't predictable (2–3 in test mode).
 */
const nextAdGap = (test: boolean, previous?: number) => {
  const [min, max] = test ? [2, 3] : [3, 5];
  const options = Array.from({ length: max - min + 1 }, (_, i) => min + i).filter((n) => n !== previous);
  return options[Math.floor(Math.random() * options.length)];
};
let adUid = 0;

const readHistory = (): { kind: MediaKind; id: number }[] => {
  try {
    const list = JSON.parse(localStorage.getItem("lf_watch_history") ?? "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};
const readSound = () => {
  try {
    return sessionStorage.getItem(SOUND_KEY) === "1";
  } catch {
    return false;
  }
};

async function resolveTitles(items: { k: MediaKind; id: number }[], lang: Lang): Promise<ResolveResult[]> {
  const res = await fetch("/api/shorts/resolve", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items: items.map(({ k, id }) => ({ k, id })), lang }),
  });
  if (!res.ok) throw new Error(String(res.status));
  return ((await res.json()) as { results: ResolveResult[] }).results;
}

/**
 * Lumina Shorts: a TikTok / YouTube Shorts-style vertical feed of clips,
 * teasers, trailers and behind-the-scenes videos, only for titles that can be
 * watched in French on LuminaFlix, each with a "Watch now" button.
 *
 * - One YouTube player for the whole feed, placed inside the scrolling feed
 *   over the active card's video box (so it slides with the card and keeps
 *   playing during a swipe) and reused for every short: sound turned on once
 *   stays on.
 * - Starts on its own: muted (the only autoplay every browser allows), with
 *   retries; the sound the visitor turned on earlier comes back at their first
 *   touch / key press.
 * - Each short plays its best ~45 s (skipping studio logos), then the next one.
 * - What comes next is decided in this browser (lib/shorts/engine.ts).
 * - Titles, descriptions and videos follow the app's language (FR / EN),
 *   English when a short has nothing in French.
 * - Ad cards every 3–5 shorts (Adsterra Native Banner / HilltopAds VAST),
 *   which never scroll away by themselves. Test: /shorts?ads=test.
 */
export default function ShortsFeed({ initial }: { initial: InitialShort }) {
  const t = useTranslations("shorts");
  const router = useRouter();
  const lang: Lang = useLocale() === "fr" ? "fr" : "en";
  const langRef = useRef(lang);
  const [items, setItems] = useState<FeedEntry[]>([]);
  const [active, setActive] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "empty">("loading");
  const [soundOn, setSoundOn] = useState(false);
  const [paused, setPaused] = useState(false);
  const [needTap, setNeedTap] = useState(false);
  const [liked, setLiked] = useState<Record<string, boolean>>({});
  const [hearts, setHearts] = useState<{ id: number; x: number; y: number; uid: string }[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchPending, setSearchPending] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState<Set<string>>(() => new Set());
  const [swipeHint, setSwipeHint] = useState(false);

  const itemsRef = useRef<FeedEntry[]>([]);
  const activeRef = useRef(0);
  const poolRef = useRef<ShortCandidate[]>([]);
  const roundRef = useRef(0);
  const excludeRef = useRef(new Set<string>());
  const fillingRef = useRef(false);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const boxes = useRef(new Map<string, HTMLDivElement>());
  const progressEl = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const [playerReady, setPlayerReady] = useState(false);
  /** Sound actually on in the player. */
  const soundRef = useRef(false);
  /** Sound the visitor turned on earlier this session (restored at their first touch). */
  const wantSound = useRef(false);
  const coverRef = useRef<HTMLImageElement>(null);
  const userPaused = useRef(false);
  const view = useRef<{ uid: string; at: number; maxTime: number } | null>(null);
  /** The short loaded in the player: did it really play, did its end already move the feed? */
  const loaded = useRef<{ uid: string; played: boolean; advanced: boolean } | null>(null);
  // Ads: shorts since the last ad card, and how many to wait this time.
  const testAds = useRef(false);
  const sinceAd = useRef(0);
  const adGap = useRef(nextAdGap(false));
  const lastAdFormat = useRef<AdEntry["format"] | null>(null);
  const lastTap = useRef(0);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  /* ---------- Page setup: full screen, no mini-player, remembered sound ---------- */
  useEffect(() => {
    closeMiniPlayer(); // one sound at a time
    const html = document.documentElement;
    const previous = html.style.overflow;
    html.style.overflow = "hidden";
    // Sound from earlier in this session: right away if the page already had a tap
    // / click (coming from another page of the app), else at the first touch —
    // browsers never autoplay with sound on a fresh page.
    wantSound.current = readSound();
    const activated = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive;
    soundRef.current = wantSound.current && !!activated;
    setSoundOn(soundRef.current);
    seedProfile({ favoriteGenres: readFavoriteGenres(), history: readHistory() });
    testAds.current = new URLSearchParams(window.location.search).get("ads") === "test";
    if (testAds.current) {
      adGap.current = nextAdGap(true);
      adsLog("test mode: an ad card every 2–3 shorts (admin and ad-free included)");
    }
    let hint = false;
    try {
      hint = !localStorage.getItem(HINT_KEY);
    } catch {
      // no hint
    }
    setSwipeHint(hint);
    return () => {
      html.style.overflow = previous;
    };
  }, []);

  /* ---------- Feeding the feed ---------- */
  const loadPool = useCallback(async () => {
    const history = readHistory()
      .slice(0, 3)
      .map((h) => `${h.kind}:${h.id}`)
      .join(",");
    const params = new URLSearchParams({
      genres: topGenres().join(","),
      history,
      round: String(roundRef.current),
      lang: langRef.current,
    });
    const res = await fetch(`/api/shorts/pool?${params}`);
    const { items: pool } = (await res.json()) as { items: ShortCandidate[] };
    const known = new Set(poolRef.current.map((c) => `${c.k}:${c.id}`));
    poolRef.current = [...poolRef.current, ...pool.filter((c) => !known.has(`${c.k}:${c.id}`))];
    return pool.length;
  }, []);

  /** Which ad formats this visitor gets right now (server's ad control, ad-free time). */
  const adFormats = useCallback((): AdEntry["format"][] => {
    if (testAds.current) return ["native", "vast"];
    if (isAdFreeNow()) return [];
    const formats: AdEntry["format"][] = [];
    if (adUnitOn("adsterra") === true) formats.push("native");
    if (adUnitOn("hilltopads") === true) formats.push("vast");
    return formats;
  }, []);

  /** Puts an ad card after every 3–5 shorts (the interval changes each time). */
  const withAds = useCallback(
    (shorts: ShortItem[]): FeedEntry[] => {
      const out: FeedEntry[] = [];
      for (const short of shorts) {
        out.push(short);
        sinceAd.current++;
        if (sinceAd.current < adGap.current) continue;
        const formats = adFormats();
        if (!formats.length) continue;
        // Alternate the two networks when both are on (a random start).
        const format =
          formats.length > 1 && lastAdFormat.current
            ? (formats.find((f) => f !== lastAdFormat.current) ?? formats[0])
            : formats[Math.floor(Math.random() * formats.length)];
        out.push({ kind: "ad", uid: `ad-${adUid++}`, format });
        lastAdFormat.current = format;
        sinceAd.current = 0;
        adGap.current = nextAdGap(testAds.current, adGap.current);
      }
      return out;
    },
    [adFormats],
  );

  /** No ad for a card: the other network once, else the card goes (the feed never shows an empty ad). */
  const onAdFailed = useCallback(
    (uid: string) => {
      setItems((list) => {
        const index = list.findIndex((e) => e.uid === uid);
        const entry = list[index];
        if (!isAd(entry)) return list;
        const next = [...list];
        if (index < activeRef.current) {
          // Already behind the visitor: removing it would shift the feed under their finger.
          next[index] = { ...entry, empty: true };
          itemsRef.current = next;
          return next;
        }
        const other = adFormats().find((f) => f !== entry.format);
        if (other && !entry.retry) {
          adsLog(`${entry.format}: no ad → trying ${other}`);
          next[index] = { kind: "ad", uid: `ad-${adUid++}`, format: other, retry: true };
        } else {
          adsLog(`${entry.format}: no ad → card removed`);
          next.splice(index, 1);
        }
        itemsRef.current = next;
        return next;
      });
    },
    [adFormats],
  );

  const append = useCallback((next: FeedEntry[], at?: number) => {
    if (!next.length) return;
    setItems((current) => {
      const list = [...current];
      list.splice(at ?? list.length, 0, ...next);
      return list;
    });
    setStatus("ready");
  }, []);

  const fill = useCallback(
    async (first = false) => {
      if (fillingRef.current) return;
      fillingRef.current = true;
      try {
        for (let guard = 0; guard < 5 && itemsRef.current.length - activeRef.current < AHEAD; guard++) {
          if (!poolRef.current.length) await loadPool();
          const recent = itemsRef.current
            .filter((i): i is ShortItem => !isAd(i))
            .slice(-3)
            .map((i) => ({ k: i.k, g: i.genres }) as ShortCandidate);
          const picks = nextCandidates(poolRef.current, {
            count: first && guard === 0 ? 3 : 6,
            exclude: excludeRef.current,
            recent,
          });
          if (!picks.length) {
            // Everything here was seen: go deeper into the lists.
            roundRef.current++;
            if (roundRef.current > 5 || !(await loadPool())) break;
            continue;
          }
          picks.forEach((c) => excludeRef.current.add(`${c.k}:${c.id}`));
          const results = await resolveTitles(picks, langRef.current).catch(() => [] as ResolveResult[]);
          const fresh: ShortItem[] = [];
          for (const c of picks) {
            const r = results.find((x) => x.k === c.k && x.id === c.id);
            if (!r?.playable) {
              if (r) markUnplayable(c);
              continue;
            }
            const video = pickVideo(r.title, { lang: langRef.current });
            if (video) fresh.push(toItem(r.title, video, c.s));
          }
          const entries = withAds(fresh);
          append(entries);
          itemsRef.current = [...itemsRef.current, ...entries];
        }
      } finally {
        fillingRef.current = false;
        if (!itemsRef.current.length) setStatus("empty");
      }
    },
    [append, loadPool, withAds],
  );

  // First shorts: the shared one (link) if any, then the recommendations.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (initial) {
        excludeRef.current.add(`${initial.k}:${initial.id}`);
        const [r] = await resolveTitles([initial], langRef.current).catch(() => [] as ResolveResult[]);
        if (!cancelled && r?.playable) {
          const video = pickVideo(r.title, { prefer: initial.v, lang: langRef.current });
          if (video) {
            const item = toItem(r.title, video, "link");
            itemsRef.current = [item];
            append([item]);
          }
        }
      }
      if (!cancelled) await fill(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [initial, fill, append]);

  /* ---------- The single YouTube player ---------- */
  useEffect(() => {
    let cancelled = false;
    let player: YTPlayer | null = null;
    loadYouTubeApi()
      .then((YT) => {
        if (cancelled || !hostRef.current) return;
        player = new YT.Player(hostRef.current, {
          host: "https://www.youtube-nocookie.com",
          width: "100%",
          height: "100%",
          playerVars: {
            autoplay: 1,
            mute: 1,
            controls: 0,
            playsinline: 1,
            rel: 0,
            modestbranding: 1,
            iv_load_policy: 3,
            disablekb: 1,
            fs: 0,
            cc_load_policy: 0,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              if (cancelled) return;
              playerRef.current = player;
              setPlayerReady(true);
            },
            onStateChange: (e) => onStateRef.current(e.data),
            onError: (e) => onErrorRef.current(e.data),
          },
        });
      })
      .catch(() => toast.error(t("playerError")));
    return () => {
      cancelled = true;
      try {
        player?.destroy();
      } catch {
        // already gone
      }
      playerRef.current = null;
    };
  }, [t]);

  const activeItem = items[active];

  /** A move asked for a card that isn't loaded yet (Ignore / end of a short on the last card): done when it arrives. */
  const pendingIndex = useRef<number | null>(null);
  const goTo = useCallback((index: number) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    pendingIndex.current = index > itemsRef.current.length - 1 ? index : null;
    const target = Math.max(0, Math.min(index, itemsRef.current.length - 1));
    scroller.scrollTo({ top: target * scroller.clientHeight, behavior: "smooth" });
  }, []);

  // Player state → feed.
  const onStateRef = useRef<(state: number) => void>(() => {});
  const onErrorRef = useRef<(code: number) => void>(() => {});
  useEffect(() => {
    onStateRef.current = (state) => {
      if (state === YT_STATE.PLAYING) {
        if (loaded.current) loaded.current.played = true;
        setNeedTap(false);
        setPaused(false);
        if (coverRef.current) coverRef.current.style.opacity = "0";
        // Very short videos: start from the beginning instead of skipping their logos.
        const player = playerRef.current;
        const item = itemsRef.current[activeRef.current];
        if (player && item && !isAd(item)) {
          const duration = player.getDuration();
          if (duration > 0 && duration < item.start + 20 && player.getCurrentTime() > 1.5) player.seekTo(0, true);
        }
      } else if (state === YT_STATE.PAUSED) {
        setPaused(userPaused.current);
      } else if (state === YT_STATE.ENDED) {
        // Segment over: the next short — exactly one step, only for the short that
        // really played. YouTube can report "ended" twice, or late (after the next
        // video was already loaded): those extra events are ignored, so the feed
        // never skips a short by itself.
        const current = loaded.current;
        const item = itemsRef.current[activeRef.current];
        if (!current || !current.played || current.advanced || userPaused.current) return;
        if (!item || isAd(item) || item.uid !== current.uid) return;
        current.advanced = true;
        const index = itemsRef.current.findIndex((i) => i.uid === current.uid);
        goTo(index + 1);
      }
    };
    onErrorRef.current = () => {
      // This video can't be played here (embedding disabled…): another video of the title, else the next short.
      const index = activeRef.current;
      const item = itemsRef.current[index];
      if (!item || isAd(item)) return;
      markBadVideo(item.video.key);
      const other = pickVideo(item, { lang: langRef.current });
      if (other && other.key !== item.video.key) {
        setItems((list) => list.map((it, i) => (i === index && !isAd(it) ? toItem(it, other, it.reason) : it)));
      } else {
        goTo(index + 1);
      }
    };
  }, [goTo]);

  // Active short → load it in the player, place the player over its box.
  const placeLayer = useCallback(() => {
    const item = itemsRef.current[activeRef.current];
    const box = item && !isAd(item) ? boxes.current.get(item.uid) : undefined;
    const layer = layerRef.current;
    const scroller = scrollerRef.current;
    if (!box || !layer || !scroller) return;
    // Position inside the scrolling feed (not on the screen): the player scrolls
    // natively with its card, no JavaScript during the swipe.
    const r = box.getBoundingClientRect();
    const s = scroller.getBoundingClientRect();
    Object.assign(layer.style, {
      top: `${r.top - s.top + scroller.scrollTop}px`,
      left: `${r.left - s.left + scroller.scrollLeft}px`,
      width: `${r.width}px`,
      height: `${r.height}px`,
    });
  }, []);

  const activeUid = activeItem?.uid;
  useEffect(() => {
    const item = itemsRef.current[activeRef.current];
    const player = playerRef.current;
    if (!item || !playerReady || !player) return;
    const layer = layerRef.current;
    if (isAd(item)) {
      // An ad card: the shorts player waits, hidden; the feed stays here until Ignore / a swipe.
      loaded.current = null;
      player.pauseVideo();
      if (layer) layer.style.visibility = "hidden";
      return;
    }
    if (layer) layer.style.visibility = "visible";
    placeLayer();
    // The short's thumbnail over the player until the video really plays.
    if (coverRef.current) {
      coverRef.current.src = ytThumb(item.video.key);
      coverRef.current.style.opacity = "1";
    }
    userPaused.current = false;
    if (soundRef.current) {
      player.unMute();
      player.setVolume(100);
    } else {
      player.mute();
    }
    loaded.current = { uid: item.uid, played: false, advanced: false };
    player.loadVideoById({ videoId: item.video.key, startSeconds: item.start, endSeconds: item.end });
    player.playVideo();
    markShown(item);
    view.current = { uid: item.uid, at: Date.now(), maxTime: 0 };
    if (progressEl.current) progressEl.current.style.width = "0%";
    // Autoplay: if the video hasn't started (sound refused, slow phone…), start it
    // again muted — always allowed. Only if it still can't, ask for a tap.
    const started = () => {
      const state = player.getPlayerState();
      return state === YT_STATE.PLAYING || state === YT_STATE.BUFFERING || userPaused.current;
    };
    const retry = () => {
      if (started()) return;
      if (soundRef.current) {
        soundRef.current = false;
        setSoundOn(false);
      }
      player.mute();
      player.playVideo();
    };
    const retries = [setTimeout(retry, 1200), setTimeout(retry, 3000)];
    const blocked = setTimeout(() => {
      if (!started()) setNeedTap(true);
    }, 6500);
    // Segment progress.
    const tick = setInterval(() => {
      const time = player.getCurrentTime?.() ?? 0;
      const duration = player.getDuration?.() ?? 0;
      const from = duration > 0 && duration < item.start + 20 ? 0 : item.start;
      const to = duration > 0 ? Math.min(item.end, duration) : item.end;
      const ratio = Math.max(0, Math.min(1, (time - from) / Math.max(1, to - from)));
      if (view.current?.uid === item.uid) view.current.maxTime = Math.max(view.current.maxTime, ratio);
      if (progressEl.current) progressEl.current.style.width = `${ratio * 100}%`;
    }, 250);
    return () => {
      retries.forEach(clearTimeout);
      clearTimeout(blocked);
      clearInterval(tick);
      // Leaving this short: what the visitor did with it.
      const v = view.current;
      if (v?.uid === item.uid) recordView(item, { dwellMs: Date.now() - v.at, ratio: v.maxTime });
    };
  }, [activeUid, playerReady, placeLayer]);

  // The app's language changed (FR ↔ EN): titles, descriptions and videos follow.
  useEffect(() => {
    if (langRef.current === lang) return;
    langRef.current = lang;
    const shorts = itemsRef.current.filter((i): i is ShortItem => !isAd(i));
    if (!shorts.length) return;
    let cancelled = false;
    (async () => {
      const updated = new Map<string, ShortItem>();
      for (let i = 0; i < shorts.length; i += 8) {
        const batch = shorts.slice(i, i + 8);
        const results = await resolveTitles(batch, lang).catch(() => [] as ResolveResult[]);
        for (const item of batch) {
          const r = results.find((x) => x.k === item.k && x.id === item.id);
          if (!r?.playable) continue;
          // Keep the video when it is already in the new language, else one in it (or English).
          const video = pickVideo(r.title, { lang, prefer: item.video.lang === lang ? item.video.key : undefined }) ?? item.video;
          updated.set(item.uid, toItem(r.title, video, item.reason));
        }
      }
      if (!cancelled) setItems((list) => list.map((e) => (!isAd(e) && updated.get(e.uid)) || e));
    })();
    return () => {
      cancelled = true;
    };
  }, [lang]);

  // The card asked for has arrived: go to it.
  useEffect(() => {
    const wanted = pendingIndex.current;
    if (wanted !== null && items.length > wanted) goTo(wanted);
  }, [items, goTo]);

  // Keep the player on its box (rotation, resize) and fetch more when needed.
  useEffect(() => {
    const onResize = () => placeLayer();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [placeLayer]);
  useEffect(() => {
    if (items.length && items.length - active < AHEAD) void fill();
  }, [active, items.length, fill]);

  // Pause when the tab is hidden.
  useEffect(() => {
    const onVisibility = () => {
      const player = playerRef.current;
      if (!player) return;
      if (document.visibilityState === "hidden") player.pauseVideo();
      else if (!userPaused.current) player.playVideo();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  /* ---------- Scrolling ---------- */
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onScroll = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    if (swipeHint) {
      setSwipeHint(false);
      try {
        localStorage.setItem(HINT_KEY, "1");
      } catch {
        // shown again next time
      }
    }
    if (settleTimer.current) clearTimeout(settleTimer.current);
    const settle = () => {
      const height = Math.max(1, scroller.clientHeight);
      const index = Math.round(scroller.scrollTop / height);
      // Still between two cards (finger holding the swipe, snap animation running):
      // nothing changes yet — the current short keeps playing where it is.
      if (Math.abs(scroller.scrollTop - index * height) > 4) {
        settleTimer.current = setTimeout(settle, 120);
        return;
      }
      if (index !== activeRef.current && index < itemsRef.current.length) {
        if (pendingIndex.current !== null && index !== pendingIndex.current) pendingIndex.current = null;
        activeRef.current = index;
        setActive(index);
        setNeedTap(false);
        setPaused(false);
      } else {
        placeLayer();
      }
    };
    settleTimer.current = setTimeout(settle, 120);
  }, [placeLayer, swipeHint]);

  /* ---------- Actions ---------- */
  const turnSoundOn = useCallback(
    (on: boolean) => {
      const player = playerRef.current;
      soundRef.current = on;
      wantSound.current = on;
      setSoundOn(on);
      try {
        sessionStorage.setItem(SOUND_KEY, on ? "1" : "0");
      } catch {
        // for this page only
      }
      if (!player) return;
      if (on) {
        player.unMute();
        player.setVolume(100);
        player.playVideo();
        const item = itemsRef.current[activeRef.current];
        if (item && !isAd(item)) recordAction(item, "sound");
      } else {
        player.mute();
      }
    },
    [],
  );

  // Sound turned on earlier this session: back at the visitor's first touch / key
  // press anywhere (a real gesture — the only thing browsers accept for sound).
  useEffect(() => {
    const restore = (event: Event) => {
      if (!wantSound.current || soundRef.current) return;
      // A tap on the short itself handles the sound on its own (first tap = sound on).
      if ((event.target as Element | null)?.closest?.("[data-tap-layer]")) return;
      turnSoundOn(true);
    };
    const events = ["pointerup", "touchend", "keydown"] as const;
    events.forEach((e) => window.addEventListener(e, restore, true));
    return () => events.forEach((e) => window.removeEventListener(e, restore, true));
  }, [turnSoundOn]);

  const togglePause = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    if (player.getPlayerState() === YT_STATE.PLAYING) {
      userPaused.current = true;
      player.pauseVideo();
      setPaused(true);
    } else {
      userPaused.current = false;
      player.playVideo();
      setPaused(false);
    }
  }, []);

  const toggleLike = useCallback((item: ShortItem, force?: boolean) => {
    const key = `${item.k}:${item.id}`;
    const next = force ?? !isLiked(item);
    recordLike(item, next);
    setLiked((map) => ({ ...map, [key]: next }));
  }, []);

  const onTap = useCallback(
    (item: ShortItem, event: React.MouseEvent<HTMLDivElement>) => {
      const now = Date.now();
      const rect = event.currentTarget.getBoundingClientRect();
      const x = event.clientX - rect.left - 48;
      const y = event.clientY - rect.top - 48;
      if (now - lastTap.current < 300) {
        // Double tap: like (+ heart where the finger is).
        if (tapTimer.current) clearTimeout(tapTimer.current);
        lastTap.current = 0;
        toggleLike(item, true);
        const id = now;
        setHearts((list) => [...list, { id, x: x + 48, y: y + 48, uid: item.uid }]);
        setTimeout(() => setHearts((list) => list.filter((h) => h.id !== id)), 950);
        return;
      }
      lastTap.current = now;
      if (needTap) {
        setNeedTap(false);
        playerRef.current?.playVideo();
        if (!soundRef.current) turnSoundOn(true);
        return;
      }
      // First tap of the session turns the sound on (right away: it needs the tap itself).
      if (!soundRef.current) {
        turnSoundOn(true);
        return;
      }
      tapTimer.current = setTimeout(togglePause, 260);
    },
    [needTap, toggleLike, togglePause, turnSoundOn],
  );

  const share = useCallback(
    async (item: ShortItem) => {
      recordAction(item, "share");
      const url = `${window.location.origin}${shortHref(item.k, item.id, item.video.key)}`;
      try {
        if (navigator.share) {
          await navigator.share({ title: item.title, text: t("shareText", { title: item.title }), url });
          return;
        }
        await navigator.clipboard.writeText(url);
        toast.success(t("linkCopied"));
      } catch {
        // cancelled
      }
    },
    [t],
  );

  const otherVideo = useCallback((item: ShortItem, index: number) => {
    const others = item.videos.filter((v) => v.key !== item.video.key);
    if (!others.length) return;
    const next = others[Math.floor(Math.random() * others.length)];
    recordAction(item, "replay");
    setItems((list) => list.map((it, i) => (i === index && !isAd(it) ? toItem(it, next, it.reason) : it)));
  }, []);

  /** Search result picked: its shorts play next (after checking it's watchable in French). */
  const playCandidate = useCallback(
    async (c: ShortCandidate) => {
      const key = `${c.k}:${c.id}`;
      setSearchPending(key);
      try {
        const [r] = await resolveTitles([c], langRef.current);
        if (!r?.playable) {
          setUnavailable((set) => new Set(set).add(key));
          return;
        }
        const videos = [pickVideo(r.title, { lang: langRef.current }), ...r.title.videos].filter(
          (v, i, all): v is NonNullable<typeof v> => !!v && all.findIndex((x) => x?.key === v.key) === i,
        );
        const fresh = videos.slice(0, 3).map((v) => toItem(r.title, v, "search"));
        excludeRef.current.add(key);
        const at = itemsRef.current.length ? activeRef.current + 1 : 0;
        append(fresh, at);
        itemsRef.current = [...itemsRef.current.slice(0, at), ...fresh, ...itemsRef.current.slice(at)];
        setSearchOpen(false);
        requestAnimationFrame(() => requestAnimationFrame(() => goTo(at)));
      } catch {
        toast.error(t("search.error"));
      } finally {
        setSearchPending(null);
      }
    },
    [append, goTo, t],
  );

  // Keyboard (computers): ↑ ↓ / J K, M sound, Space pause.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (searchOpen || (e.target as HTMLElement)?.closest("input, textarea")) return;
      if (e.key === "ArrowDown" || e.key === "j") {
        e.preventDefault();
        goTo(activeRef.current + 1);
      } else if (e.key === "ArrowUp" || e.key === "k") {
        e.preventDefault();
        goTo(activeRef.current - 1);
      } else if (e.key === "m") {
        turnSoundOn(!soundRef.current);
      } else if (e.key === " ") {
        e.preventDefault();
        togglePause();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goTo, searchOpen, togglePause, turnSoundOn]);

  const close = useCallback(() => {
    if (window.history.length > 1) router.back();
    else router.push("/");
  }, [router]);

  const likedMap = useMemo(() => {
    const map: Record<string, boolean> = {};
    for (const item of items) {
      if (isAd(item)) continue;
      const key = `${item.k}:${item.id}`;
      map[key] = liked[key] ?? isLiked(item);
    }
    return map;
  }, [items, liked]);

  return (
    <div className="dark fixed inset-0 z-101 bg-black text-white" role="region" aria-label={t("title")}>
      <h1 className="sr-only">{t("title")}</h1>

      {/* The feed */}
      <div
        ref={scrollerRef}
        onScroll={onScroll}
        className="no-scrollbar absolute inset-0 snap-y snap-mandatory overflow-y-scroll overscroll-contain"
      >
        {/* The single YouTube player, over the active card's video box. It lives in the
            scrolling feed, so during a swipe it moves with its card and keeps playing. */}
        <div
          ref={layerRef}
          aria-hidden
          className="pointer-events-none absolute z-15 overflow-hidden bg-black [&_iframe]:h-full [&_iframe]:w-full"
          // A real size from the start: YouTube doesn't autoplay tiny / zero-size players.
          style={{ top: 0, left: 0, width: "100%", aspectRatio: "16 / 9" }}
        >
          <div ref={hostRef} />
          {/* eslint-disable-next-line @next/next/no-img-element -- YouTube thumbnail (the image loader is TMDB-only) */}
          <img
            ref={coverRef}
            alt=""
            className="pointer-events-none absolute inset-0 h-full w-full scale-[1.34] object-cover transition-opacity duration-300"
          />
        </div>
        {items.map((item, index) => (
          <div key={item.uid} className="h-full w-full">
            {isAd(item) ? (
              <AdCard
                entry={item}
                active={index === active}
                near={index === active || index === active + 1}
                soundOn={soundOn}
                onIgnore={() => goTo(index + 1)}
                onFailed={onAdFailed}
              />
            ) : (
            <ShortCard
              item={item}
              active={index === active}
              liked={likedMap[`${item.k}:${item.id}`] ?? false}
              soundOn={soundOn}
              paused={paused}
              needTap={needTap}
              hearts={hearts.filter((h) => h.uid === item.uid)}
              boxRef={(el) => {
                if (el) boxes.current.set(item.uid, el);
                else boxes.current.delete(item.uid);
              }}
              progressRef={
                index === active
                  ? (el) => {
                      progressEl.current = el;
                    }
                  : undefined
              }
              onTap={(e) => onTap(item, e)}
              onLike={() => toggleLike(item)}
              onSound={() => turnSoundOn(!soundRef.current)}
              onShare={() => void share(item)}
              onOtherVideo={() => otherVideo(item, index)}
              onCta={() => recordAction(item, "cta")}
              onInfo={() => recordAction(item, "info")}
            />
            )}
          </div>
        ))}

        {status === "loading" && !items.length && (
          <div className="flex h-full flex-col items-center justify-center gap-4">
            <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-linear-to-br from-pink-500 to-amber-400 shadow-[0_0_50px_rgba(236,72,153,0.6)]">
              <Clapperboard className="h-8 w-8" aria-hidden />
            </span>
            <p className="flex items-center gap-2 text-sm font-bold text-white/70">
              <Loader2 className="h-4 w-4 animate-spin text-pink-400" aria-hidden />
              {t("loading")}
            </p>
          </div>
        )}
        {status === "empty" && !items.length && (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-8 text-center">
            <p className="text-lg font-black">{t("emptyTitle")}</p>
            <p className="text-sm text-white/60">{t("emptyBody")}</p>
          </div>
        )}
        {items.length > 0 && (
          <div className="flex h-24 items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-white/40" aria-hidden />
          </div>
        )}
      </div>

      {/* Top bar */}
      <div
        data-no-smartlink
        className="pointer-events-none absolute inset-x-0 top-0 z-30 bg-linear-to-b from-black/70 to-transparent pt-[env(safe-area-inset-top,0px)]"
      >
        <div className="pointer-events-auto mx-auto flex h-14 w-full max-w-[calc(100dvh*0.5625)] items-center justify-between px-2 md:max-w-none md:px-6">
          <button
            type="button"
            onClick={close}
            aria-label={t("close")}
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full hover:bg-white/10"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden />
          </button>
          <p className="flex items-center gap-2 text-base font-black tracking-tight">
            <span className="flex h-7 w-7 rotate-3 items-center justify-center rounded-lg bg-linear-to-br from-pink-500 to-amber-400">
              <Clapperboard className="h-4 w-4" aria-hidden />
            </span>
            Lumina <span className="text-pink-400">Shorts</span>
          </p>
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label={t("search.open")}
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full hover:bg-white/10"
          >
            <Search className="h-5 w-5" aria-hidden />
          </button>
        </div>
      </div>

      {/* Computers: previous / next */}
      <div data-no-smartlink className="absolute top-1/2 right-6 z-30 hidden -translate-y-1/2 flex-col gap-3 md:flex">
        <button
          type="button"
          onClick={() => goTo(active - 1)}
          disabled={active === 0}
          aria-label={t("previous")}
          className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-full bg-white/10 transition-colors hover:bg-white/20 disabled:opacity-30"
        >
          <ChevronUp className="h-6 w-6" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => goTo(active + 1)}
          aria-label={t("next")}
          className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-full bg-white/10 transition-colors hover:bg-white/20"
        >
          <ChevronDown className="h-6 w-6" aria-hidden />
        </button>
      </div>

      {/* First visit: "swipe up" */}
      {swipeHint && items.length > 1 && (
        <div className="pointer-events-none absolute inset-x-0 top-[57%] z-30 flex justify-center">
          <span className="flex flex-col items-center gap-1 rounded-2xl bg-black/60 px-4 py-3 text-xs font-black ring-1 ring-white/15 backdrop-blur-md">
            <ChevronUp className="h-6 w-6 animate-bounce text-pink-400" aria-hidden />
            {t("swipeHint")}
          </span>
        </div>
      )}

      {searchOpen && (
        <ShortsSearch
          onClose={() => setSearchOpen(false)}
          onPick={(c) => void playCandidate(c)}
          pending={searchPending}
          unavailable={unavailable}
        />
      )}

    </div>
  );
}
