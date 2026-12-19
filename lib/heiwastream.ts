import "server-only";
import type { FrLang } from "@/lib/vidzy";

/**
 * HeiwaStream availability — official API (https://heiwastream.fr/api):
 *
 *   GET https://heiwastream.fr/api/v1/available/movie/{tmdb}
 *   GET https://heiwastream.fr/api/v1/available/tv/{tmdb}/{season}/{episode}   (series and anime)
 *   Authorization: Bearer hs_…   (HEIWASTREAM_API_KEY — server only, the API has no CORS anyway)
 *   → { "available": true, "languages": ["VF", "VOSTFR"], "quality": "1080p", "sources": 3, "embed": "…" }
 *
 * Its player is an iframe: https://heiwastream.fr/embed/movie/{tmdb}?lang=vf
 * or /embed/tv/{tmdb}/{SS}/{EE}?lang=vostfr (components/player/providers.ts).
 *
 * Live, no cache, within a time budget (default 8 s). Limits: 100 000 calls a
 * day, about 20 in 2 s before a 429 — calls from this server are spaced out,
 * and a 429 is retried after the wait it asks for (if the budget allows).
 *  - available + sources + VF / VOSTFR → HeiwaStream has it (in those languages);
 *  - "available": false, no source, only VO, or 404 → it doesn't;
 *  - no key, error, timeout → unknown (null): HeiwaStream is then not offered.
 * Without HEIWASTREAM_API_KEY the provider is simply off (answers "no").
 */
interface HeiwaAnswer {
  available: boolean | null;
  langs: FrLang[];
}

const BASE = (process.env.HEIWASTREAM_API_URL || "https://heiwastream.fr/api/v1").replace(/\/+$/, "");
const ATTEMPT_TIMEOUT_MS = 4000;
/** At most ~8 calls per second from one server process (the API allows ~10). */
const SPACING_MS = 120;
const HEADERS = {
  Accept: "application/json",
  "Cache-Control": "no-cache, no-store",
  "User-Agent": "Mozilla/5.0 (compatible; LuminaFlix/1.0; +https://www.lumina-flix.live)",
};
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** HeiwaStream is used only when its key is set on the server. */
const heiwaEnabled = () => !!process.env.HEIWASTREAM_API_KEY;

let nextSlot = 0;
/** Waits for this process's next free slot (spaces the calls out). */
async function slot() {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + SPACING_MS;
  if (at > now) await pause(at - now);
}

interface ApiAnswer {
  available?: unknown;
  languages?: unknown;
  sources?: unknown;
}

type Reply = { kind: "answer"; data: ApiAnswer } | { kind: "not-found" } | { kind: "retry"; afterMs: number } | null;

async function request(path: string, timeoutMs: number): Promise<Reply> {
  await slot();
  try {
    const res = await fetch(`${BASE}/${path}`, {
      cache: "no-store",
      headers: { ...HEADERS, Authorization: `Bearer ${process.env.HEIWASTREAM_API_KEY}` },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status === 404) return { kind: "not-found" };
    if (res.status === 429) {
      const wait = Number(res.headers.get("retry-after"));
      return { kind: "retry", afterMs: Number.isFinite(wait) && wait > 0 ? wait * 1000 : 1200 };
    }
    if (!res.ok) return null; // bad key, maintenance, 5xx…
    const data: unknown = await res.json();
    return data && typeof data === "object" ? { kind: "answer", data: data as ApiAnswer } : null;
  } catch {
    return null;
  }
}

function read(data: ApiAnswer): HeiwaAnswer {
  const sources = typeof data.sources === "number" ? data.sources : 1;
  if (data.available !== true || sources <= 0) return { available: false, langs: [] };
  const languages = Array.isArray(data.languages) ? data.languages.map((l) => String(l).toUpperCase()) : [];
  const langs: FrLang[] = [];
  // "VFSTFR" = French dub with French subtitles: a VF track.
  if (languages.some((l) => l === "VF" || l === "VFSTFR")) langs.push("vf");
  if (languages.includes("VOSTFR")) langs.push("vostfr");
  // Only VO: not a French player for this title.
  return langs.length ? { available: true, langs } : { available: false, langs: [] };
}

/** Does HeiwaStream have this movie / episode in French (VF, VOSTFR)? Series and anime → "tv". */
export async function checkHeiwa(
  tmdbId: string,
  target: { isMovie: boolean; season?: number; episode?: number },
  { budgetMs = 8000 }: { budgetMs?: number } = {},
): Promise<HeiwaAnswer> {
  if (!heiwaEnabled()) return { available: false, langs: [] };
  const id = encodeURIComponent(tmdbId);
  const path = target.isMovie
    ? `available/movie/${id}`
    : `available/tv/${id}/${Math.max(0, target.season ?? 1)}/${Math.max(1, target.episode ?? 1)}`;
  const deadline = Date.now() + budgetMs;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const left = deadline - Date.now();
    if (left < 300) break;
    const reply = await request(path, Math.min(ATTEMPT_TIMEOUT_MS, left));
    if (reply === null) break; // error / timeout: unknown
    if (reply.kind === "not-found") return { available: false, langs: [] };
    if (reply.kind === "answer") return read(reply.data);
    // 429: wait as asked if there's time, then try again.
    if (deadline - Date.now() < reply.afterMs + 300) break;
    await pause(reply.afterMs);
  }
  return { available: null, langs: [] };
}
