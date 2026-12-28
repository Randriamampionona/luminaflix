import "server-only";
import { checkFrAvailability, type FrKind } from "@/lib/fr-availability";
import type { MediaKind } from "@/lib/media";

/**
 * "Can this title be watched in French on LuminaFlix?" for the discovery
 * features that scan many titles at once (Roulette, Lumina Shorts).
 *
 * Asks the same live chain as the player (VIDZY → HeiwaStream → Frembed,
 * lib/fr-availability.ts) and remembers the answer a short while in this
 * process, so a feed scrolled by many visitors doesn't ask the providers
 * again for every swipe. The player itself still checks live, without this memo.
 */
export type PlayableStatus = "vf" | "vostfr" | "both" | "fr" | "none" | "unknown";

const FR_KIND: Record<MediaKind, FrKind> = { movie: "movie", tv: "tv", kdrama: "drama", anime: "anime" };
/** How long an answer is reused: a real yes / no 20 min, "no answer in time" 2 min. */
const TTL_MS = { answer: 20 * 60_000, unknown: 2 * 60_000 };

const memo = new Map<string, { at: number; status: PlayableStatus }>();
const inFlight = new Map<string, Promise<PlayableStatus>>();

async function ask(kind: MediaKind, id: string): Promise<PlayableStatus> {
  try {
    const r = await checkFrAvailability(FR_KIND[kind], id, { attempts: 2 });
    if (r.available === null) return "unknown";
    if (!r.available) return "none";
    if ((r.provider === "vidzy" || r.provider === "heiwa") && r.langs.length) {
      return r.langs.includes("vf") && r.langs.includes("vostfr") ? "both" : r.langs.includes("vf") ? "vf" : "vostfr";
    }
    return /vostfr/i.test(r.version ?? "") ? "vostfr" : "fr";
  } catch {
    return "unknown";
  }
}

export async function playableStatus(kind: MediaKind, id: string | number): Promise<PlayableStatus> {
  const key = `${kind}:${id}`;
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < (hit.status === "unknown" ? TTL_MS.unknown : TTL_MS.answer)) return hit.status;
  const pending = inFlight.get(key);
  if (pending) return pending;
  const promise = ask(kind, String(id)).then((status) => {
    memo.set(key, { at: Date.now(), status });
    inFlight.delete(key);
    if (memo.size > 5000) {
      const cutoff = Date.now() - TTL_MS.answer;
      for (const [k, v] of memo) if (v.at < cutoff) memo.delete(k);
    }
    return status;
  });
  inFlight.set(key, promise);
  return promise;
}

export const isPlayable = (status: PlayableStatus) => status !== "none" && status !== "unknown";

/** Runs `task` over `items`, `concurrency` at a time, stopping early once `enough` returns true. */
export async function eachLimited<T>(
  items: T[],
  concurrency: number,
  task: (item: T) => Promise<void>,
  enough: () => boolean = () => false,
) {
  let index = 0;
  const worker = async () => {
    while (index < items.length && !enough()) {
      const item = items[index++];
      await task(item);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
}
