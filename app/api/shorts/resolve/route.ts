import { getLocale } from "next-intl/server";
import { clientIpFromHeaders, hashIp } from "@/lib/analytics/ip";
import { normalizeGenres, titleWithVideos, toAppLang, type TmdbVideo } from "@/lib/discovery";
import type { MediaKind } from "@/lib/media";
import { eachLimited, isPlayable, playableStatus } from "@/lib/playable";
import { createRateLimiter } from "@/lib/rate-limit";
import { SHORT_TYPES, type ResolveResult, type ShortType, type ShortVideo } from "@/lib/shorts/types";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const KINDS = new Set<MediaKind>(["movie", "tv", "anime", "kdrama"]);
/** 90 batches per IP per minute (one batch = up to 8 titles). */
const isLimited = createRateLimiter({ max: 90, windowMs: 60_000 });
const TYPE_RANK: Record<string, number> = Object.fromEntries(SHORT_TYPES.map((type, i) => [type, i]));

/** The title's YouTube videos worth a short: the visitor's language first, then English, shortest formats first. */
function pickVideos(videos: TmdbVideo[], lang: string): ShortVideo[] {
  const usable = videos.filter((v) => v.site === "YouTube" && v.key && v.type in TYPE_RANK);
  const seen = new Set<string>();
  return usable
    .sort(
      (a, b) =>
        Number(b.iso_639_1 === lang) - Number(a.iso_639_1 === lang) ||
        Number(b.iso_639_1 === "en") - Number(a.iso_639_1 === "en") ||
        TYPE_RANK[a.type] - TYPE_RANK[b.type] ||
        Number(b.official) - Number(a.official) ||
        b.published_at.localeCompare(a.published_at),
    )
    .filter((v) => (seen.has(v.key) ? false : (seen.add(v.key), true)))
    .slice(0, 8)
    .map((v) => ({ key: v.key, type: v.type as ShortType, name: v.name, lang: v.iso_639_1, official: v.official }));
}

/**
 * POST /api/shorts/resolve { items: [{ k, id }], lang: "fr" | "en" } (max 8)
 * → { results: ResolveResult[] } — for each title: its YouTube videos and
 * whether it can be watched in French on LuminaFlix right now (lib/playable.ts).
 * Titles without videos or not playable come back as { playable: false }:
 * the feed never shows a short for something visitors can't watch.
 */
export async function POST(request: Request) {
  if (isLimited(hashIp(clientIpFromHeaders(request.headers)))) {
    return Response.json({ error: "RATE_LIMITED" }, { status: 429, headers: NO_STORE });
  }
  const body = (await request.json().catch(() => null)) as { items?: { k?: string; id?: unknown }[]; lang?: unknown } | null;
  const items = (body?.items ?? [])
    .filter((i) => i && KINDS.has(i.k as MediaKind) && /^\d{1,9}$/.test(String(i.id)))
    .slice(0, 8)
    .map((i) => ({ k: i.k as MediaKind, id: Number(i.id) }));
  // The language the feed shows (sent by the browser), else the visitor's.
  const lang = toAppLang(body?.lang) ?? (toAppLang((await getLocale()).slice(0, 2)) || "en");

  const results: ResolveResult[] = [];
  await eachLimited(items, 4, async ({ k, id }) => {
    const details = await titleWithVideos(k, id, lang);
    const videos = pickVideos(details?.videos?.results ?? [], lang);
    if (!details || !videos.length) {
      results.push({ k, id, playable: false });
      return;
    }
    const status = await playableStatus(k, id);
    if (!isPlayable(status)) {
      results.push({ k, id, playable: false });
      return;
    }
    results.push({
      k,
      id,
      playable: true,
      title: {
        k,
        id,
        title: details.title || details.name || "",
        overview: details.overview ?? "",
        year: (details.release_date || details.first_air_date || "").slice(0, 4),
        rating: Math.round((details.vote_average ?? 0) * 10) / 10,
        votes: details.vote_count ?? 0,
        genres: normalizeGenres(
          details.genres?.map((g) => g.id),
          k !== "movie",
        ),
        poster: details.poster_path,
        backdrop: details.backdrop_path,
        fr: status as "vf" | "vostfr" | "both" | "fr",
        videos,
      },
    });
  });
  return Response.json({ results }, { headers: NO_STORE });
}
