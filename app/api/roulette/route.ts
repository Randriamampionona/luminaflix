import { clientIpFromHeaders, hashIp } from "@/lib/analytics/ip";
import { dedupe, listCandidates, MOVIE_TO_TV_GENRE, shuffle, titleWithVideos, type Candidate } from "@/lib/discovery";
import { getInfoHref, getPlayHref, type MediaKind } from "@/lib/media";
import { eachLimited, isPlayable, playableStatus, type PlayableStatus } from "@/lib/playable";
import { createRateLimiter } from "@/lib/rate-limit";
import { REVALIDATE } from "@/lib/tmdb";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
/** 20 draws per IP per minute (each one asks the French providers). */
const isLimited = createRateLimiter({ max: 20, windowMs: 60_000 });
const KINDS: MediaKind[] = ["movie", "tv", "anime", "kdrama"];
/** Kinds drawn for "anything", by weight. */
const ANY_WEIGHTS: [MediaKind, number][] = [
  ["movie", 0.5],
  ["tv", 0.2],
  ["anime", 0.15],
  ["kdrama", 0.15],
];

const randomPage = (max: number) => 1 + Math.floor(Math.random() * max);

/** One random page of good, known titles of a kind (and genre). */
async function candidatesFor(kind: MediaKind, genre: number | null): Promise<Candidate[]> {
  if (kind === "movie") {
    return listCandidates("/discover/movie", {
      sort_by: "popularity.desc",
      "vote_count.gte": 300,
      "vote_average.gte": 6.3,
      ...(genre ? { with_genres: genre } : {}),
      page: randomPage(genre ? 8 : 15),
    });
  }
  const tvGenre = genre ? MOVIE_TO_TV_GENRE[genre] : null;
  if (genre && !tvGenre) return []; // no series equivalent (horror, thriller, romance…)
  const base = {
    sort_by: "popularity.desc",
    "vote_count.gte": kind === "tv" ? 150 : 60,
    "vote_average.gte": 6.5,
    page: randomPage(kind === "tv" ? 8 : 5),
  };
  if (kind === "anime") {
    return listCandidates(
      "/discover/tv",
      { ...base, with_genres: tvGenre && tvGenre !== 16 ? `16,${tvGenre}` : 16, with_origin_country: "JP" },
      { tv: true },
    );
  }
  if (kind === "kdrama") {
    return listCandidates("/discover/tv", { ...base, with_origin_country: "KR", ...(tvGenre ? { with_genres: tvGenre } : {}) }, { tv: true });
  }
  const list = await listCandidates(
    "/discover/tv",
    { ...base, without_genres: 16, ...(tvGenre ? { with_genres: tvGenre } : {}) },
    { tv: true },
  );
  return list.filter((c) => c.k === "tv");
}

function pickKinds(kind: MediaKind | "any", genre: number | null): MediaKind[] {
  if (kind !== "any") return [kind];
  const allowed = ANY_WEIGHTS.filter(([k]) => k === "movie" || !genre || MOVIE_TO_TV_GENRE[genre]);
  // Two kinds drawn by weight (movies most often), so the pool stays varied.
  const picks = new Set<MediaKind>();
  while (picks.size < Math.min(2, allowed.length)) {
    const total = allowed.reduce((s, [, w]) => s + w, 0);
    let roll = Math.random() * total;
    for (const [k, w] of allowed) {
      roll -= w;
      if (roll <= 0) {
        picks.add(k);
        break;
      }
    }
  }
  return [...picks];
}

/**
 * GET /api/roulette — posters for the spinning reel (popular titles, cached 15 min).
 */
export async function GET() {
  const [movies, tv] = await Promise.all([
    listCandidates("/trending/movie/week", {}, { revalidate: REVALIDATE.short }),
    listCandidates("/trending/tv/week", {}, { tv: true, revalidate: REVALIDATE.short }),
  ]);
  const posters = shuffle([...movies, ...tv])
    .slice(0, 24)
    .map((c) => c.pp);
  return Response.json({ posters }, { headers: { "Cache-Control": "public, max-age=600" } });
}

/**
 * POST /api/roulette { kind: "any"|"movie"|"tv"|"anime"|"kdrama", genre?: number, exclude?: string[] }
 * → { pick, reel } — a random, well-rated title that can be watched in French
 * on LuminaFlix right now (checked with the providers), plus posters for the reel.
 */
export async function POST(request: Request) {
  if (isLimited(hashIp(clientIpFromHeaders(request.headers)))) {
    return Response.json({ error: "RATE_LIMITED" }, { status: 429, headers: NO_STORE });
  }
  const body = (await request.json().catch(() => null)) as {
    kind?: string;
    genre?: unknown;
    exclude?: unknown;
  } | null;
  const kind = KINDS.includes(body?.kind as MediaKind) ? (body!.kind as MediaKind) : "any";
  const genre = typeof body?.genre === "number" && body.genre in MOVIE_TO_TV_GENRE ? body.genre : null;
  const exclude = new Set(Array.isArray(body?.exclude) ? body.exclude.filter((e) => typeof e === "string").slice(0, 50) : []);

  const lists = await Promise.all(pickKinds(kind, genre).map((k) => candidatesFor(k, genre)));
  const pool = shuffle(dedupe(lists.flat())).filter((c) => !exclude.has(`${c.k}:${c.id}`));
  if (!pool.length) return Response.json({ pick: null, reel: [] }, { headers: NO_STORE });

  // Check candidates a few at a time until one is confirmed in French (max ~12 s).
  let found: { c: Candidate; status: PlayableStatus } | null = null;
  const deadline = Date.now() + 12_000;
  await eachLimited(
    pool.slice(0, 18),
    4,
    async (c) => {
      if (found || Date.now() > deadline) return;
      const status = await playableStatus(c.k, c.id);
      if (!found && isPlayable(status)) found = { c, status };
    },
    () => !!found || Date.now() > deadline,
  );
  const reel = pool.slice(0, 16).map((c) => c.pp);
  if (!found) return Response.json({ pick: null, reel }, { headers: NO_STORE });

  const { c, status } = found as { c: Candidate; status: PlayableStatus };
  const details = await titleWithVideos(c.k, c.id);
  const trailer = details?.videos?.results.find((v) => v.site === "YouTube" && (v.type === "Trailer" || v.type === "Teaser"));
  return Response.json(
    {
      pick: {
        kind: c.k,
        id: c.id,
        title: c.t,
        year: c.y,
        rating: c.r,
        genres: c.g.slice(0, 3),
        poster: c.pp,
        backdrop: c.bp,
        overview: details?.overview || "",
        runtime: details?.runtime || details?.episode_run_time?.[0] || null,
        seasons: details?.number_of_seasons ?? null,
        fr: status,
        trailerKey: trailer?.key ?? null,
        playHref: getPlayHref(c.k, c.id),
        infoHref: getInfoHref(c.k, c.id),
      },
      reel,
    },
    { headers: NO_STORE },
  );
}
