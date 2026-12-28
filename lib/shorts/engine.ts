"use client";

import type { MediaKind } from "@/lib/media";
import { SEGMENT, type ShortCandidate, type ShortItem, type ShortTitle, type ShortType, type ShortVideo } from "./types";

/**
 * Lumina Shorts — the recommendation engine. Runs entirely in this browser and
 * keeps everything in localStorage (no account, no server, no database).
 *
 * What it learns, from what the visitor does:
 *   - genre, kind (movie / series / anime / K-drama), video type (clip,
 *     teaser, trailer, behind the scenes…) and original-language affinities;
 *   - watched to the end (+), skipped in the first seconds (−), liked (++),
 *     shared (+), "Watch now" (+++), info opened (+), sound turned on (+);
 *   - seeded from the favourite genres picked in the onboarding and from the
 *     titles watched on LuminaFlix (watch history: their kinds count, and the
 *     pool gets "because you watched" titles).
 * Old tastes fade (×0.93 per day), so the feed follows the visitor.
 *
 * How it picks the next shorts: a score per title (affinities, quality,
 * popularity, freshness, "because you watched" bonus, novelty), 15 % of the
 * time a random title from the top half instead (exploration), and a variety
 * rule (no 3 cards in a row of the same genre / kind). Titles shown in the last
 * 3 days are skipped; videos that failed to play are never shown again.
 */

const KEY = "lf_shorts_profile_v1";
const DAY = 86_400_000;
const SEEN_FOR_MS = 3 * DAY;
const DECAY_PER_DAY = 0.93;
const CLAMP = 30;

interface Profile {
  v: 1;
  genres: Record<string, number>;
  kinds: Record<string, number>;
  types: Record<string, number>;
  langs: Record<string, number>;
  /** "kind:id" → last shown (ms) */
  seen: Record<string, number>;
  /** video key → last shown (ms) */
  seenVideos: Record<string, number>;
  /** liked "kind:id" */
  liked: string[];
  /** video keys that can't be played in an embed */
  bad: string[];
  /** "kind:id" → when it wasn't playable in French (skipped for 12 h) */
  unplayable: Record<string, number>;
  updatedAt: number;
  seeded: boolean;
  stats: { shown: number; full: number; skipped: number; cta: number };
}

const empty = (): Profile => ({
  v: 1,
  genres: {},
  kinds: {},
  types: {},
  langs: {},
  seen: {},
  seenVideos: {},
  liked: [],
  bad: [],
  unplayable: {},
  updatedAt: Date.now(),
  seeded: false,
  stats: { shown: 0, full: 0, skipped: 0, cta: 0 },
});

let profile: Profile | null = null;

function load(): Profile {
  if (profile) return profile;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Profile | null;
    profile = raw?.v === 1 ? { ...empty(), ...raw } : empty();
  } catch {
    profile = empty();
  }
  decay(profile);
  return profile;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function save() {
  if (!profile) return;
  profile.updatedAt = Date.now();
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(trim(profile!)));
    } catch {
      // storage full / blocked: the engine keeps working for this visit
    }
  }, 400);
}

/** Tastes fade with time; old "seen" entries are forgotten. */
function decay(p: Profile) {
  const days = (Date.now() - p.updatedAt) / DAY;
  if (days > 0.5) {
    const factor = DECAY_PER_DAY ** days;
    for (const map of [p.genres, p.kinds, p.types, p.langs]) for (const k in map) map[k] *= factor;
  }
}

function trim(p: Profile): Profile {
  const now = Date.now();
  const keep = (map: Record<string, number>, ms: number, max: number) =>
    Object.fromEntries(
      Object.entries(map)
        .filter(([, at]) => now - at < ms)
        .sort((a, b) => b[1] - a[1])
        .slice(0, max),
    );
  return {
    ...p,
    seen: keep(p.seen, 14 * DAY, 800),
    seenVideos: keep(p.seenVideos, 30 * DAY, 1500),
    unplayable: keep(p.unplayable, 12 * 3600_000, 500),
    liked: p.liked.slice(-300),
    bad: p.bad.slice(-500),
  };
}

const bump = (map: Record<string, number>, key: string | number, delta: number) => {
  map[key] = Math.max(-CLAMP, Math.min(CLAMP, (map[key] ?? 0) + delta));
};

