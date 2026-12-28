import type { MediaKind } from "@/lib/media";

/**
 * Lumina Shorts — shared shapes (server routes ↔ feed).
 * See components/shorts/shorts-feed.tsx for the experience and
 * lib/shorts/engine.ts for the recommendations (kept in this browser).
 */

/** TMDB video types shown in the feed, shortest formats first. */
export const SHORT_TYPES = ["Clip", "Teaser", "Trailer", "Featurette", "Behind the Scenes", "Bloopers"] as const;
export type ShortType = (typeof SHORT_TYPES)[number];

/** A title the feed may show (from /api/shorts/pool or /search). */
export interface ShortCandidate {
  k: MediaKind;
  id: number;
  t: string;
  y: string;
  g: number[];
  r: number;
  vc: number;
  p: number;
  pp: string | null;
  bp: string | null;
  ol: string;
  d: string;
  /** Why it is in the pool: trending, popular, a favourite genre, "because you watched". */
  s?: "trend" | "pop" | "genre" | "because" | "search" | "link";
}

export interface ShortVideo {
  key: string;
  type: ShortType;
  name: string;
  lang: string;
  official: boolean;
}

/** A title confirmed playable in French on LuminaFlix, with its YouTube videos. */
export interface ShortTitle {
  k: MediaKind;
  id: number;
  title: string;
  overview: string;
  year: string;
  rating: number;
  votes: number;
  genres: number[];
  poster: string | null;
  backdrop: string | null;
  fr: "vf" | "vostfr" | "both" | "fr";
  videos: ShortVideo[];
}

/** One card of the feed: a title + the video chosen for it. */
export interface ShortItem extends ShortTitle {
  uid: string;
  video: ShortVideo;
  /** Segment played (seconds): skips the studio logos, ~45 s of the best part. */
  start: number;
  end: number;
  reason?: ShortCandidate["s"];
}

export type ResolveResult = { k: MediaKind; id: number } & ({ playable: true; title: ShortTitle } | { playable: false });

/** Where the segment starts and how long it lasts, by video type. */
export const SEGMENT: Record<ShortType, { start: number; length: number }> = {
  Clip: { start: 2, length: 45 },
  Teaser: { start: 4, length: 40 },
  Trailer: { start: 10, length: 45 },
  Featurette: { start: 6, length: 45 },
  "Behind the Scenes": { start: 6, length: 45 },
  Bloopers: { start: 2, length: 45 },
};

/** Shareable link of a short. */
export const shortHref = (k: MediaKind, id: number, videoKey?: string) =>
  `/shorts?s=${k}-${id}${videoKey ? `&v=${encodeURIComponent(videoKey)}` : ""}`;

/** The short a link opens first (/shorts?s=movie-123&v=KEY). */
export type InitialShort = { k: MediaKind; id: number; v?: string } | null;

export function parseShortParam(s?: string, v?: string): InitialShort {
  const match = s?.match(/^(movie|tv|anime|kdrama)-(\d{1,9})$/);
  if (!match) return null;
  return { k: match[1] as MediaKind, id: Number(match[2]), v: v && /^[\w-]{6,20}$/.test(v) ? v : undefined };
}

/** An ad card between shorts (Adsterra Native Banner or HilltopAds VAST video). */
export interface AdEntry {
  kind: "ad";
  uid: string;
  format: "native" | "vast";
  /** Second try with the other network (the first one had no ad). */
  retry?: boolean;
  /** No ad could be loaded, and the card is already behind the visitor (kept so the feed doesn't jump). */
  empty?: boolean;
}
export type FeedEntry = ShortItem | AdEntry;
export const isAd = (entry: FeedEntry | undefined): entry is AdEntry => (entry as AdEntry | undefined)?.kind === "ad";
