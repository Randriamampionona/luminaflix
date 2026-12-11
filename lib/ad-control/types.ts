/**
 * Ad control (/admin-ads-control): which ad formats run, for whom, until when,
 * and the Smartlink cycle. Shared by the server (stores and enforces it) and
 * the browser (only receives the result for its own visitor).
 */

/**
 * Every ad format of the app, by network. Monetag has one entry per tag
 * (In-Page Push, Vignette, Push, Onclick) so each can be turned off alone.
 */
const MONETAG_UNITS = ["monetagInPage", "monetagVignette", "monetagPush", "monetagOnclick"] as const;
export const AD_UNITS = [...MONETAG_UNITS, "smartlinks", "adsterra", "hilltopads", "adsense"] as const;
export type AdUnit = (typeof AD_UNITS)[number];
const isAdUnit = (value: unknown): value is AdUnit => AD_UNITS.includes(value as AdUnit);

/**
 * Settings saved before the Monetag split used one "monetag" entry (the old
 * Multi-Tag): it now stands for the 4 Monetag tags.
 */
const LEGACY_MONETAG = "monetag";
const expandUnits = (units: unknown[]): AdUnit[] => [
  ...new Set(units.flatMap((u) => (u === LEGACY_MONETAG ? [...MONETAG_UNITS] : isAdUnit(u) ? [u] : []))),
];

/** Brings a stored config up to date (old "monetag" → the 4 Monetag tags). */
export function upgradeConfig(config: AdControlConfig): AdControlConfig {
  const global = { ...config.global } as Record<string, AdOff | undefined>;
  const legacy = global[LEGACY_MONETAG];
  delete global[LEGACY_MONETAG];
  if (legacy) for (const unit of MONETAG_UNITS) global[unit] ??= legacy;
  return {
    ...config,
    global: global as AdControlConfig["global"],
    rules: config.rules.map((rule) => ({ ...rule, units: expandUnits(rule.units as unknown[]) })),
  };
}

export interface SmartlinkCycleConfig {
  /** Clicks opening a Smartlink in cycle 1, 2, 3… (then the list repeats). */
  captures: number[];
  /** Length of the first cycle (s). */
  firstSec: number;
  /** Added to each following cycle (s): 0 = every cycle lasts firstSec. */
  stepSec: number;
}

/** A format turned off: until a date (ms) or for good (null). */
export interface AdOff {
  until: number | null;
}

/** Formats turned off for some user ids / IP addresses. */
export interface AdRule {
  id: string;
  units: AdUnit[];
  userIds: string[];
  /** Exact IPs, or a prefix ending with "*" (e.g. 41.188.*). */
  ips: string[];
  until: number | null;
  note: string;
  createdAt: number;
}

export interface AdControlConfig {
  global: Partial<Record<AdUnit, AdOff>>;
  rules: AdRule[];
  smartlink: SmartlinkCycleConfig;
  updatedAt: number;
  updatedBy: string | null;
}

/** What one visitor gets (computed on the server). */
export interface EffectiveAds {
  units: Record<AdUnit, boolean>;
  smartlink: SmartlinkCycleConfig;
}

/** The behaviour the app had before this panel: 2, 1, 2, 1… clicks, 10 s then +5 s per cycle. */
export const DEFAULT_SMARTLINK: SmartlinkCycleConfig = { captures: [2, 1], firstSec: 10, stepSec: 5 };

export const defaultConfig = (): AdControlConfig => ({
  global: {},
  rules: [],
  smartlink: { ...DEFAULT_SMARTLINK, captures: [...DEFAULT_SMARTLINK.captures] },
  updatedAt: 0,
  updatedBy: null,
});

/** Is this "off" still running at `now`? */
export const isActiveOff = (off: AdOff | undefined | null, now: number) =>
  !!off && (off.until === null || off.until > now);

const LIMITS = { rules: 200, targets: 500, captures: 6, maxCaptures: 5, maxFirst: 3600, maxStep: 600, note: 120 };
const USER_ID = /^user_[A-Za-z0-9]{10,40}$/;
const IPV4 = /^(\d{1,3}\.){0,3}\d{1,3}(\.\*|\*)?$|^(\d{1,3}\.){1,3}\*$/;
const IPV6 = /^[0-9a-f:]{2,39}\*?$/i;

export const normalizeIp = (ip: string) => ip.trim().replace(/^::ffff:/i, "").toLowerCase();
export const isUserIdTarget = (value: string) => USER_ID.test(value.trim());
export const isIpTarget = (value: string) => {
  const v = normalizeIp(value);
  if (!v || v === "*") return false;
  if (v.includes(":")) return IPV6.test(v);
  if (!IPV4.test(v)) return false;
  return v
    .replace(/\*$/, "")
    .split(".")
    .filter(Boolean)
    .every((part) => Number(part) <= 255);
};

