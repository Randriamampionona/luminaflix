"use client";

import { useSyncExternalStore } from "react";

/**
 * First-visit onboarding (components/onboarding/onboarding-wizard.tsx) and the
 * timing of the individual reminders that come after it (notifications,
 * account, install app).
 *
 * Saved in this browser (localStorage):
 *   - nothing           → first visit: the wizard opens
 *   - "open"            → the wizard was shown (tab closed half-way = seen)
 *   - "paused"          → the visitor left to create an account / sign in:
 *                         the wizard comes back at the next step afterwards
 *   - "done" / "skipped"→ finished, or "Skip"
 *   - "legacy"          → a visitor from before the wizard existed: no wizard
 *
 * The individual reminders never show while the wizard is pending or open, and
 * only REMINDER_DELAY_MS after it was closed — never on the first load.
 */
const KEY = "lf_onboarding_v1";
const EVENT = "lf:onboarding";

/** Individual reminders: not before 5 min after the wizard was closed or skipped… */
const REMINDER_DELAY_MS = 5 * 60 * 1000;
/** …and never in the first 30 s of a page (later visits). */
const PAGE_GRACE_MS = 30_000;

export type OnboardingStep = "notifications" | "account" | "install" | "genres";
export const ONBOARDING_STEPS: OnboardingStep[] = ["notifications", "account", "install", "genres"];

export interface OnboardingState {
  state: "open" | "paused" | "done" | "skipped" | "legacy";
  /** When this state was saved (ms). */
  at: number;
  /** "paused": the step to come back to. */
  resume?: OnboardingStep;
}

/** The wizard is on screen in this page right now. */
let openHere = false;
/** Fallback when storage is blocked (lasts for this page). */
let memory: OnboardingState | null = null;
/** Cached snapshot (useSyncExternalStore needs a stable object). */
let cachedRaw: string | null | undefined;
let cached: OnboardingState | null = null;
const LEGACY: OnboardingState = { state: "legacy", at: 0 };

function readOnboarding(): OnboardingState | null {
  let raw: string | null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    // Storage blocked: never force the wizard on every page.
    return memory ?? LEGACY;
  }
  if (raw === null) return memory;
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    try {
      const parsed = JSON.parse(raw) as OnboardingState;
      cached = parsed && typeof parsed.state === "string" ? parsed : LEGACY;
    } catch {
      cached = LEGACY;
    }
  }
  return cached;
}

export function writeOnboarding(next: OnboardingState) {
  memory = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // storage blocked: kept in memory for this page
  }
  window.dispatchEvent(new Event(EVENT));
}

/** The wizard opened / closed in this page (reminders wait while it's open). */
export function setOnboardingOpenHere(open: boolean) {
  openHere = open;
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

/** When the wizard was closed (ms), or null while it is still to come / open / paused. */
function closedAt(): number | null {
  const saved = readOnboarding();
  if (!saved) return null;
  if (saved.state === "paused" || (saved.state === "open" && openHere)) return null;
  return saved.at;
}

/** Saved onboarding state (undefined before hydration). */
export function useOnboarding(): OnboardingState | null | undefined {
  return useSyncExternalStore(subscribe, readOnboarding, () => undefined);
}

/** When the wizard was closed — null while reminders must wait (wizard to come, open or paused). */
export function useOnboardingClosedAt(): number | null {
  return useSyncExternalStore(subscribe, closedAt, () => null);
}

/**
 * How long a reminder must still wait (ms) given when the wizard was closed:
 * at least REMINDER_DELAY_MS after that, and never in the first seconds of a page.
 * Call it inside effects (it reads the clock).
 */
export function reminderWait(closed: number): number {
  const sinceClose = closed + REMINDER_DELAY_MS - Date.now();
  const pageGrace = PAGE_GRACE_MS - performance.now();
  return Math.max(0, sinceClose, pageGrace);
}
