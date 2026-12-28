import "server-only";
import { cache } from "react";
import { dedupe, listCandidates, MOVIE_TO_TV_GENRE, normalizeGenres, toCandidate, type Candidate } from "@/lib/discovery";
import { inferMediaKind, type MediaKind } from "@/lib/media";
import { REVALIDATE, tmdb } from "@/lib/tmdb";
import type { Movie, TMDBResponse } from "@/typing";

/**
 * SEO landing pages (indexable, in the sitemap), built from TMDB:
 *   /meilleurs/[slug]   best-of lists: films-horreur-2026, series-comedie, anime, k-dramas-2025…
 *   /similaires/[slug]  "Films similaires à X": film-969681-spider-man-brand-new-day
 *   /acteur/[slug]      an actor's movies & series: 3-harrison-ford
 *   /nouveautes         new movies & series of the moment
 *   /que-regarder-ce-soir  trending today + Roulette + Shorts
 *   /decouvrir          hub linking all of them
 * URLs are French (the site's main language); texts follow the visitor's language.
 */

export const SEO_GENRES = [
  { id: 28, slug: "action" },
  { id: 12, slug: "aventure" },
  { id: 16, slug: "animation" },
  { id: 35, slug: "comedie" },
  { id: 80, slug: "crime" },
  { id: 99, slug: "documentaire" },
  { id: 18, slug: "drame" },
  { id: 10751, slug: "famille" },
  { id: 14, slug: "fantastique" },
  { id: 36, slug: "histoire" },
  { id: 27, slug: "horreur" },
  { id: 10402, slug: "musique" },
  { id: 9648, slug: "mystere" },
  { id: 10749, slug: "romance" },
  { id: 878, slug: "science-fiction" },
  { id: 53, slug: "thriller" },
  { id: 10752, slug: "guerre" },
  { id: 37, slug: "western" },
] as const;

export type BestKind = "films" | "series" | "anime" | "k-dramas";
const BEST_KINDS: BestKind[] = ["films", "series", "anime", "k-dramas"];

export interface BestList {
  kind: BestKind;
  genre: (typeof SEO_GENRES)[number] | null;
  year: number | null;
  slug: string;
}

const currentYear = () => new Date().getFullYear();

/** "films-horreur-2026" → { kind: films, genre: horreur, year: 2026 } (null when not a valid list). */
export function parseBestSlug(slug: string): BestList | null {
  const value = slug.toLowerCase();
  const kind = BEST_KINDS.find((k) => value === k || value.startsWith(`${k}-`));
  if (!kind) return null;
  let rest = value.slice(kind.length).replace(/^-/, "");
  let year: number | null = null;
  const yearMatch = rest.match(/(?:^|-)(\d{4})$/);
  if (yearMatch) {
    year = Number(yearMatch[1]);
    if (year < 1950 || year > currentYear()) return null;
    rest = rest.slice(0, rest.length - yearMatch[0].length);
  }
  let genre: BestList["genre"] = null;
  if (rest) {
    if (kind === "anime" || kind === "k-dramas") return null;
    genre = SEO_GENRES.find((g) => g.slug === rest) ?? null;
    if (!genre) return null;
    if (kind === "series" && !MOVIE_TO_TV_GENRE[genre.id]) return null;
  }
  return { kind, genre, year, slug: bestSlug(kind, genre?.slug ?? null, year) };
}

export const bestSlug = (kind: BestKind, genre: string | null, year: number | null) =>
  [kind, genre, year].filter(Boolean).join("-");

/** Every best-of list proposed to search engines (sitemap, hub page). */
export function allBestSlugs(): string[] {
  const now = currentYear();
  const years = Array.from({ length: 6 }, (_, i) => now - i);
  const slugs: string[] = [];
  for (const kind of BEST_KINDS) {
    slugs.push(kind);
    for (const y of years) slugs.push(bestSlug(kind, null, y));
  }
  for (const g of SEO_GENRES) {
    slugs.push(bestSlug("films", g.slug, null));
    slugs.push(bestSlug("films", g.slug, now), bestSlug("films", g.slug, now - 1));
    if (MOVIE_TO_TV_GENRE[g.id]) slugs.push(bestSlug("series", g.slug, null), bestSlug("series", g.slug, now));
  }
  return [...new Set(slugs)];
}

/** Minimum votes for a title to count (avoids 10/10 with 3 votes). */
function minVotes(list: BestList) {
  const recent = list.year !== null && list.year >= currentYear() - 1;
  switch (list.kind) {
    case "films":
      return list.year ? (recent ? 80 : 200) : list.genre ? 600 : 2000;
    case "series":
      return list.year ? (recent ? 40 : 100) : list.genre ? 250 : 800;
    case "anime":
      return list.year ? 25 : 150;
    default:
      return list.year ? 15 : 80;
  }
}

export interface RankedTitle extends Candidate {
  overview: string;
}

const toRanked = (item: Movie, tv: boolean): RankedTitle | null => {
  const c = toCandidate(item, tv);
  return c ? { ...c, overview: item.overview ?? "" } : null;
};

