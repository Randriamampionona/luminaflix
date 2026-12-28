import { dedupe, listCandidates as list, toAppLang, type Candidate } from "@/lib/discovery";
import type { MediaKind } from "@/lib/media";
import type { ShortCandidate } from "@/lib/shorts/types";
import { REVALIDATE } from "@/lib/tmdb";

export const dynamic = "force-dynamic";

const tag = (items: Candidate[], s: NonNullable<ShortCandidate["s"]>): ShortCandidate[] => items.map((c) => ({ ...c, s }));
const KINDS = new Set<MediaKind>(["movie", "tv", "anime", "kdrama"]);

/**
 * GET /api/shorts/pool?genres=28,27&history=movie:123,anime:456&round=0&lang=fr
 * → { items: ShortCandidate[] } — the titles Lumina Shorts can pick from:
 * trending, popular, now in cinemas, anime, K-dramas, the visitor's favourite
 * genres and "because you watched" (TMDB recommendations of recent titles).
 * The browser ranks them (lib/shorts/engine.ts); nothing is stored here.
 * `round` goes deeper into the lists when a long session has seen everything.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const round = Math.min(5, Math.max(0, Number(url.searchParams.get("round")) || 0));
  const genres = (url.searchParams.get("genres") ?? "")
    .split(",")
    .map(Number)
    .filter((g) => Number.isInteger(g) && g > 0)
    .slice(0, 3);
  const history = (url.searchParams.get("history") ?? "")
    .split(",")
    .map((h) => h.split(":"))
    .filter(([k, id]) => KINDS.has(k as MediaKind) && /^\d{1,9}$/.test(id ?? ""))
    .slice(0, 3) as [MediaKind, string][];

  const lang = toAppLang(url.searchParams.get("lang"));
  // Every list in the feed's language.
  const listCandidates: typeof list = (path, params, options) => list(path, params, { ...options, lang });
  const page = (n: number) => n + round * 3;
  const lists = await Promise.all([
    // "Because you watched": first, so these keep their tag after dedupe.
    ...history.map(([k, id]) =>
      listCandidates(`/${k === "movie" ? "movie" : "tv"}/${id}/recommendations`, { page: 1 + round }, { tv: k !== "movie" }).then(
        (l) => tag(l, "because"),
      ),
    ),
    listCandidates("/trending/movie/day", { page: 1 + round }, { revalidate: REVALIDATE.short }).then((l) => tag(l, "trend")),
    listCandidates("/trending/tv/day", { page: 1 + round }, { tv: true, revalidate: REVALIDATE.short }).then((l) => tag(l, "trend")),
    ...[1, 2, 3].map((n) => listCandidates("/movie/popular", { page: page(n) }).then((l) => tag(l, "pop"))),
    listCandidates("/movie/now_playing", { page: 1 + round }).then((l) => tag(l, "trend")),
    listCandidates("/movie/top_rated", { page: 1 + round }).then((l) => tag(l, "pop")),
    ...[1, 2].map((n) => listCandidates("/tv/popular", { page: n + round * 2 }, { tv: true }).then((l) => tag(l, "pop"))),
    ...[1, 2].map((n) =>
      listCandidates(
        "/discover/tv",
        { with_genres: 16, with_origin_country: "JP", sort_by: "popularity.desc", "vote_count.gte": 50, page: n + round * 2 },
        { tv: true },
      ).then((l) => tag(l, "pop")),
    ),
    ...[1, 2].map((n) =>
      listCandidates(
        "/discover/tv",
        { with_origin_country: "KR", sort_by: "popularity.desc", "vote_count.gte": 30, page: n + round * 2 },
        { tv: true },
      ).then((l) => tag(l, "pop")),
    ),
    ...genres.flatMap((g) =>
      [1, 2].map((n) =>
        listCandidates("/discover/movie", {
          with_genres: g,
          sort_by: "popularity.desc",
          "vote_count.gte": 100,
          page: n + round * 2,
        }).then((l) => tag(l, "genre")),
      ),
    ),
  ]);
  const items = dedupe(lists.flat()) as ShortCandidate[];
  return Response.json({ items }, { headers: { "Cache-Control": "private, max-age=300" } });
}
