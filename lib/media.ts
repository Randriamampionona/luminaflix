import type { Movie } from "@/typing";

/** Which section/route a title belongs to. */
export type MediaKind = "movie" | "tv" | "kdrama" | "anime";

const BASE_ROUTE: Record<MediaKind, string> = {
  movie: "/movies",
  tv: "/tv-shows", // series of any country (episodes + player)
  kdrama: "/k-drama", // Korean series
  anime: "/anime",
};

/** Korean series → K-Drama section. */
export const isKoreanSeries = (item: Pick<Movie, "origin_country" | "original_language">) =>
  Boolean(item.origin_country?.includes("KR") || item.original_language === "ko");

export function getDisplayTitle(item: Pick<Movie, "title" | "name">) {
  return item.title || item.name || "";
}

export function getReleaseYear(item: Pick<Movie, "release_date" | "first_air_date">) {
  return (item.release_date || item.first_air_date || "").split("-")[0] || "";
}

/** Infers the route kind for mixed results (e.g. /search/multi): movie, anime, K-drama or TV show. */
export function inferMediaKind(item: Movie): MediaKind {
  const isTv = item.media_type === "tv" || (!item.title && !!item.name);
  if (!isTv) return "movie";
  const isAnime =
    item.genre_ids?.includes(16) &&
    (item.original_language === "ja" || item.origin_country?.includes("JP"));
  if (isAnime) return "anime";
  return isKoreanSeries(item) ? "kdrama" : "tv";
}

export function getWatchHref(id: number | string, kind: MediaKind, title?: string) {
  const fallback = title ? `?fallback=${encodeURIComponent(title.toLowerCase())}` : "";
  return `${BASE_ROUTE[kind]}/${id}${fallback}`;
}

/** Full details page of a title (/details/movie/… or /details/tv/… for every kind of series). */
export function getDetailsHref(id: number | string, kind: MediaKind) {
  return `/details/${kind === "movie" ? "movie" : "tv"}/${id}`;
}

/** Direct play page of a title (series start at S1 E1). */
export function getPlayHref(kind: MediaKind, id: number | string) {
  return kind === "movie" ? `/movies/${id}` : `${BASE_ROUTE[kind]}/play/${id}?s=1&e=1`;
}

/** Indexable info page of a title: trailer page for movies, series page for series. */
export function getInfoHref(kind: MediaKind, id: number | string) {
  return kind === "movie" ? `/trailer/${id}?type=movie` : `${BASE_ROUTE[kind]}/${id}`;
}

export function getTrailerHref(id: number | string, kind: MediaKind, title?: string) {
  // Trailer language defaults to the UI locale (see app/trailer/[id]).
  const params = new URLSearchParams({ type: kind });
  if (title) params.set("fallback", title.toLowerCase());
  return `/trailer/${id}?${params.toString()}`;
}

export const tmdbImage = (path?: string | null) =>
  !path
    ? null
    : /^https?:\/\//.test(path) || path.startsWith("/api/")
      ? path // community posters (our own route or an external URL)
      : `https://image.tmdb.org/t/p/original${path}`;

/** Route params may or may not be URL-encoded; never throw on stray `%`. */
export function safeDecode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
