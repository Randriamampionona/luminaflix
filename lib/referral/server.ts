import "server-only";
import { createHash, randomInt } from "node:crypto";
import { getDb, logFirebaseError } from "@/lib/firebase-admin";

/**
 * Referral & ad-free rewards — everything decided here, on the server, with the
 * server's clock (nothing the browser says about time or credits is trusted).
 *
 *   REFERRAL_ACCOUNTS/{userId}   code, banked minutes, adFreeUntil, gift cooldowns, counters
 *   REFERRAL_CODES/{code}        → userId
 *   REFERRAL_SEEN/{code}_{key}   one per visitor already counted for a code (IP hash / visitor id)
 *   REFERRAL_VISITS/{auto}       every unique visit (credited, locked or over the daily cap) — analytics
 *   REFERRAL_EVENTS/{auto}       gifts claimed and ad-free time activated — analytics
 */
const MINUTES_PER_VISIT = 15;
const DAILY_GIFT_MINUTES = 60;
const WEEKLY_GIFT_MINUTES = 12 * 60;
const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7 * DAY;
/** At most this many credited visits per referrer per day (anti-farming). */
const DAILY_CAP = 40;
const SALT = process.env.REFERRAL_SALT || process.env.CLERK_SECRET_KEY || "luminaflix";

const ACCOUNTS = "REFERRAL_ACCOUNTS";
const CODES = "REFERRAL_CODES";
const SEEN = "REFERRAL_SEEN";
const VISITS = "REFERRAL_VISITS";
const EVENTS = "REFERRAL_EVENTS";

interface ReferralAccount {
  userId: string;
  code: string;
  name: string;
  bankedMinutes: number;
  /** Server time (ms) when the running ad-free period ends (0 = none). */
  adFreeUntil: number;
  lastDailyAt: number;
  lastWeeklyAt: number;
  /** Unique visits: total, credited with minutes, received while ad-free was running, over the daily cap. */
  visits: number;
  credited: number;
  locked: number;
  capped: number;
  minutesEarned: number;
  capDay: string;
  capCount: number;
  /** Owner's last IP (hashed): their own visits never count. */
  ownerIp: string;
  createdAt: number;
}

/** Day key (YYYY-MM-DD) in the analytics time zone, so periods match the rest of /analytics. */
const dayOf = (ms: number) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: process.env.ANALYTICS_TIME_ZONE || "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(ms));
const hashKey = (value: string) => createHash("sha256").update(`${SALT}:${value}`).digest("hex").slice(0, 32);
export const isReferralCode = (code: string) => /^[A-HJ-NP-Z2-9]{8}$/.test(code);

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I
const newCode = () => Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

/** The member's account (created with a unique code the first time). */
export async function getOrCreateAccount(userId: string, name: string, ipHash?: string): Promise<ReferralAccount> {
  const db = getDb();
  const ref = db.collection(ACCOUNTS).doc(userId);
  const snap = await ref.get();
  if (snap.exists) {
    const account = snap.data() as ReferralAccount;
    const patch: Partial<ReferralAccount> = {};
    if (ipHash && account.ownerIp !== ipHash) patch.ownerIp = ipHash;
    if (name && account.name !== name) patch.name = name;
    if (Object.keys(patch).length) await ref.update(patch);
    return { ...account, ...patch };
  }
  let code = newCode();
  for (let i = 0; i < 8 && (await db.collection(CODES).doc(code).get()).exists; i++) code = newCode();
  const account: ReferralAccount = {
    userId,
    code,
    name: name || "Membre",
    bankedMinutes: 0,
    adFreeUntil: 0,
    lastDailyAt: 0,
    lastWeeklyAt: 0,
    visits: 0,
    credited: 0,
    locked: 0,
    capped: 0,
    minutesEarned: 0,
    capDay: "",
    capCount: 0,
    ownerIp: ipHash ?? "",
    createdAt: Date.now(),
  };
  const batch = db.batch();
  batch.set(ref, account);
  batch.set(db.collection(CODES).doc(code), { userId });
  await batch.commit();
  return account;
}

/** Only what the ads need: when the member's ad-free time ends (server clock). */
export async function getAdFreeUntil(userId: string) {
  try {
    const snap = await getDb().collection(ACCOUNTS).doc(userId).get();
    return (snap.data()?.adFreeUntil as number | undefined) ?? 0;
  } catch (error) {
    logFirebaseError("referral", error);
    return 0;
  }
}

type VisitResult = "credited" | "locked" | "capped" | "duplicate" | "self" | "invalid";

/**
 * A visitor arrived through `code`. Counts once per visitor per code (by IP hash
 * and by visitor id), never for the owner, at most DAILY_CAP credited per day,
 * and gives no minutes while the owner's ad-free time is running.
 */