/** The list itself: top ~40 titles by average rating (2 TMDB pages, cached daily). */
export const getBestList = cache(async (list: BestList): Promise<{ items: RankedTitle[]; minVotes: number }> => {
  const votes = minVotes(list);
  const isTv = list.kind !== "films";
  const params: Record<string, string | number> = {
    sort_by: "vote_average.desc",
    "vote_count.gte": votes,
    include_adult: "false",
  };
  if (list.kind === "films") {
    if (list.genre) params.with_genres = list.genre.id;
    if (list.year) params.primary_release_year = list.year;
    params.without_genres = "10770"; // TV movies
  } else {
    if (list.year) params.first_air_date_year = list.year;
    if (list.kind === "series") {
      const tvGenre = list.genre ? MOVIE_TO_TV_GENRE[list.genre.id] : null;
      if (tvGenre) params.with_genres = tvGenre;
      params.without_genres = "10767,10763,10764"; // talk shows, news, reality
    } else if (list.kind === "anime") {
      params.with_genres = 16;
      params.with_origin_country = "JP";
    } else {
      params.with_origin_country = "KR";
    }
  }
  const pages = await Promise.all(
    [1, 2].map((page) =>
      tmdb<TMDBResponse>(`/discover/${isTv ? "tv" : "movie"}`, { ...params, page }, { revalidate: REVALIDATE.long }),
    ),
  );
  const items = pages
    .flatMap((p) => p?.results ?? [])
    .map((item) => toRanked(item, isTv))
    .filter((c): c is RankedTitle => !!c)
    // Series lists: anime and K-dramas have their own lists.
    .filter((c) => list.kind !== "series" || c.k === "tv");
  return { items: dedupe(items) as RankedTitle[], minVotes: votes };
});

/** "Spider-Man : Brand New Day" → "spider-man-brand-new-day". */
export function slugify(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " et ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70)
    .replace(/-+$/g, "");
}

interface SourceTitle {
  id: number;
  title?: string;
  name?: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  release_date?: string;
  first_air_date?: string;
  vote_average: number;
  genres?: { id: number; name: string }[];
  original_language: string;
  origin_country?: string[];
}

/** /similaires/film-123-titre → { type: movie, id: 123 }. */
export function parseSimilarSlug(slug: string): { type: "movie" | "tv"; id: number } | null {
  const match = slug.toLowerCase().match(/^(film|serie)-(\d{1,9})(?:-|$)/);
  return match ? { type: match[1] === "film" ? "movie" : "tv", id: Number(match[2]) } : null;
}

/** Canonical slug of a "similar to" page (French title, stable for every visitor). */
export const getSimilarSlug = cache(async (type: "movie" | "tv", id: number) => {
  const fr = await tmdb<SourceTitle>(`/${type}/${id}`, { language: "fr-FR" }, { revalidate: REVALIDATE.long, localized: false });
  if (!fr) return null;
  const name = slugify(fr.title || fr.name || "") || String(id);
  return `${type === "movie" ? "film" : "serie"}-${id}-${name}`;
});

export const similarHref = (type: "movie" | "tv", id: number | string, title: string) =>
  `/similaires/${type === "movie" ? "film" : "serie"}-${id}-${slugify(title) || id}`;

export const getSimilar = cache(async (type: "movie" | "tv", id: number) => {
  const [source, recs, similar] = await Promise.all([
    tmdb<SourceTitle>(`/${type}/${id}`, {}, { revalidate: REVALIDATE.long }),
    tmdb<TMDBResponse>(`/${type}/${id}/recommendations`, {}, { revalidate: REVALIDATE.long }),
    tmdb<TMDBResponse>(`/${type}/${id}/similar`, {}, { revalidate: REVALIDATE.long }),
  ]);
  if (!source) return null;
  const isTv = type === "tv";
  const items = dedupe(
    [...(recs?.results ?? []), ...(similar?.results ?? [])]
      .filter((m) => m.id !== id && (m.vote_count ?? 0) >= 20)
      .map((m) => toRanked(m, isTv))
      .filter((c): c is RankedTitle => !!c),
  ).slice(0, 24) as RankedTitle[];
  const kind: MediaKind = isTv
    ? inferMediaKind({ ...(source as unknown as Movie), media_type: "tv", genre_ids: source.genres?.map((g) => g.id) ?? [] })
    : "movie";
  return {
    source: {
      id: source.id,
      kind,
      title: source.title || source.name || "",
      overview: source.overview,
      poster: source.poster_path,
      backdrop: source.backdrop_path,
      year: (source.release_date || source.first_air_date || "").slice(0, 4),
      rating: source.vote_average,
      genres: normalizeGenres(source.genres?.map((g) => g.id), isTv),
    },
    items,
  };
});

/** Titles whose "similar" page is proposed to search engines. */
export const getSimilarSitemapTitles = cache(async () => {
  const [movies, tv] = await Promise.all([
    Promise.all([1, 2, 3, 4, 5].map((page) => listCandidates("/movie/popular", { page }, { revalidate: REVALIDATE.long }))),
    Promise.all([1, 2, 3].map((page) => listCandidates("/tv/popular", { page }, { tv: true, revalidate: REVALIDATE.long }))),
  ]);
  return { movies: movies.flat(), tv: tv.flat() };
});

