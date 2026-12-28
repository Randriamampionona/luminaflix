import { TMDB_LANG, toAppLang, toCandidate } from "@/lib/discovery";
import type { ShortCandidate } from "@/lib/shorts/types";
import { tmdb } from "@/lib/tmdb";
import type { TMDBResponse } from "@/typing";

export const dynamic = "force-dynamic";

/**
 * GET /api/shorts/search?q=spider&lang=fr → { items: ShortCandidate[] } — movies and
 * series matching the search (posters only, most popular first). The feed then
 * resolves them (videos + French availability) like any other title.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 80);
  const lang = toAppLang(url.searchParams.get("lang"));
  if (q.length < 2) return Response.json({ items: [] });
  const data = await tmdb<TMDBResponse>(
    "/search/multi",
    { query: q, include_adult: "false", ...(lang ? { language: TMDB_LANG[lang] } : {}) },
    { revalidate: 3600, localized: !lang },
  );
  const items = (data?.results ?? [])
    .filter((r) => r.media_type === "movie" || r.media_type === "tv")
    .map((r) => toCandidate(r))
    .filter((c): c is NonNullable<typeof c> => !!c)
    .sort((a, b) => b.p - a.p)
    .slice(0, 12)
    .map((c): ShortCandidate => ({ ...c, s: "search" }));
  return Response.json({ items }, { headers: { "Cache-Control": "private, max-age=300" } });
}