const int = (value: unknown, min: number, max: number) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};
const until = (value: unknown, now: number): number | null | undefined => {
  if (value === null) return null;
  const n = Number(value);
  return Number.isFinite(n) && n > now && n < now + 5 * 365 * 86_400_000 ? Math.round(n) : undefined;
};

/**
 * Checks what the admin panel sends. Returns the clean config, or an error
 * code. Rules / "off" that already ended are dropped (they no longer do anything).
 */
export function validateConfig(input: unknown, now = Date.now()): { ok: true; config: AdControlConfig } | { ok: false; error: string } {
  const body = input as Partial<AdControlConfig> | null;
  if (!body || typeof body !== "object") return { ok: false, error: "INVALID" };

  const global: AdControlConfig["global"] = {};
  const legacyGlobal = (body.global ?? {}) as Record<string, AdOff | undefined>;
  const entries = Object.entries(legacyGlobal).flatMap(([unit, off]) =>
    unit === LEGACY_MONETAG ? MONETAG_UNITS.map((u) => [u, legacyGlobal[u] ?? off] as const) : [[unit, off] as const],
  );
  for (const [unit, off] of entries) {
    if (!isAdUnit(unit) || !off) continue;
    if (off.until === null) global[unit] = { until: null };
    else if (Number(off.until) <= now) continue; // already back on
    else {
      const u = until(off.until, now);
      if (u === undefined) return { ok: false, error: "BAD_DATE" };
      global[unit] = { until: u };
    }
  }

  const rawRules = Array.isArray(body.rules) ? body.rules : [];
  if (rawRules.length > LIMITS.rules) return { ok: false, error: "TOO_MANY_RULES" };
  const rules: AdRule[] = [];
  for (const raw of rawRules) {
    if (!raw || typeof raw !== "object") return { ok: false, error: "INVALID" };
    if (raw.until !== null && Number(raw.until) <= now) continue; // ended
    const units = expandUnits(raw.units ?? []);
    const userIds = [...new Set((raw.userIds ?? []).map((v) => String(v).trim()).filter(Boolean))];
    const ips = [...new Set((raw.ips ?? []).map((v) => normalizeIp(String(v))).filter(Boolean))];
    if (units.length === 0) return { ok: false, error: "RULE_NO_UNIT" };
    if (userIds.length + ips.length === 0) return { ok: false, error: "RULE_NO_TARGET" };
    if (userIds.length + ips.length > LIMITS.targets) return { ok: false, error: "TOO_MANY_TARGETS" };
    if (!userIds.every(isUserIdTarget) || !ips.every(isIpTarget)) return { ok: false, error: "BAD_TARGET" };
    const u = raw.until === null ? null : until(raw.until, now);
    if (u === undefined) return { ok: false, error: "BAD_DATE" };
    rules.push({
      id: /^[a-z0-9-]{4,40}$/i.test(String(raw.id)) ? String(raw.id) : `r-${now.toString(36)}-${rules.length}`,
      units,
      userIds,
      ips,
      until: u,
      note: String(raw.note ?? "").slice(0, LIMITS.note),
      createdAt: Number(raw.createdAt) > 0 ? Number(raw.createdAt) : now,
    });
  }

  const s = body.smartlink;
  const captures = Array.isArray(s?.captures) ? s.captures.map((c) => int(c, 0, LIMITS.maxCaptures)) : [];
  const firstSec = int(s?.firstSec, 1, LIMITS.maxFirst);
  const stepSec = int(s?.stepSec, 0, LIMITS.maxStep);
  if (captures.length === 0 || captures.length > LIMITS.captures || captures.some((c) => c === null))
    return { ok: false, error: "BAD_CAPTURES" };
  if (firstSec === null || stepSec === null) return { ok: false, error: "BAD_DURATION" };

  return {
    ok: true,
    config: {
      global,
      rules,
      smartlink: { captures: captures as number[], firstSec, stepSec },
      updatedAt: now,
      updatedBy: null,
    },
  };
}

/** Formats on/off for one visitor. */
export function effectiveUnits(
  config: AdControlConfig,
  visitor: { userId: string | null; ip: string | null },
  now = Date.now(),
): Record<AdUnit, boolean> {
  const ip = visitor.ip ? normalizeIp(visitor.ip) : null;
  const matchesIp = (target: string) => !!ip && (target.endsWith("*") ? ip.startsWith(target.slice(0, -1)) : ip === target);
  const units = Object.fromEntries(AD_UNITS.map((u) => [u, !isActiveOff(config.global[u], now)])) as Record<AdUnit, boolean>;
  for (const rule of config.rules) {
    if (!isActiveOff(rule, now)) continue;
    const hit = (!!visitor.userId && rule.userIds.includes(visitor.userId)) || rule.ips.some(matchesIp);
    if (hit) rule.units.forEach((u) => (units[u] = false));
  }
  return units;
}

export const allOff = (): Record<AdUnit, boolean> =>
  Object.fromEntries(AD_UNITS.map((u) => [u, false])) as Record<AdUnit, boolean>;
