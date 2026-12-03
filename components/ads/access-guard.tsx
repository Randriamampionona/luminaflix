"use client";

import { useAuth } from "@clerk/nextjs";
import { Gift, RefreshCcw, ShieldAlert, ShieldOff, Wifi } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { rememberAdmin } from "@/lib/admin-flag";

const OVERLAY_ID = "lf-access-guard";
/** Pages that stay open: the way out (/referral, accounts) and the legal / help pages. */
const ALLOWED_PATHS = [
  "/referral",
  "/r/",
  "/sign-in",
  "/sign-up",
  "/bot-filter",
  "/launch",
  "/offline",
  "/privacy",
  "/terms",
  "/contact",
  "/help",
];
/** Search engines and link previews are never checked. */
const BOT_UA = /bot|crawl|spider|slurp|lighthouse|facebookexternalhit|whatsapp|telegram|discord|preview/i;
const GOOGLE_ADS = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js";

interface Detection {
  adblock: boolean;
  vpn: boolean;
}

/** A request the browser refuses (blocked by an extension / DNS filter) → false. */
const reachable = (url: string) =>
  fetch(url, { method: "HEAD", mode: "no-cors", cache: "no-store" }).then(
    () => true,
    () => false,
  );

/**
 * Ad blocker:
 * 1. a bait element with ad class names — hidden by the blockers' page filters
 *    (uBlock Origin, AdBlock, Adblock Plus, AdGuard, Brave…);
 * 2. Google's ad script — refused by their network filters (and DNS blockers).
 * A request that fails while our own server answers is a blocker, not a bad connection.
 */
async function detectAdblock(): Promise<boolean> {
  const bait = document.createElement("div");
  bait.className = "adsbox ad-banner ad-placement textads banner-ads pub_300x250 adsbygoogle";
  bait.setAttribute("aria-hidden", "true");
  bait.style.cssText = "position:absolute;left:-9999px;top:-9999px;width:2px;height:2px;pointer-events:none";
  bait.innerHTML = "&nbsp;";
  document.body.appendChild(bait);
  await new Promise((resolve) => setTimeout(resolve, 200));
  const style = window.getComputedStyle(bait);
  const hidden = !bait.isConnected || bait.offsetHeight === 0 || style.display === "none" || style.visibility === "hidden";
  bait.remove();
  if (hidden) return true;

  if (await reachable(GOOGLE_ADS)) return false;
  return reachable("/api/version");
}

async function checkAccess(): Promise<Detection | null> {
  const [access, adblock] = await Promise.all([
    fetch("/api/access-check", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ disabled?: boolean; exempt?: string | null; vpn?: boolean }>) : null))
      .catch(() => null),
    detectAdblock().catch(() => false),
  ]);
  // The server recognised the admin: no Smartlinks / pre-roll in this tab either.
  if (access?.exempt === "admin") rememberAdmin();
  if (access?.disabled || access?.exempt) return null;
  const vpn = access?.vpn === true;
  return adblock || vpn ? { adblock, vpn } : null;
}

/**
 * Whole app: with an ad blocker or a VPN, the page is covered by a message
 * asking to turn it off, with a way to remove the ads for free (/referral).
 * Never for the admin or a member with ad-free time running (decided by the
 * server), never on the pages in ALLOWED_PATHS, never for search engines.
 * Checked on every page load and again after signing in / out.
 */
export default function AccessGuard() {
  const t = useTranslations("access");
  const pathname = usePathname();
  const { userId } = useAuth();
  const [detected, setDetected] = useState<Detection | null>(null);
  /** The account the last check was made for (undefined = Clerk not loaded yet). */
  const checkedFor = useRef<string | null | undefined>(undefined);
  const started = useRef(false);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  // Checked right away (the server reads the session cookie), then again only
  // when the account really changes (sign in / sign out without a reload).
  useEffect(() => {
    const previous = checkedFor.current;
    if (userId !== undefined) checkedFor.current = userId;
    const accountChanged = previous !== undefined && userId !== undefined && previous !== userId;
    if (started.current && !accountChanged) return;
    started.current = true;
    if (BOT_UA.test(navigator.userAgent)) return;
    void checkAccess().then((result) => {
      if (mounted.current) setDetected(result);
    });
  }, [userId]);

  const allowedHere = ALLOWED_PATHS.some((path) => pathname === path || pathname.startsWith(path.endsWith("/") ? path : `${path}/`));
  const blocked = !!detected && !allowedHere;

  // While blocked: no scrolling behind, and removing the message by hand reloads the page.
  useEffect(() => {
    if (!blocked) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.querySelectorAll("video").forEach((video) => video.pause());
    const observer = new MutationObserver(() => {
      if (!document.getElementById(OVERLAY_ID)) window.location.reload();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      document.body.style.overflow = previousOverflow;
    };
  }, [blocked]);

  if (!blocked || !detected) return null;

  return (
    <div
      id={OVERLAY_ID}
      data-no-smartlink
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="lf-access-title"
      aria-describedby="lf-access-body"
      className="dark fixed inset-0 z-999999 flex items-center justify-center overflow-y-auto bg-[#060b18] p-5 text-center text-foreground"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(700px_420px_at_50%_30%,rgba(6,182,212,0.16),transparent_65%)]"
      />
      <div className="relative w-full max-w-md space-y-7 py-8 animate-in fade-in zoom-in-95 duration-500">
        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl border border-amber-500/40 bg-amber-500/10 shadow-[0_0_50px_rgba(245,158,11,0.18)]">
          <ShieldAlert className="h-10 w-10 text-amber-400" aria-hidden />
        </div>

        <div className="space-y-4">
          <h1 id="lf-access-title" className="text-2xl font-black tracking-tight text-white sm:text-3xl">
            {t("title")}
          </h1>
          <div className="flex flex-wrap justify-center gap-2">
            {detected.adblock && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-amber-300">
                <ShieldOff className="h-3.5 w-3.5" aria-hidden />
                {t("adblock")}
              </span>
            )}
            {detected.vpn && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-amber-300">
                <Wifi className="h-3.5 w-3.5" aria-hidden />
                {t("vpn")}
              </span>
            )}
          </div>
          <p id="lf-access-body" className="text-base leading-relaxed text-slate-300">
            {t("body")}
          </p>
        </div>

        <div className="space-y-3">
          <Link
            href="/referral"
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-cyan-500 py-4 text-xs font-black uppercase tracking-widest text-black shadow-[0_14px_40px_-12px_rgba(6,182,212,0.9)] transition-colors hover:bg-cyan-400 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-cyan-500/40"
          >
            <Gift className="h-4 w-4" aria-hidden />
            {t("removeAds")}
          </Link>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/5 py-3.5 text-xs font-black uppercase tracking-widest text-white transition-colors hover:border-cyan-500/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
          >
            <RefreshCcw className="h-4 w-4" aria-hidden />
            {t("retry")}
          </button>
        </div>

        <ul className="space-y-2 text-left text-xs leading-relaxed text-slate-400">
          {detected.adblock && <li>• {t("adblockHow")}</li>}
          {detected.vpn && <li>• {t("vpnHow")}</li>}
        </ul>
      </div>
    </div>
  );
}