export async function recordVisit({
  code,
  ipHash,
  visitorId,
  visitorUserId,
}: {
  code: string;
  ipHash: string | null;
  visitorId: string;
  visitorUserId: string | null;
}): Promise<VisitResult> {
  if (!isReferralCode(code)) return "invalid";
  const db = getDb();
  const owner = (await db.collection(CODES).doc(code).get()).data()?.userId as string | undefined;
  if (!owner) return "invalid";
  if (visitorUserId === owner) return "self";

  const seenKeys = [`${code}_v${visitorId}`, ...(ipHash ? [`${code}_i${ipHash}`] : [])];
  const now = Date.now();
  const today = dayOf(now);

  return db.runTransaction(async (tx) => {
    const accountRef = db.collection(ACCOUNTS).doc(owner);
    const [accountSnap, ...seenSnaps] = await Promise.all([
      tx.get(accountRef),
      ...seenKeys.map((key) => tx.get(db.collection(SEEN).doc(key))),
    ]);
    const account = accountSnap.data() as ReferralAccount | undefined;
    if (!account) return "invalid";
    if (ipHash && account.ownerIp === ipHash) return "self";
    if (seenSnaps.some((s) => s.exists)) return "duplicate";

    const capCount = account.capDay === today ? account.capCount : 0;
    const result: VisitResult = account.adFreeUntil > now ? "locked" : capCount >= DAILY_CAP ? "capped" : "credited";
    const patch: Partial<ReferralAccount> = { visits: (account.visits ?? 0) + 1 };
    if (result === "credited") {
      patch.bankedMinutes = (account.bankedMinutes ?? 0) + MINUTES_PER_VISIT;
      patch.credited = (account.credited ?? 0) + 1;
      patch.minutesEarned = (account.minutesEarned ?? 0) + MINUTES_PER_VISIT;
      patch.capDay = today;
      patch.capCount = capCount + 1;
    } else if (result === "locked") patch.locked = (account.locked ?? 0) + 1;
    else patch.capped = (account.capped ?? 0) + 1;

    tx.update(accountRef, patch);
    for (const key of seenKeys) tx.set(db.collection(SEEN).doc(key), { code, at: now });
    tx.set(db.collection(VISITS).doc(), { code, userId: owner, result, at: now, day: today });
    return result;
  });
}

type ActionResult =
  | { ok: true; account: ReferralAccount }
  | { ok: false; error: "NOTHING_BANKED" | "COOLDOWN" | "NO_ACCOUNT"; nextAt?: number };

/** "Use ad-free time": all banked minutes start now (or extend a running period). */
export async function activateAdFree(userId: string): Promise<ActionResult> {
  const db = getDb();
  const ref = db.collection(ACCOUNTS).doc(userId);
  return db.runTransaction(async (tx) => {
    const account = (await tx.get(ref)).data() as ReferralAccount | undefined;
    if (!account) return { ok: false, error: "NO_ACCOUNT" };
    if (!account.bankedMinutes) return { ok: false, error: "NOTHING_BANKED" };
    const now = Date.now();
    const adFreeUntil = Math.max(now, account.adFreeUntil || 0) + account.bankedMinutes * 60_000;
    tx.update(ref, { adFreeUntil, bankedMinutes: 0 });
    tx.set(db.collection(EVENTS).doc(), {
      userId,
      kind: "activate",
      minutes: account.bankedMinutes,
      at: now,
      day: dayOf(now),
    });
    return { ok: true, account: { ...account, adFreeUntil, bankedMinutes: 0 } };
  });
}

/** Daily (1 h, every 24 h) or weekly (12 h, every 7 days) gift, added to the bank. */
export async function claimGift(userId: string, kind: "daily" | "weekly"): Promise<ActionResult> {
  const db = getDb();
  const ref = db.collection(ACCOUNTS).doc(userId);
  return db.runTransaction(async (tx) => {
    const account = (await tx.get(ref)).data() as ReferralAccount | undefined;
    if (!account) return { ok: false, error: "NO_ACCOUNT" };
    const now = Date.now();
    const last = kind === "daily" ? account.lastDailyAt : account.lastWeeklyAt;
    const every = kind === "daily" ? DAY : WEEK;
    if (last && now - last < every) return { ok: false, error: "COOLDOWN", nextAt: last + every };
    const minutes = kind === "daily" ? DAILY_GIFT_MINUTES : WEEKLY_GIFT_MINUTES;
    const patch: Partial<ReferralAccount> =
      kind === "daily"
        ? { lastDailyAt: now, bankedMinutes: (account.bankedMinutes ?? 0) + minutes }
        : { lastWeeklyAt: now, bankedMinutes: (account.bankedMinutes ?? 0) + minutes };
    tx.update(ref, patch);
    tx.set(db.collection(EVENTS).doc(), { userId, kind, minutes, at: now, day: dayOf(now) });
    return { ok: true, account: { ...account, ...patch } };
  });
}