const titleKey = (t: { k: MediaKind; id: number }) => `${t.k}:${t.id}`;

/** Spreads a reaction over what the title is made of. */
function learn(item: Pick<ShortItem, "k" | "genres"> & { video?: ShortVideo; ol?: string }, delta: number) {
  const p = load();
  const genres = item.genres.length ? item.genres : [];
  const share = genres.length ? delta / Math.sqrt(genres.length) : 0;
  genres.forEach((g) => bump(p.genres, g, share));
  bump(p.kinds, item.k, delta * 0.6);
  if (item.video) bump(p.types, item.video.type, delta * 0.5);
  if (item.ol) bump(p.langs, item.ol, delta * 0.3);
  save();
}

/** First visit: favourite genres (onboarding) and watch history give the engine a head start. */
export function seedProfile({ favoriteGenres, history }: { favoriteGenres: number[]; history: { kind: MediaKind }[] }) {
  const p = load();
  if (p.seeded) return;
  favoriteGenres.forEach((g) => bump(p.genres, g, 2.5));
  history.slice(0, 10).forEach((h) => bump(p.kinds, h.kind, 1));
  p.seeded = true;
  save();
}

/** Top genres right now (for the server pool). */
export function topGenres(n = 3): number[] {
  const p = load();
  return Object.entries(p.genres)
    .filter(([, v]) => v > 0.5)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([g]) => Number(g));
}

const tanh = Math.tanh;

/** Score of a candidate for this visitor (higher = sooner). */
function score(c: ShortCandidate, p: Profile, now: number) {
  const genreAff = c.g.length ? c.g.reduce((s, g) => s + (p.genres[g] ?? 0), 0) / Math.sqrt(c.g.length) : 0;
  const kindAff = p.kinds[c.k] ?? 0;
  const langAff = p.langs[c.ol] ?? 0;
  const quality = c.vc >= 50 ? (c.r - 6) / 3 : -0.2;
  const popularity = Math.log10(c.p + 1) / 3;
  const age = c.d ? (now - Date.parse(c.d)) / DAY : 9999;
  const freshness = age >= 0 && age < 120 ? 0.35 : age < 0 ? -0.3 : 0;
  const reason = c.s === "because" ? 0.55 : c.s === "genre" ? 0.25 : c.s === "trend" ? 0.2 : c.s === "search" || c.s === "link" ? 2 : 0;
  const lastSeen = p.seen[titleKey(c)];
  const novelty = lastSeen ? (now - lastSeen < 14 * DAY ? -1.2 : -0.3) : 0.15;
  return (
    1.1 * tanh(genreAff / 6) +
    0.5 * tanh(kindAff / 5) +
    0.2 * tanh(langAff / 5) +
    0.35 * quality +
    0.3 * popularity +
    freshness +
    reason +
    novelty +
    Math.random() * 0.35
  );
}

/**
 * The next `count` titles to resolve, from the pool, for this visitor.
 * `exclude`: titles already in the feed / being resolved / failed this session.
 * `recent`: the last cards of the feed (variety rule).
 */
export function nextCandidates(
  pool: ShortCandidate[],
  { count, exclude, recent }: { count: number; exclude: Set<string>; recent: ShortCandidate[] },
): ShortCandidate[] {
  const p = load();
  const now = Date.now();
  const available = pool.filter((c) => {
    const key = titleKey(c);
    if (exclude.has(key)) return false;
    if (p.unplayable[key] && now - p.unplayable[key] < 12 * 3600_000) return false;
    const seen = p.seen[key];
    return !seen || now - seen > SEEN_FOR_MS;
  });
  const ranked = available.map((c) => ({ c, s: score(c, p, now) })).sort((a, b) => b.s - a.s);
  const picks: ShortCandidate[] = [];
  const tail = [...recent];
  while (picks.length < count && ranked.length) {
    // Exploration: sometimes a random title from the top half.
    let index = Math.random() < 0.15 ? Math.floor(Math.random() * Math.max(1, Math.ceil(ranked.length / 2))) : 0;
    // Variety: avoid a 3rd card in a row with the same main genre or kind.
    const last2 = tail.slice(-2);
    for (let tries = 0; tries < 6 && index < ranked.length; tries++) {
      const c = ranked[index].c;
      const sameGenre = last2.length === 2 && last2.every((r) => r.g[0] && r.g[0] === c.g[0]);
      const sameKind = last2.length === 2 && last2.every((r) => r.k === c.k);
      if (!sameGenre && !sameKind) break;
      index++;
    }
    const [{ c }] = ranked.splice(Math.min(index, ranked.length - 1), 1);
    picks.push(c);
    tail.push(c);
  }
  return picks;
}

