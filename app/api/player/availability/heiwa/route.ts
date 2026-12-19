import { checkHeiwa } from "@/lib/heiwastream";
import { NO_STORE, readAvailabilityParams } from "@/lib/player-availability-request";

export const dynamic = "force-dynamic";

/**
 * GET /api/player/availability/heiwa?kind=…&id=<tmdb>&s=&e=
 * → { heiwa: true | false | null, langs: ["vf", "vostfr"] }
 * HeiwaStream's official API, live (lib/heiwastream.ts) — the key stays on the
 * server. The player asks this, VIDZY and Frembed at the same time.
 */
export async function GET(request: Request) {
  const p = readAvailabilityParams(request);
  if (!p) return Response.json({ error: "invalid" }, { status: 400, headers: NO_STORE });
  const answer = await checkHeiwa(p.id, { isMovie: p.kind === "movie", season: p.season, episode: p.episode });
  return Response.json({ heiwa: answer.available, langs: answer.langs }, { headers: NO_STORE });
}
