"use client";

import {
  Clapperboard,
  Drama,
  Ghost,
  Heart,
  Laugh,
  Mountain,
  Palette,
  Rocket,
  ScanEye,
  Swords,
  Users,
  WandSparkles,
  type LucideIcon,
} from "lucide-react";
import { useSyncExternalStore } from "react";

/**
 * Favourite genres picked in the onboarding (last step). Kept in this browser;
 * the home page shows a "For you" row from them (components/home/for-you-row.tsx).
 * Ids are TMDB movie genre ids; labels live in locales → onboarding.genres.list.
 */
export const GENRE_CHOICES: { id: number; icon: LucideIcon }[] = [
  { id: 28, icon: Swords }, // Action
  { id: 35, icon: Laugh }, // Comedy
  { id: 27, icon: Ghost }, // Horror
  { id: 10749, icon: Heart }, // Romance
  { id: 878, icon: Rocket }, // Science fiction
  { id: 16, icon: Palette }, // Animation
  { id: 53, icon: ScanEye }, // Thriller
  { id: 18, icon: Drama }, // Drama
  { id: 12, icon: Mountain }, // Adventure
  { id: 14, icon: WandSparkles }, // Fantasy
  { id: 10751, icon: Users }, // Family
  { id: 99, icon: Clapperboard }, // Documentary
];

const KEY = "lf_fav_genres";
const EVENT = "lf:fav-genres";
const EMPTY: number[] = [];
const VALID = new Set(GENRE_CHOICES.map((g) => g.id));

let cachedRaw: string | null = null;
let cached: number[] = EMPTY;

export function readFavoriteGenres(): number[] {
  let raw: string | null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return EMPTY;
  }
  if (raw === cachedRaw) return cached;
  cachedRaw = raw;
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    cached = Array.isArray(parsed) ? parsed.filter((id): id is number => VALID.has(id as number)) : EMPTY;
  } catch {
    cached = EMPTY;
  }
  return cached;
}

export function saveFavoriteGenres(ids: number[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids.filter((id) => VALID.has(id))));
  } catch {
    // storage blocked: no "For you" row
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useFavoriteGenres(): number[] {
  return useSyncExternalStore(subscribe, readFavoriteGenres, () => EMPTY);
}