/**
 * Which of the title's videos to show: in the app's language (else English,
 * else any), then the visitor's favourite formats, short ones first, not seen yet.
 */
export function pickVideo(title: ShortTitle, { prefer, lang }: { prefer?: string; lang?: string } = {}): ShortVideo | null {
  const p = load();
  const now = Date.now();
  const options = title.videos.filter((v) => !p.bad.includes(v.key));
  if (!options.length) return null;
  if (prefer) {
    const wanted = options.find((v) => v.key === prefer);
    if (wanted) return wanted;
  }
  const base: Record<ShortType, number> = {
    Clip: 1,
    Teaser: 0.9,
    Trailer: 0.65,
    Featurette: 0.4,
    "Behind the Scenes": 0.3,
    Bloopers: 0.35,
  };
  const scored = options.map((v, order) => {
    const typeAff = tanh((p.types[v.type] ?? 0) / 5);
    const seen = p.seenVideos[v.key] && now - p.seenVideos[v.key] < 30 * DAY ? -1.5 : 0;
    // Language first: a video in the app's language always beats the others; English is the fallback.
    const language = lang && v.lang === lang ? 3 : v.lang === "en" ? 1 : 0;
    return { v, s: language + base[v.type] + typeAff + seen + (v.official ? 0.1 : 0) - order * 0.05 + Math.random() * 0.2 };
  });
  scored.sort((a, b) => b.s - a.s);
  return scored[0].v;
}

let uid = 0;
/** A feed card for a title + video, with the segment to play. */
export function toItem(title: ShortTitle, video: ShortVideo, reason?: ShortCandidate["s"]): ShortItem {
  const segment = SEGMENT[video.type] ?? SEGMENT.Trailer;
  return { ...title, uid: `${title.k}-${title.id}-${video.key}-${uid++}`, video, start: segment.start, end: segment.start + segment.length, reason };
}

/* ---------- Signals from the feed ---------- */

export function markShown(item: ShortItem) {
  const p = load();
  p.seen[titleKey(item)] = Date.now();
  p.seenVideos[item.video.key] = Date.now();
  p.stats.shown++;
  save();
}

/** The visitor left a card: how long they stayed and how much of the segment they watched. */
export function recordView(item: ShortItem, { dwellMs, ratio }: { dwellMs: number; ratio: number }) {
  const p = load();
  if (dwellMs < 2500 && ratio < 0.1) {
    p.stats.skipped++;
    learn(item, -0.6);
  } else if (ratio >= 0.9) {
    p.stats.full++;
    learn(item, 1.2);
  } else if (ratio >= 0.5) {
    learn(item, 0.6);
  } else if (dwellMs > 8000) {
    learn(item, 0.2);
  }
}

export function recordLike(item: ShortItem, liked: boolean) {
  const p = load();
  const key = titleKey(item);
  p.liked = p.liked.filter((k) => k !== key);
  if (liked) p.liked.push(key);
  learn(item, liked ? 2.5 : -2.5);
}

export const isLiked = (item: { k: MediaKind; id: number }) => load().liked.includes(titleKey(item));

export function recordAction(item: ShortItem, action: "cta" | "share" | "info" | "sound" | "replay") {
  const delta = { cta: 4, share: 2, info: 1, sound: 0.3, replay: 0.8 }[action];
  if (action === "cta") load().stats.cta++;
  learn(item, delta);
}

export function markBadVideo(key: string) {
  const p = load();
  if (!p.bad.includes(key)) p.bad.push(key);
  save();
}

export function markUnplayable(c: { k: MediaKind; id: number }) {
  load().unplayable[titleKey(c)] = Date.now();
  save();
}