/**
 * Floating gift button: which gifts are ready (0 = now), what is banked and
 * how long ads are already off — read only (no account is created here).
 */
export async function getGiftState(userId: string) {
  const now = Date.now();
  const account = (await getDb().collection(ACCOUNTS).doc(userId).get()).data() as ReferralAccount | undefined;
  return {
    dailyInMs: Math.max(0, (account?.lastDailyAt || 0) + DAY - now),
    weeklyInMs: Math.max(0, (account?.lastWeeklyAt || 0) + WEEK - now),
    bankedMinutes: account?.bankedMinutes ?? 0,
    adFreeRemainingMs: Math.max(0, (account?.adFreeUntil || 0) - now),
  };
}
export type GiftState = Awaited<ReturnType<typeof getGiftState>>;

/** What the member's dashboard shows (times are server times; `now` lets the browser count down). */
export function dashboardOf(account: ReferralAccount) {
  const now = Date.now();
  return {
    code: account.code,
    bankedMinutes: account.bankedMinutes,
    adFreeRemainingMs: Math.max(0, account.adFreeUntil - now),
    dailyInMs: Math.max(0, (account.lastDailyAt || 0) + DAY - now),
    weeklyInMs: Math.max(0, (account.lastWeeklyAt || 0) + WEEK - now),
    visits: account.visits ?? 0,
    credited: account.credited ?? 0,
    locked: account.locked ?? 0,
    capped: account.capped ?? 0,
    minutesEarned: account.minutesEarned ?? 0,
  };
}
export type ReferralDashboard = ReturnType<typeof dashboardOf>;

/** Admin analytics for a period (days YYYY-MM-DD, inclusive). */
export async function getReferralStats(fromDay: string, toDay: string) {
  try {
    const db = getDb();
    const [visitsSnap, eventsSnap, accountsSnap] = await Promise.all([
      db.collection(VISITS).where("day", ">=", fromDay).where("day", "<=", toDay).limit(20000).get(),
      db.collection(EVENTS).where("day", ">=", fromDay).where("day", "<=", toDay).limit(20000).get(),
      db.collection(ACCOUNTS).limit(2000).get(),
    ]);
    const visits = visitsSnap.docs.map((d) => d.data() as { userId: string; result: VisitResult; day: string });
    const events = eventsSnap.docs.map((d) => d.data() as { kind: string; minutes: number });
    const accounts = accountsSnap.docs.map((d) => d.data() as ReferralAccount);
    const now = Date.now();
    const byDay = new Map<string, { day: string; clicks: number; visitors: number }>();
    const byUser = new Map<string, { visits: number; credited: number }>();
    for (const v of visits) {
      const day = byDay.get(v.day) ?? { day: v.day, clicks: 0, visitors: 0 };
      day.clicks += 1;
      if (v.result === "credited") day.visitors += 1;
      byDay.set(v.day, day);
      const user = byUser.get(v.userId) ?? { visits: 0, credited: 0 };
      user.visits += 1;
      if (v.result === "credited") user.credited += 1;
      byUser.set(v.userId, user);
    }
    const names = new Map(accounts.map((a) => [a.userId, a]));
    const sum = (kind: string) => events.filter((e) => e.kind === kind);
    return {
      visits: visits.length,
      credited: visits.filter((v) => v.result === "credited").length,
      locked: visits.filter((v) => v.result === "locked").length,
      capped: visits.filter((v) => v.result === "capped").length,
      minutesEarned: visits.filter((v) => v.result === "credited").length * MINUTES_PER_VISIT,
      dailyGifts: sum("daily").length,
      weeklyGifts: sum("weekly").length,
      activations: sum("activate").length,
      minutesActivated: sum("activate").reduce((total, e) => total + (e.minutes ?? 0), 0),
      members: accounts.length,
      adFreeNow: accounts.filter((a) => a.adFreeUntil > now).length,
      perDay: [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day)),
      top: [...byUser.entries()]
        .map(([userId, s]) => ({
          userId,
          name: names.get(userId)?.name ?? userId,
          code: names.get(userId)?.code ?? "",
          ...s,
          active: (names.get(userId)?.adFreeUntil ?? 0) > now,
        }))
        .sort((a, b) => b.visits - a.visits)
        .slice(0, 15),
    };
  } catch (error) {
    logFirebaseError("referral", error);
    return null;
  }
}
export type ReferralStats = NonNullable<Awaited<ReturnType<typeof getReferralStats>>>;

/** First IP of the request, hashed (raw IPs are never stored). */
export function ipHashOf(headers: Headers) {
  const ip =
    headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    headers.get("x-real-ip")?.trim() ||
    headers.get("cf-connecting-ip");
  return ip ? hashKey(`ip:${ip}`) : null;
}
