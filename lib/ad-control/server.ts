import "server-only";
import { revalidateTag, unstable_cache } from "next/cache";
import { getDb, logFirebaseError } from "@/lib/firebase-admin";
import { type AdControlConfig, AD_UNITS, defaultConfig, isActiveOff, upgradeConfig } from "./types";

/**
 * Ad control, stored in Firestore:
 *   AD_CONTROL/config — the settings (global switches, targeted rules, Smartlink cycle)
 *   AD_CONTROL_LOG/*   — one entry per "Apply" / "Reset" (who, when, summary)
 * Read through a short cache (every page view asks for it); saving expires the
 * cache at once. "Until" dates are checked at each request, so formats come
 * back by themselves at the chosen time — no scheduled job needed.
 */
const COLLECTION = "AD_CONTROL";
const DOC = "config";
const LOG = "AD_CONTROL_LOG";
const TAG = "ad-control";

async function readFromDb(): Promise<AdControlConfig> {
  const data = (await getDb().collection(COLLECTION).doc(DOC).get()).data() as Partial<AdControlConfig> | undefined;
  const base = defaultConfig();
  if (!data) return base;
  return upgradeConfig({
    global: data.global ?? {},
    rules: Array.isArray(data.rules) ? data.rules : [],
    smartlink: data.smartlink?.captures?.length ? data.smartlink : base.smartlink,
    updatedAt: data.updatedAt ?? 0,
    updatedBy: data.updatedBy ?? null,
  });
}

/** Current settings (cached 30 s; falls back to the defaults if Firestore can't be read). */
export async function readAdControl(): Promise<AdControlConfig> {
  try {
    return await unstable_cache(readFromDb, ["ad-control-v1"], { revalidate: 30, tags: [TAG] })();
  } catch (error) {
    logFirebaseError("ad-control read", error);
    return defaultConfig();
  }
}

/** Fresh read for the admin panel (no cache). */
export const readAdControlFresh = readFromDb;

function summary(config: AdControlConfig, now: number) {
  const off = AD_UNITS.filter((u) => isActiveOff(config.global[u], now));
  return {
    globalOff: off,
    rules: config.rules.length,
    smartlink: config.smartlink,
  };
}

/** "Apply changes" / "Reset to default": saves, logs, and expires the cache. */
export async function saveAdControl(config: AdControlConfig, adminId: string, action: "apply" | "reset") {
  const now = Date.now();
  const saved: AdControlConfig = { ...config, updatedAt: now, updatedBy: adminId };
  const db = getDb();
  const batch = db.batch();
  batch.set(db.collection(COLLECTION).doc(DOC), saved);
  batch.set(db.collection(LOG).doc(), { action, by: adminId, at: now, ...summary(saved, now) });
  await batch.commit();
  revalidateTag(TAG, { expire: 0 });
  return saved;
}

export interface AdControlLogEntry {
  action: "apply" | "reset";
  at: number;
  by: string;
  globalOff: string[];
  rules: number;
  smartlink: AdControlConfig["smartlink"];
}

/** Last changes, newest first (admin panel). */
export async function readAdControlLog(limit = 8): Promise<AdControlLogEntry[]> {
  try {
    const snap = await getDb().collection(LOG).orderBy("at", "desc").limit(limit).get();
    return snap.docs.map((d) => d.data() as AdControlLogEntry);
  } catch (error) {
    logFirebaseError("ad-control log", error);
    return [];
  }
}
