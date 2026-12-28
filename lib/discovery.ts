import "server-only";
import { REVALIDATE, tmdb } from "@/lib/tmdb";
import { inferMediaKind, type MediaKind } from "@/lib/media";
import type { Movie, TMDBResponse } from "@/typing";

/**
 * Shared TMDB helpers for the discovery features (Roulette, Lumina Shorts,
 * SEO pages): one genre vocabulary for movies and series, candidate lists,
 * and title details with their YouTube videos.
 */

/** Series genres → the movie genre ids used everywhere else (one vocabulary for affinities / filters). */
const TV_TO_MOVIE_GENRES: Record<number, number[]> = {
  10759: [28, 12], // Action & Adventure
  10765: [878, 14], // Sci-Fi & Fantasy
  10768: [10752], // War & Politics
  10762: [10751], // Kids
  10766: [18], // Soap
};
/** Movie genre → series genre (null = no series equivalent). */
export const MOVIE_TO_TV_GENRE: Record<number, number | null> = {
  28: 10759,
  12: 10759,
  878: 10765,
  14: 10765,
  10752: 10768,
  16: 16,
  35: 35,
  80: 80,
  99: 99,
  18: 18,
  10751: 10751,
  9648: 9648,
  37: 37,
  27: null,
  53: null,
  10749: null,
  36: null,
  10402: null,
};

export function normalizeGenres(ids: number[] | undefined, isTv: boolean): number[] {
  if (!ids?.length) return [];
  if (!isTv) return ids;
  return [...new Set(ids.flatMap((id) => TV_TO_MOVIE_GENRES[id] ?? [id]))];
}

/** Lightweight title shape sent to the browser. */
export interface Candidate {
  /** movie | tv | kdrama | anime */
  k: MediaKind;
  id: number;
  /** title */
  t: string;
  /** year */
  y: string;
  /** genres (movie genre ids) */
  g: number[];
  /** rating, votes, popularity */
  r: number;
  vc: number;
  p: number;
  /** poster / backdrop paths */
  pp: string | null;
  bp: string | null;
  /** original language */
  ol: string;
  /** release date (YYYY-MM-DD) */
  d: string;
}

export function toCandidate(item: Movie, forceTv = false): Candidate | null {
  if (!item?.id || !item.poster_path || item.adult) return null;
  const isTv = forceTv || item.media_type === "tv" || (!item.title && !!item.name);
  const kind = isTv ? inferMediaKind({ ...item, media_type: "tv" }) : "movie";
  return {
    k: kind,
    id: item.id,
    t: item.title || item.name || "",
    y: (item.release_date || item.first_air_date || "").slice(0, 4),
    g: normalizeGenres(item.genre_ids, isTv),
    r: Math.round((item.vote_average ?? 0) * 10) / 10,
    vc: item.vote_count ?? 0,
    p: Math.round(item.popularity ?? 0),
    pp: item.poster_path ?? null,
    bp: item.backdrop_path ?? null,
    ol: item.original_language ?? "",
    d: item.release_date || item.first_air_date || "",
  };
}

/** The two languages the app speaks → TMDB's language codes. */
type AppLang = "fr" | "en";
export const TMDB_LANG: Record<AppLang, string> = { fr: "fr-FR", en: "en-US" };
export const toAppLang = (value: unknown): AppLang | null => (value === "fr" || value === "en" ? value : null);

/** One TMDB list → candidates (cached by the TMDB layer). `lang`: this language instead of the request's. */
export async function listCandidates(
  path: string,
  params: Record<string, string | number> = {},
  { tv = false, revalidate = REVALIDATE.default, lang }: { tv?: boolean; revalidate?: number; lang?: AppLang | null } = {},
): Promise<Candidate[]> {
  const data = await tmdb<TMDBResponse>(path, lang ? { ...params, language: TMDB_LANG[lang] } : params, {
    revalidate,
    localized: !lang,
  });
  return (data?.results ?? []).map((item) => toCandidate(item, tv)).filter((c): c is Candidate => !!c);
}

export const shuffle = <T,>(items: T[]) => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

export function dedupe(items: Candidate[]) {
  const seen = new Set<string>();
  return items.filter((c) => {
    const key = `${c.k}:${c.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** TMDB video entry (append_to_response=videos). */
export interface TmdbVideo {
  key: string;
  site: string;
  type: string;
  name: string;
  iso_639_1: string;
  official: boolean;
  published_at: string;
  size?: number;
}

interface TitleWithVideos {
  id: number;
  title?: string;
  name?: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average: number;
  vote_count: number;
  runtime?: number;
  episode_run_time?: number[];
  number_of_seasons?: number;
  genres?: { id: number; name: string }[];
  original_language: string;
  origin_country?: string[];
  tagline?: string;
  videos?: { results: TmdbVideo[] };
}

/**
 * Details of a title with its YouTube videos in French, English and without
 * language (one request, `append_to_response=videos`), cached 6 h. Texts in
 * `lang` (the visitor's language) — a French title without a French synopsis
 * gets the English one.
 */
export async function titleWithVideos(kind: MediaKind, id: number | string, lang?: AppLang | null) {
  const path = `/${kind === "movie" ? "movie" : "tv"}/${id}`;
  const params = { append_to_response: "videos", include_video_language: "fr,en,null" };
  if (!lang) return tmdb<TitleWithVideos>(path, params, { revalidate: 6 * 3600 });
  const details = await tmdb<TitleWithVideos>(path, { ...params, language: TMDB_LANG[lang] }, { revalidate: 6 * 3600, localized: false });
  if (details && lang !== "en" && !details.overview?.trim()) {
    const en = await tmdb<TitleWithVideos>(path, { language: "en-US" }, { revalidate: 6 * 3600, localized: false });
    if (en?.overview) details.overview = en.overview;
    if (!(details.title || details.name) && (en?.title || en?.name)) {
      details.title = en.title;
      details.name = en.name;
    }
  }
  return details;
}