/** Sitemap: popular titles in French (stable slugs) and popular actors, without the visitor's locale. */
export async function sitemapSeoEntries() {
  const fetchPage = (path: string, page: number) =>
    tmdb<TMDBResponse>(path, { language: "fr-FR", page }, { revalidate: 86400, localized: false });
  const [movies, tv, people] = await Promise.all([
    Promise.all([1, 2, 3, 4, 5].map((p) => fetchPage("/movie/popular", p))),
    Promise.all([1, 2, 3].map((p) => fetchPage("/tv/popular", p))),
    Promise.all(
      [1, 2, 3].map((page) =>
        tmdb<{ results: { id: number; name: string; known_for_department: string }[] }>(
          "/person/popular",
          { page },
          { revalidate: 86400, localized: false },
        ),
      ),
    ),
  ]);
  return {
    similar: [
      ...movies.flatMap((r) => r?.results ?? []).map((m) => similarHref("movie", m.id, m.title || m.name || "")),
      ...tv.flatMap((r) => r?.results ?? []).map((m) => similarHref("tv", m.id, m.name || m.title || "")),
    ],
    actors: people
      .flatMap((r) => r?.results ?? [])
      .filter((p) => p.known_for_department === "Acting")
      .map((p) => actorHref(p.id, p.name)),
  };
}

/* ---------- Actors ---------- */

interface PersonDetails {
  id: number;
  name: string;
  biography: string;
  birthday: string | null;
  deathday: string | null;
  place_of_birth: string | null;
  profile_path: string | null;
  known_for_department: string;
  also_known_as?: string[];
  combined_credits?: { cast?: (Movie & { character?: string; genre_ids?: number[] })[] };
}

export function parseActorSlug(slug: string) {
  const match = slug.match(/^(\d{1,9})(?:-|$)/);
  return match ? Number(match[1]) : null;
}

export const actorHref = (id: number, name: string) => `/acteur/${id}-${slugify(name) || id}`;

export const getActor = cache(async (id: number) => {
  const person = await tmdb<PersonDetails>(
    `/person/${id}`,
    { append_to_response: "combined_credits" },
    { revalidate: REVALIDATE.long },
  );
  if (!person) return null;
  // No biography in this language: the English one.
  let biography = person.biography;
  if (!biography) {
    const en = await tmdb<PersonDetails>(`/person/${id}`, { language: "en-US" }, { revalidate: REVALIDATE.long, localized: false });
    biography = en?.biography ?? "";
  }
  const credits = (person.combined_credits?.cast ?? [])
    .filter((c) => !c.genre_ids?.some((g) => g === 10767 || g === 10763) && (c.vote_count ?? 0) >= 10)
    .sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0));
  const items = dedupe(credits.map((c) => toRanked(c, c.media_type === "tv")).filter((c): c is RankedTitle => !!c)).slice(
    0,
    40,
  ) as RankedTitle[];
  return {
    id: person.id,
    name: person.name,
    biography,
    birthday: person.birthday,
    deathday: person.deathday,
    placeOfBirth: person.place_of_birth,
    profile: person.profile_path,
    department: person.known_for_department,
    items,
  };
});

export const getPopularActors = cache(async (pages = 3) => {
  const results = await Promise.all(
    Array.from({ length: pages }, (_, i) =>
      tmdb<{ results: { id: number; name: string; profile_path: string | null; known_for_department: string }[] }>(
        "/person/popular",
        { page: i + 1 },
        { revalidate: REVALIDATE.long, localized: false },
      ),
    ),
  );
  return results
    .flatMap((r) => r?.results ?? [])
    .filter((p) => p.known_for_department === "Acting" && p.profile_path);
});

/* ---------- New & tonight ---------- */

export const getNewReleases = cache(async () => {
  const today = new Date();
  const from = new Date(today.getTime() - 45 * 86400_000).toISOString().slice(0, 10);
  const to = today.toISOString().slice(0, 10);
  const [movies, series] = await Promise.all([
    listCandidates(
      "/discover/movie",
      {
        sort_by: "popularity.desc",
        "primary_release_date.gte": from,
        "primary_release_date.lte": to,
        "vote_count.gte": 10,
        without_genres: "10770",
      },
      { revalidate: REVALIDATE.default },
    ),
    listCandidates(
      "/discover/tv",
      { sort_by: "popularity.desc", "air_date.gte": from, "air_date.lte": to, "vote_count.gte": 10, without_genres: "10767,10763,10764" },
      { tv: true, revalidate: REVALIDATE.default },
    ),
  ]);
  return { movies: movies.slice(0, 20), series: series.slice(0, 20) };
});

export const getTonight = cache(async () => {
  const [movies, tv] = await Promise.all([
    listCandidates("/trending/movie/day", {}, { revalidate: REVALIDATE.short }),
    listCandidates("/trending/tv/day", {}, { tv: true, revalidate: REVALIDATE.short }),
  ]);
  return { movies: movies.slice(0, 12), series: tv.slice(0, 12) };
});
