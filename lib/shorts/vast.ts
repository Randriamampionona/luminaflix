"use client";

/**
 * A small VAST 3.0 client for the video ads of Lumina Shorts (HilltopAds).
 * The feed plays the ad's MP4 in its own <video>, so its "Learn more" button
 * can open the advertiser's page exactly like a click on the ad (click
 * tracking + click-through) — which an IMA-rendered ad doesn't allow.
 *
 * Supports Wrapper chains (up to 5), InLine linear creatives with progressive
 * MP4 / WebM files, impressions, the standard tracking events (start,
 * quartiles, complete, mute / unmute, pause / resume, skip), click tracking,
 * skip offsets and error pixels. VPAID-only ads are ignored.
 */
const SHORTS_VAST_URL =
  process.env.NEXT_PUBLIC_SHORTS_VAST_URL ||
  process.env.NEXT_PUBLIC_PREROLL_VAST_URL ||
  "https://nautical-hand.com/d/mhFazId.GcNSvTZJGDUW/keXmT9qutZKUwlbkbPhTBcS2/M/z/Q/3DNxD/E/tONnz/YgzGNADbcR0ONWShZqs/anWx1vpud_Db0/xD";

export type VastEvent =
  | "start"
  | "firstQuartile"
  | "midpoint"
  | "thirdQuartile"
  | "complete"
  | "mute"
  | "unmute"
  | "pause"
  | "resume"
  | "skip"
  | "creativeView";

export interface VastAd {
  mediaUrl: string;
  /** Seconds (from <Duration>, the video's own duration wins once known). */
  duration: number;
  clickThrough: string | null;
  clickTracking: string[];
  impressions: string[];
  tracking: Partial<Record<VastEvent, string[]>>;
  errors: string[];
  /** Seconds after which the ad may be skipped (null = not set). */
  skipOffset: number | null;
  title: string | null;
}

const MAX_WRAPPERS = 5;
const TIMEOUT_MS = 8000;

const text = (el: Element | null | undefined) => el?.textContent?.trim() || null;
const all = (root: Element | Document, selector: string) =>
  [...root.querySelectorAll(selector)].map((e) => text(e)).filter((u): u is string => !!u);

function seconds(value: string | null): number | null {
  if (!value) return null;
  const match = value.trim().match(/^(\d+):(\d+):(\d+(?:\.\d+)?)$/);
  return match ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) : null;
}

/** VAST macros (cache buster, timestamp, error code). */
function fillMacros(url: string, extra: Record<string, string> = {}) {
  const values: Record<string, string> = {
    CACHEBUSTING: String(Math.floor(10_000_000 + Math.random() * 89_999_999)),
    TIMESTAMP: encodeURIComponent(new Date().toISOString()),
    ...extra,
  };
  return url.replace(/\[([A-Z_]+)\]|%%([A-Z_]+)%%/g, (whole, a, b) => values[a || b] ?? whole);
}

/** Fires tracking pixels (fire-and-forget). */
export function ping(urls: string[] | undefined, extra?: Record<string, string>) {
  for (const url of urls ?? []) {
    try {
      const img = new Image();
      img.referrerPolicy = "no-referrer-when-downgrade";
      img.src = fillMacros(url, extra);
    } catch {
      // ignore
    }
  }
}

async function fetchXml(url: string): Promise<Document | null> {
  const attempt = async (credentials: RequestCredentials) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(fillMacros(url), { credentials, signal: controller.signal, cache: "no-store" });
      if (!res.ok) return null;
      const doc = new DOMParser().parseFromString(await res.text(), "text/xml");
      return doc.querySelector("parsererror") ? null : doc;
    } finally {
      clearTimeout(timer);
    }
  };
  // With cookies first (ad servers use them), then without (servers answering CORS "*").
  return (await attempt("include").catch(() => null)) ?? (await attempt("omit").catch(() => null));
}

function pickMedia(linear: Element): string | null {
  const files = [...linear.querySelectorAll("MediaFiles > MediaFile")]
    .map((f) => ({
      url: text(f),
      type: (f.getAttribute("type") || "").toLowerCase(),
      delivery: (f.getAttribute("delivery") || "progressive").toLowerCase(),
      height: Number(f.getAttribute("height")) || 0,
      api: (f.getAttribute("apiFramework") || "").toLowerCase(),
    }))
    .filter((f) => f.url && f.delivery === "progressive" && f.api !== "vpaid");
  const video = document.createElement("video");
  const playable = files.filter((f) => (f.type === "video/mp4" || f.type === "video/webm") && video.canPlayType(f.type) !== "");
  if (!playable.length) return null;
  // Closest to 720p, MP4 first.
  playable.sort((a, b) => Math.abs(a.height - 720) - Math.abs(b.height - 720) || Number(b.type === "video/mp4") - Number(a.type === "video/mp4"));
  return playable[0].url;
}

/**
 * Loads an ad from a VAST tag (following wrappers). null = no ad (empty
 * answer, no playable file, network / CORS error, timeout).
 */
export async function loadVastAd(tag: string = SHORTS_VAST_URL): Promise<VastAd | null> {
  const collected: Omit<VastAd, "mediaUrl" | "duration" | "clickThrough" | "skipOffset" | "title"> = {
    clickTracking: [],
    impressions: [],
    tracking: {},
    errors: [],
  };
  let url: string | null = tag;
  for (let depth = 0; url && depth <= MAX_WRAPPERS; depth++) {
    const doc = await fetchXml(url);
    const ad = doc?.querySelector("VAST > Ad");
    if (!doc || !ad) {
      ping(collected.errors, { ERRORCODE: "303" });
      return null;
    }
    const node = ad.querySelector(":scope > Wrapper, :scope > InLine");
    if (!node) return null;
    collected.impressions.push(...all(node, ":scope > Impression"));
    collected.errors.push(...all(node, ":scope > Error"));
    const linear = node.querySelector("Creatives > Creative > Linear");
    if (linear) {
      collected.clickTracking.push(...all(linear, "VideoClicks > ClickTracking"));
      for (const t of linear.querySelectorAll("TrackingEvents > Tracking")) {
        const event = t.getAttribute("event") as VastEvent | null;
        const value = text(t);
        if (event && value) (collected.tracking[event] ??= []).push(value);
      }
    }
    if (node.tagName === "Wrapper") {
      url = text(node.querySelector("VASTAdTagURI"));
      continue;
    }
    if (!linear) return null;
    const mediaUrl = pickMedia(linear);
    if (!mediaUrl) {
      ping(collected.errors, { ERRORCODE: "403" });
      return null;
    }
    const skip = linear.getAttribute("skipoffset");
    const duration = seconds(text(linear.querySelector("Duration"))) ?? 0;
    return {
      ...collected,
      mediaUrl,
      duration,
      clickThrough: text(linear.querySelector("VideoClicks > ClickThrough")),
      skipOffset: skip?.endsWith("%") ? (duration * Number(skip.slice(0, -1))) / 100 : seconds(skip),
      title: text(node.querySelector(":scope > AdTitle")),
    };
  }
  return null;
}
