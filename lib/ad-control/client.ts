"use client";

import { useSyncExternalStore } from "react";
import { rememberAdmin } from "@/lib/admin-flag";
import { AD_UNITS, type AdUnit, DEFAULT_SMARTLINK, type EffectiveAds } from "./types";

/**
 * The server's answer for this visitor (GET /api/access-check), shared by
 * every ad component: which formats run, the Smartlink cycle, and the ad
 * blocker / VPN data. Asked once per page load (and again on sign-in / out).
 * If the server can't be reached, the formats stay on with the default cycle.
 */
interface AccessAnswer {
  disabled: boolean;
  exempt: "admin" | "ad-free" | "ads-off" | null;
  vpn: boolean;
  ads: EffectiveAds;
}

let answer: AccessAnswer | null = null;
let inflight: Promise<AccessAnswer | null> | null = null;
const listeners = new Set<() => void>();

const FALLBACK: AccessAnswer = {
  disabled: false,
  exempt: null,
  vpn: false,
  ads: {
    units: Object.fromEntries(AD_UNITS.map((u) => [u, true])) as Record<AdUnit, boolean>,
    smartlink: DEFAULT_SMARTLINK,
  },
};

/** Asks the server (once; `force` asks again, e.g. after signing in). */
export function loadAccess(force = false): Promise<AccessAnswer | null> {
  if (inflight && !force) return inflight;
  inflight = fetch("/api/access-check", { cache: "no-store" })
    .then((res) => (res.ok ? (res.json() as Promise<AccessAnswer>) : null))
    .catch(() => null)
    .then((data) => {
      const reached = !!data?.ads?.units;
      answer = reached ? data : FALLBACK;
      if (data?.exempt === "admin") rememberAdmin();
      listeners.forEach((l) => l());
      // null = the server couldn't be reached (the ad blocker check treats it apart).
      return reached ? data : null;
    });
  return inflight;
}

/** Is this format on for this visitor? null = not known yet. */
export const adUnitOn = (unit: AdUnit): boolean | null => (answer ? answer.ads.units[unit] : null);

/** Smartlink cycle (null = not known yet). */
export const smartlinkCycle = () => (answer ? answer.ads.smartlink : null);

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The answer, for components (null until it arrives). */
export function useAccess(): AccessAnswer | null {
  return useSyncExternalStore(
    subscribe,
    () => answer,
    () => null,
  );
}
