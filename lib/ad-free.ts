"use client";

import { useSyncExternalStore } from "react";

/**
 * Is this visitor ad-free right now? (browser side)
 *
 * The answer comes from the server (GET /api/referral/status: time left by the
 * server's clock). The countdown then runs on performance.now() — a monotonic
 * clock — so changing the device's date or time changes nothing; and when it
 * reaches 0 the server is asked again. Signed-out visitors always get ads.
 *
 * "unknown" = not decided yet (ads wait for it a moment, see components/ads/ad-scripts.tsx).
 */
type Status = "unknown" | "ads" | "adfree";

let status: Status = "unknown";
let remainingAtSample = 0;
let sampledAt = 0;
let expiryTimer: ReturnType<typeof setTimeout> | null = null;
let signedIn = false;
const listeners = new Set<() => void>();

function set(next: Status, remaining = 0) {
  status = next;
  remainingAtSample = remaining;
  sampledAt = typeof performance !== "undefined" ? performance.now() : 0;
  if (expiryTimer) clearTimeout(expiryTimer);
  // Ask the server again when the time is up (it decides, not this countdown).
  if (next === "adfree") expiryTimer = setTimeout(() => void refreshAdFree(signedIn), remaining + 1500);
  listeners.forEach((l) => l());
}

/** Milliseconds of ad-free time left (0 when ads are on). */
function adFreeRemainingMs() {
  if (status !== "adfree") return 0;
  return Math.max(0, remainingAtSample - (performance.now() - sampledAt));
}

export const isAdFreeNow = () => adFreeRemainingMs() > 0;

/** Server answer → state (also used right after "Use ad-free time"). */
export function applyAdFreeRemaining(ms: number) {
  set(ms > 0 ? "adfree" : "ads", ms);
}

export async function refreshAdFree(isSignedIn: boolean) {
  signedIn = isSignedIn;
  if (!isSignedIn) return set("ads");
  try {
    const res = await fetch("/api/referral/status", { cache: "no-store" });
    const data = (await res.json()) as { adFreeRemainingMs?: number };
    applyAdFreeRemaining(Number(data.adFreeRemainingMs) || 0);
  } catch {
    set("ads");
  }
}

/** Ads can't wait forever for the answer (sign-in service down, etc.). */
export function fallbackToAds() {
  if (status === "unknown") set("ads");
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useAdFreeStatus() {
  return useSyncExternalStore(
    subscribe,
    () => status,
    () => "unknown" as Status,
  );
}
