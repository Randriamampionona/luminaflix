"use client";

import { useEffect, useState } from "react";
import type { PlayerKind } from "@/components/player/providers";

type Status = "checking" | "available" | "unavailable" | "unknown";
type FrLang = "vf" | "vostfr";

interface FrAvailability {
  /**
   * checking → waiting for a player earlier in the order (VIDZY → HeiwaStream → Frembed);
   * available → one of them confirmed; unavailable → the three APIs answered "no";
   * unknown → no confirmation and at least one API gave no valid answer in time.
   */
  status: Status;
  /** French player that has the title, first in the order VIDZY → HeiwaStream → Frembed. */
  provider: "vidzy" | "heiwa" | "frembed" | null;
  /** VIDZY languages (only when VIDZY's API confirmed it has the title). */
  langs: FrLang[];
  /** VIDZY's API answer: true / false, or null (no valid answer / not answered yet). */
  vidzy: boolean | null;
  /** HeiwaStream's API answer and languages (each HeiwaStream server only for its confirmed language). */
  heiwa: boolean | null;
  heiwaLangs: FrLang[];
  /** HeiwaStream still being asked (its servers wait, greyed out). */
  heiwaPending: boolean;
  /** Frembed's API answers (by TMDB id; and by IMDb id for movies). Each Frembed server only when true. */
  frembed: boolean | null;
  frembedImdb: boolean | null;
  /** Frembed still being asked (its servers wait, greyed out). */
  frembedPending: boolean;
}

interface VidzyPart {
  vidzy: boolean | null;
  langs: FrLang[];
}
interface HeiwaPart {
  heiwa: boolean | null;
  langs: FrLang[];
}
interface FrembedPart {
  frembed: boolean | null;
  frembedImdb: boolean | null;
}

const bool = (v: unknown) => (v === true ? true : v === false ? false : null);
const OFF: FrAvailability = {
  status: "unknown",
  provider: null,
  langs: [],
  vidzy: null,
  heiwa: null,
  heiwaLangs: [],
  heiwaPending: false,
  frembed: null,
  frembedImdb: null,
  frembedPending: false,
};
const readLangs = (value: unknown): FrLang[] =>
  Array.isArray(value) ? value.filter((l): l is FrLang => l === "vf" || l === "vostfr") : [];

/** One live request (no cache, unique URL). */
async function ask<T>(url: string, read: (body: Record<string, unknown>) => T, fallback: T): Promise<T> {
  try {
    const res = await fetch(`${url}&_=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return fallback;
    return read((await res.json()) as Record<string, unknown>);
  } catch {
    return fallback;
  }
}

function combine(
  vidzy: VidzyPart | undefined,
  heiwa: HeiwaPart | undefined,
  frembed: FrembedPart | undefined,
  isMovie: boolean,
): FrAvailability {
  const v = vidzy?.vidzy ?? null;
  const h = heiwa?.heiwa ?? null;
  const f = frembed?.frembed ?? null;
  const fi = isMovie ? (frembed?.frembedImdb ?? null) : false;
  const base = {
    langs: v ? (vidzy?.langs ?? []) : [],
    vidzy: v,
    heiwa: h,
    heiwaLangs: h ? (heiwa?.langs ?? []) : [],
    heiwaPending: !heiwa,
    frembed: f,
    frembedImdb: isMovie ? fi : null,
    frembedPending: !frembed,
  };
  // Order VIDZY → HeiwaStream → Frembed: the first one that confirms plays,
  // without waiting for the ones after it.
  if (v === true) return { ...base, status: "available", provider: "vidzy" };
  if (!vidzy) return { ...base, status: "checking", provider: null };
  if (h === true) return { ...base, status: "available", provider: "heiwa" };
  if (!heiwa || !frembed) return { ...base, status: "checking", provider: null };
  if (f === true || fi === true) return { ...base, status: "available", provider: "frembed" };
  if (v === false && h === false && f === false && fi === false) return { ...base, status: "unavailable", provider: null };
  return { ...base, status: "unknown", provider: null };
}

/**
 * Which French player has this movie / episode: VIDZY, HeiwaStream and Frembed
 * are asked separately and at the same time (app/api/player/availability/vidzy,
 * …/heiwa and …/frembed), live, with no cache. The first in that order that
 * confirms is used as soon as the ones before it have answered.
 */
export function useFrembedAvailability({
  kind,
  mediaId,
  imdbId,
  season,
  episode,
  enabled,
  round = 0,
}: {
  kind: PlayerKind;
  mediaId: string;
  imdbId?: string;
  season?: number;
  episode?: number;
  enabled: boolean;
  /** Changing it asks the APIs again (fresh check). */
  round?: number;
}): FrAvailability {
  const params = new URLSearchParams({ kind, id: mediaId });
  if (imdbId) params.set("imdb", imdbId);
  if (kind !== "movie") {
    params.set("s", String(season ?? 1));
    params.set("e", String(episode ?? 1));
  }
  const query = params.toString();
  const key = `${query}#${round}`;
  const [parts, setParts] = useState<{ key: string; vidzy?: VidzyPart; heiwa?: HeiwaPart; frembed?: FrembedPart }>({
    key: "",
  });

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void ask<VidzyPart>(
      `/api/player/availability/vidzy?${query}`,
      (b) => ({ vidzy: bool(b.vidzy), langs: readLangs(b.langs) }),
      { vidzy: null, langs: [] },
    ).then((vidzy) => {
      if (active) setParts((prev) => ({ ...(prev.key === key ? prev : { key }), vidzy }));
    });
    void ask<HeiwaPart>(
      `/api/player/availability/heiwa?${query}`,
      (b) => ({ heiwa: bool(b.heiwa), langs: readLangs(b.langs) }),
      { heiwa: null, langs: [] },
    ).then((heiwa) => {
      if (active) setParts((prev) => ({ ...(prev.key === key ? prev : { key }), heiwa }));
    });
    void ask<FrembedPart>(
      `/api/player/availability/frembed?${query}`,
      (b) => ({ frembed: bool(b.frembed), frembedImdb: bool(b.frembedImdb) }),
      { frembed: null, frembedImdb: null },
    ).then((frembed) => {
      if (active) setParts((prev) => ({ ...(prev.key === key ? prev : { key }), frembed }));
    });
    return () => {
      active = false;
    };
  }, [query, key, enabled]);

  if (!enabled) return OFF;
  const current = parts.key === key ? parts : { key };
  return combine(current.vidzy, current.heiwa, current.frembed, kind === "movie");
}
