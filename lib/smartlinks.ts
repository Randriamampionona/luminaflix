import type { SmartlinkCycleConfig } from "@/lib/ad-control/types";

/**
 * Monetag Smartlinks on the app's links and buttons.
 *
 * A "cycle" starts at the first eligible click: the first clicks of the cycle
 * open a Smartlink in a new tab (and do nothing else), the following clicks
 * work normally. When the cycle's time is up, the next click starts a new one.
 * The cycle comes from the server (/admin-ads-control, Firestore), default:
 *   clicks per cycle 2, 1, 2, 1… · first cycle 10 s, then +5 s per cycle
 *   (cycle 1: 2 clicks, 10 s · cycle 2: 1 click, 15 s · cycle 3: 2 clicks, 20 s …)
 * Only the click count of the running cycle lives in sessionStorage (per tab;
 * a new tab / visit starts over).
 * Each link or button always gets the same Smartlink (chosen from its target
 * or label), the 7 Smartlinks being spread across the app.
 */
const SMARTLINKS = [
  "https://uplcm.com/4/12199443",
  "https://uplcm.com/4/12199446",
  "https://uplcm.com/4/12199452",
  "https://uplcm.com/4/12199467",
  "https://uplcm.com/4/12199468",
  "https://uplcm.com/4/12199470",
  "https://uplcm.com/4/12199471",
  "https://uplcm.com/4/12444384",
] as const;

const STORAGE_KEY = "lf_smartlink_cycle";

interface Cycle {
  /** Smartlink clicks left in this cycle. */
  remaining: number;
  /** When the cycle ends (ms). */
  endsAt: number;
  /** Cycle number (0, 1, 2…), for the alternation. */
  round: number;
}

function read(): Cycle | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Cycle) : null;
  } catch {
    return null;
  }
}

function write(cycle: Cycle) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(cycle));
  } catch {
    // storage blocked: no Smartlinks rather than one on every click
  }
}

/** Should this click open a Smartlink? (Counts it if so.) */
export function takeSmartlinkClick(config: SmartlinkCycleConfig, now = Date.now()): boolean {
  let cycle = read();
  if (!cycle || now >= cycle.endsAt) {
    const round = cycle ? cycle.round + 1 : 0;
    const captures = config.captures.length ? config.captures : [0];
    cycle = {
      round,
      remaining: captures[round % captures.length],
      endsAt: now + (config.firstSec + round * config.stepSec) * 1000,
    };
  }
  if (cycle.remaining <= 0) {
    write(cycle);
    return false;
  }
  write({ ...cycle, remaining: cycle.remaining - 1 });
  // Storage unavailable → never capture (avoid capturing every click).
  return read() !== null;
}

/** Gives back a click when the Smartlink couldn't open (popup blocked). */
export function refundSmartlinkClick() {
  const cycle = read();
  if (cycle) write({ ...cycle, remaining: cycle.remaining + 1 });
}

/** The Smartlink assigned to a link / button (always the same for the same one). */
export function smartlinkFor(key: string) {
  let hash = 5381;
  for (let i = 0; i < key.length; i++) hash = ((hash << 5) + hash + key.charCodeAt(i)) | 0;
  return SMARTLINKS[Math.abs(hash) % SMARTLINKS.length];
}
