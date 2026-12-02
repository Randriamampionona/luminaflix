"use server";

import { REVALIDATE, tmdb } from "@/lib/tmdb";
import type { Movie, TMDBResponse } from "@/typing";

/** TMDB movie genre ids offered in the onboarding (lib/favorite-genres.ts). */
const ALLOWED = new Set([28, 35, 27, 10749, 878, 16, 53, 18, 12, 14, 10751, 99]);

/**
 * Home "For you" row: popular, well-rated movies in any of the genres the
 * visitor picked during the onboarding (TMDB `with_genres` with "|" = OR).
 */
export async function getForYou(genreIds: number[]): Promise<Movie[]> {
  const ids = [...new Set(genreIds)].filter((id) => ALLOWED.has(id)).sort((a, b) => a - b);
  if (ids.length === 0) return [];
  const data = await tmdb<TMDBResponse>(
    "/discover/movie",
    { with_genres: ids.join("|"), sort_by: "popularity.desc", "vote_count.gte": 300, page: 1 },
    { revalidate: REVALIDATE.default },
  );
  return (data?.results ?? [])
    .filter((m) => m.poster_path)
    .slice(0, 18)
    .map((m) => ({ ...m, media_type: m.media_type ?? "movie" }));
}
