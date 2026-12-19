/**
 * French (VF / VOSTFR) availability of a title or episode, in this order:
 * VIDZY → HeiwaStream → Frembed. Used by the player
 * (app/api/player/availability), the "French only" listing filter
 * (app/api/fr-availability) and the "Notify me" alerts.
 *
 * Each server is offered only when its own official API confirms the title
 * (lib/vidzy.ts, lib/heiwastream.ts, lib/frembed.ts). Errors / timeouts count
 * as "unknown", never as "not available". Zero cache: the three APIs are asked
 * live and in parallel (8 s budget each); the answer comes as soon as the
 * first one in the order confirms. The player asks the three separately
 * (app/api/player/availability/vidzy, …/heiwa, …/frembed).
 */
import "server-only";
import { checkFrembed } from "@/lib/frembed";
import { checkHeiwa } from "@/lib/heiwastream";
import { checkVidzy, type FrLang } from "@/lib/vidzy";

export type FrKind = "movie" | "anime" | "drama" | "tv";
type Check = { available: boolean | null; version: string | null };
type FrAvailabilityResult = Check & {
  /** French player that has the title, first in the order VIDZY → HeiwaStream → Frembed. */
  provider: "vidzy" | "heiwa" | "frembed" | null;
  /** Languages of that player (VIDZY / HeiwaStream; empty for Frembed). */
  langs: FrLang[];
  lang: FrLang | null;
  /** VIDZY's API answer: true / false, or null when it gave no valid answer (VIDZY then not offered). */
  vidzy: boolean | null;
  /** HeiwaStream's API answer (same meaning). */
  heiwa: boolean | null;
  /**
   * Frembed's API answers (null = no valid answer → not offered):
   * series → `frembed`; movies → `frembed` (by TMDB id) and `frembedImdb` (by IMDb id).
   */
  frembed: boolean | null;
  frembedImdb: boolean | null;
};

/**
 * Availability of a movie / episode (s, e ignored for movies), asked LIVE to
 * the three APIs on every call — no cache anywhere (server, CDN, browser).
 */
export async function checkFrAvailability(
  kind: FrKind,
  id: string,
  options: { imdb?: string; season?: number; episode?: number; attempts?: number } = {},
): Promise<FrAvailabilityResult> {
  const { imdb = "", season = 1, episode = 1, attempts = 4 } = options;
  const isMovie = kind === "movie";
  // The three APIs asked live and in parallel, each within an 8 s budget.
  const vidzyCheck = checkVidzy(id, isMovie, { attempts });
  const heiwaCheck = checkHeiwa(id, { isMovie, season, episode });
  const frembedCheck = checkFrembed(kind, id, { imdb, season, episode, attempts });

  const langsResult = (provider: "vidzy" | "heiwa", langs: FrLang[], rest: Partial<FrAvailabilityResult>) => ({
    available: true as const,
    provider,
    langs,
    lang: langs[0],
    version: langs.map((l) => l.toUpperCase()).join(" + "),
    vidzy: null,
    heiwa: null,
    frembed: null,
    frembedImdb: null,
    ...rest,
  });

  // 1. VIDZY: as soon as it confirms, answer without waiting for the others.
  const vidzy = await vidzyCheck;
  if (vidzy.available) return langsResult("vidzy", vidzy.langs, { vidzy: true });
  // 2. HeiwaStream.
  const heiwa = await heiwaCheck;
  if (heiwa.available) return langsResult("heiwa", heiwa.langs, { vidzy: vidzy.available, heiwa: true });
  // 3. Frembed.
  const frembed = await frembedCheck;
  const all = { vidzy: vidzy.available, heiwa: heiwa.available, frembed: frembed.tmdb, frembedImdb: frembed.imdb };
  if (frembed.available) {
    return { available: true, provider: "frembed", langs: [], lang: null, version: frembed.version, ...all };
  }
  if (vidzy.available === false && heiwa.available === false && frembed.available === false) {
    return { available: false, provider: null, langs: [], lang: null, version: null, ...all };
  }
  // One of them gave no valid answer in time: don't claim "not available in French".
  return { available: null, provider: null, langs: [], lang: null, version: null, ...all };
}
