"use client";

import { useAuth } from "@clerk/nextjs";
import { ArrowRight, Check, Clock, Gift, Loader2, LogIn, Sparkles, UserPlus, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import SignInLink from "@/components/auth/sign-in-link";
import { useAccess } from "@/lib/ad-control/client";
import { isRememberedAdmin } from "@/lib/admin-flag";
import { applyAdFreeRemaining, useAdFreeStatus } from "@/lib/ad-free";
import { cn } from "@/lib/utils";

/** Pages without the button (the gifts page itself, accounts, checks, admin). */
const HIDDEN_ON = ["/referral", "/sign-in", "/sign-up", "/launch", "/bot-filter", "/offline", "/analytics", "/media-infos"];
/** "Hide for today". */
const SNOOZE_KEY = "lf_gift_fab_snoozed_at";
const SNOOZE_MS = 12 * 60 * 60 * 1000;
/** Pops in a moment after the page has settled. */
const APPEAR_DELAY_MS = 2500;
/**
 * Height the button takes at the bottom-left (button + gap). Other bottom-left
 * floating things (upload widget, reminder cards) sit above it through the
 * CSS variable --lf-gift-offset.
 */
const OFFSET = "4.5rem";

interface GiftState {
  signedIn: boolean;
  dailyInMs?: number;
  weeklyInMs?: number;
  bankedMinutes?: number;
  adFreeRemainingMs?: number;
}

const readSnooze = () => {
  try {
    return Number(localStorage.getItem(SNOOZE_KEY)) || 0;
  } catch {
    return 0;
  }
};

/**
 * Floating "ad-free gift" button, bottom-left on every page:
 * - signed-out visitors: what the gifts are + create an account / sign in;
 * - members with a gift ready (1 h daily, 12 h weekly): one tap claims every
 *   ready gift and starts the ad-free time right away (or keeps it in the
 *   bank for later) — all checked on the server (/api/referral/gift).
 * Hidden while ads are already off, for the admin, when no gift is ready,
 * and for 12 h after "Hide for today". Never triggers a Smartlink.
 */
export default function GiftFab() {
  const t = useTranslations("giftFab");
  const pathname = usePathname();
  const { isLoaded, isSignedIn } = useAuth();
  const adFree = useAdFreeStatus();
  /** Ads all turned off for this visitor (/admin-ads-control): nothing to remove. */
  const adsOff = useAccess()?.exempt === "ads-off";
  const [state, setState] = useState<GiftState | null>(null);
  const [appeared, setAppeared] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<"start" | "keep" | null>(null);
  const [snoozedAt, setSnoozedAt] = useState(0);
  const [admin, setAdmin] = useState(false);
  const [now, setNow] = useState(0);
  const fetchedAt = useRef(0);
  const panelRef = useRef<HTMLDivElement>(null);

  // Remembered things (browser only).
  useEffect(() => {
    setSnoozedAt(readSnooze());
    setAdmin(isRememberedAdmin());
    setNow(Date.now());
    const timer = setTimeout(() => setAppeared(true), APPEAR_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/referral/gifts", { cache: "no-store" });
      const data = (await res.json()) as GiftState & { error?: string };
      fetchedAt.current = Date.now();
      setNow(Date.now());
      setState(data.error ? null : data);
    } catch {
      setState(null);
    }
  }, []);

  // Signed in / out: (re)load the gifts.
  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) {
      setState({ signedIn: false });
      return;
    }
    void load();
  }, [isLoaded, isSignedIn, load]);

  // The next gift becomes ready while the visitor is here → show the button then.
  useEffect(() => {
    if (!state?.signedIn) return;
    const waits = [state.dailyInMs ?? 0, state.weeklyInMs ?? 0].filter((ms) => ms > 0);
    if (waits.length === 0) return;
    const next = Math.min(...waits);
    if (next > 6 * 60 * 60 * 1000) return;
    const timer = setTimeout(() => void load(), next + 1500);
    return () => clearTimeout(timer);
  }, [state, load]);

  // Countdown in the open panel.
  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [open]);

  const elapsed = Math.max(0, now - fetchedAt.current);
  const dailyIn = Math.max(0, (state?.dailyInMs ?? 0) - elapsed);
  const weeklyIn = Math.max(0, (state?.weeklyInMs ?? 0) - elapsed);
  const readyKinds = state?.signedIn
    ? ([dailyIn === 0 && "daily", weeklyIn === 0 && "weekly"].filter(Boolean) as ("daily" | "weekly")[])
    : [];
  const readyHours = (readyKinds.includes("daily") ? 1 : 0) + (readyKinds.includes("weekly") ? 12 : 0);

  const hiddenHere = HIDDEN_ON.some((path) => pathname === path || pathname.startsWith(`${path}/`));
  const snoozed = snoozedAt > 0 && now - snoozedAt < SNOOZE_MS;
  const relevant = state ? (state.signedIn ? readyKinds.length > 0 : true) : false;
  const visible = appeared && isLoaded && !hiddenHere && !snoozed && !admin && !adsOff && adFree !== "adfree" && relevant;

  // Let the bottom-left floating things stack above the button.
  useEffect(() => {
    const root = document.documentElement;
    if (visible) root.style.setProperty("--lf-gift-offset", OFFSET);
    else root.style.removeProperty("--lf-gift-offset");
    return () => {
      root.style.removeProperty("--lf-gift-offset");
    };
  }, [visible]);

  // Panel: Escape / click outside closes it.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: PointerEvent) => {
      if (!panelRef.current?.parentElement?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  if (!visible) return null;

  const claim = async (activate: boolean) => {
    if (readyKinds.length === 0) return;
    setBusy(activate ? "start" : "keep");
    try {
      const res = await fetch("/api/referral/gift", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kinds: readyKinds, activate }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        dashboard?: { adFreeRemainingMs: number; bankedMinutes: number };
      };
      if (!data.ok || !data.dashboard) {
        toast.error(t("failed"));
        await load();
        return;
      }
      setOpen(false);
      if (activate) {
        // Ads go away right now (the server's time left).
        applyAdFreeRemaining(data.dashboard.adFreeRemainingMs);
        toast.success(t("started", { hours: Math.max(1, Math.round(data.dashboard.adFreeRemainingMs / 3_600_000)) }));
      } else {
        toast.success(t("kept", { hours: readyHours }), {
          action: { label: t("myGifts"), onClick: () => (window.location.href = "/referral/me") },
        });
      }
      await load();
    } catch {
      toast.error(t("failed"));
    } finally {
      setBusy(null);
    }
  };

  const snooze = () => {
    try {
      localStorage.setItem(SNOOZE_KEY, String(Date.now()));
    } catch {
      // storage blocked: hidden for this page only
    }
    setSnoozedAt(Date.now());
    setOpen(false);
  };

  const wait = (ms: number) => {
    const minutes = Math.ceil(ms / 60_000);
    if (minutes > 24 * 60) return t("inDays", { n: Math.floor(minutes / (24 * 60)), h: Math.floor((minutes % (24 * 60)) / 60) });
    if (minutes >= 60) return t("inHours", { h: Math.floor(minutes / 60), m: minutes % 60 });
    return t("inMinutes", { m: minutes });
  };

  const badge = state?.signedIn ? `+${readyHours} h` : t("free");

  return (
    <div
      data-no-smartlink
      className="fixed bottom-[calc(env(safe-area-inset-bottom,0px)+1rem)] left-4 z-61 animate-in fade-in zoom-in-50 slide-in-from-bottom-4 duration-500"
    >
      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-labelledby="gift-fab-title"
          className="absolute bottom-[calc(100%+0.75rem)] left-0 w-[min(21rem,calc(100vw-2rem))] origin-bottom-left space-y-4 overflow-hidden rounded-3xl border border-amber-400/40 bg-surface/95 p-4 shadow-[0_24px_70px_-20px_rgba(245,158,11,0.55)] backdrop-blur-xl animate-in fade-in zoom-in-95 slide-in-from-bottom-2 duration-200"
        >
          <div aria-hidden className="pointer-events-none absolute -top-16 -left-10 h-40 w-40 rounded-full bg-amber-400/20 blur-3xl" />
          <div className="relative flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br from-amber-300 via-orange-400 to-pink-500 text-white shadow-[0_8px_20px_-8px_rgba(245,158,11,0.9)]">
              <Gift className="h-5 w-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[9px] font-black uppercase tracking-[0.25em] text-amber-600 dark:text-amber-300">
                {t("eyebrow")}
              </p>
              <h2 id="gift-fab-title" className="text-base leading-snug font-black text-foreground">
                {state?.signedIn ? t("titleReady", { hours: readyHours }) : t("titleGuest")}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t("close")}
              className="cursor-pointer rounded-full p-1.5 text-fg-subtle transition-colors hover:bg-tint hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {state?.signedIn ? (
            <>
              <ul className="relative space-y-2">
                {(
                  [
                    { kind: "daily", label: t("daily"), value: "+1 h", wait: dailyIn },
                    { kind: "weekly", label: t("weekly"), value: "+12 h", wait: weeklyIn },
                  ] as const
                ).map((gift) => (
                  <li
                    key={gift.kind}
                    className={cn(
                      "flex items-center gap-3 rounded-2xl border px-3 py-2.5",
                      gift.wait === 0 ? "border-amber-400/50 bg-amber-400/10" : "border-line bg-tint-soft opacity-70",
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-bold text-foreground">{gift.label}</span>
                      <span className="block text-[11px] font-semibold text-fg-muted">
                        {gift.wait === 0 ? t("ready") : wait(gift.wait)}
                      </span>
                    </span>
                    <span className="text-sm font-black text-amber-600 dark:text-amber-300">{gift.value}</span>
                    {gift.wait === 0 ? (
                      <Check className="h-4 w-4 text-emerald-500" aria-hidden />
                    ) : (
                      <Clock className="h-4 w-4 text-fg-subtle" aria-hidden />
                    )}
                  </li>
                ))}
              </ul>
              <div className="relative space-y-2">
                <button
                  type="button"
                  onClick={() => claim(true)}
                  disabled={busy !== null}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-linear-to-r from-amber-400 to-orange-500 py-3.5 text-[11px] font-black uppercase tracking-widest text-black shadow-[0_12px_30px_-12px_rgba(245,158,11,0.9)] transition-transform hover:scale-[1.02] active:scale-95 disabled:cursor-wait disabled:opacity-70"
                >
                  {busy === "start" ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  ) : (
                    <Sparkles className="h-4 w-4" aria-hidden />
                  )}
                  {t("startNow")}
                </button>
                <button
                  type="button"
                  onClick={() => claim(false)}
                  disabled={busy !== null}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-line-strong py-3 text-[11px] font-black uppercase tracking-widest text-fg-soft transition-colors hover:border-amber-400/60 hover:text-foreground disabled:cursor-wait disabled:opacity-70"
                >
                  {busy === "keep" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                  {t("keep")}
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="relative text-sm leading-relaxed text-fg-muted">{t("guestBody")}</p>
              <div className="relative space-y-2">
                <SignInLink
                  route="/sign-up"
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-linear-to-r from-amber-400 to-orange-500 py-3.5 text-[11px] font-black uppercase tracking-widest text-black shadow-[0_12px_30px_-12px_rgba(245,158,11,0.9)] transition-transform hover:scale-[1.02] active:scale-95"
                >
                  <UserPlus className="h-4 w-4" aria-hidden />
                  {t("signUp")}
                </SignInLink>
                <SignInLink
                  route="/sign-in"
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-line-strong py-3 text-[11px] font-black uppercase tracking-widest text-fg-soft transition-colors hover:border-amber-400/60 hover:text-foreground"
                >
                  <LogIn className="h-4 w-4" aria-hidden />
                  {t("signIn")}
                </SignInLink>
              </div>
            </>
          )}

          <div className="relative flex items-center justify-between gap-2 border-t border-line pt-3 text-[11px] font-bold">
            <Link
              href={state?.signedIn ? "/referral/me" : "/referral"}
              className="inline-flex items-center gap-1 text-amber-600 hover:underline dark:text-amber-300"
            >
              {t("more")}
              <ArrowRight className="h-3 w-3" aria-hidden />
            </Link>
            <button type="button" onClick={snooze} className="cursor-pointer text-fg-subtle hover:text-foreground">
              {t("snooze")}
            </button>
          </div>
        </div>
      )}

      {/* The button: a hopping gift with a sparkle and the hours to win */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={state?.signedIn ? t("buttonReady", { hours: readyHours }) : t("buttonGuest")}
        className="group relative flex h-14 cursor-pointer items-center gap-3 rounded-full border border-amber-300/60 bg-linear-to-br from-amber-300 via-orange-400 to-pink-500 p-1.5 pr-1.5 text-black shadow-[0_14px_40px_-10px_rgba(245,158,11,0.85)] transition-transform hover:scale-105 active:scale-95 sm:pr-5"
      >
        <span aria-hidden className="absolute inset-0 -z-10 animate-ping rounded-full bg-amber-400/40 [animation-duration:2.4s] motion-reduce:hidden" />
        <span className="relative flex h-11 w-11 items-center justify-center rounded-full bg-white/25">
          <Gift className="h-6 w-6 text-white drop-shadow motion-safe:animate-[gift-hop_2.2s_ease-in-out_infinite]" aria-hidden />
          <Sparkles className="absolute -top-1 -right-1 h-4 w-4 text-yellow-100 motion-safe:animate-pulse" aria-hidden />
        </span>
        <span className="hidden text-left sm:block">
          <span className="block text-[9px] font-black uppercase tracking-[0.2em] text-black/60">{t("eyebrow")}</span>
          <span className="block text-sm leading-tight font-black">
            {state?.signedIn ? t("labelReady", { hours: readyHours }) : t("labelGuest")}
          </span>
        </span>
        <span className="absolute -top-2 -right-2 rounded-full border-2 border-background bg-pink-600 px-1.5 py-0.5 text-[10px] font-black text-white shadow sm:hidden">
          {badge}
        </span>
      </button>
    </div>
  );
}
