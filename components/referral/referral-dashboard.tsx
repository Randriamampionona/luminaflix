"use client";

import { AlertTriangle, Check, Copy, Gift, Loader2, PartyPopper, Share2, Timer, Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { applyAdFreeRemaining } from "@/lib/ad-free";
import type { ReferralDashboard as Dashboard } from "@/lib/referral/server";
import { cn } from "@/lib/utils";

/** Monotonic clock (unaffected by changes to the device's date/time). */
const monotonic = () => performance.now();

/** 2:05:09 / 29:59 */
function clock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** 1 h 30 · 45 min */
function duration(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h${m ? ` ${String(m).padStart(2, "0")}` : ""}` : `${m} min`;
}

/**
 * /referral/me. Every time comes from the server; countdowns run on
 * performance.now() (changing the device clock changes nothing), and every
 * action is checked again by the server.
 */
export default function ReferralDashboard({ initial, link }: { initial: Dashboard; link: string }) {
  const t = useTranslations("referral.me");
  const [data, setData] = useState(initial);
  // When the shown times were received, and "now" — both on performance.now() (set by the ticker).
  const [sampledAt, setSampledAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [busy, setBusy] = useState<"activate" | "daily" | "weekly" | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const tick = () => {
      const at = monotonic();
      setSampledAt((s) => s ?? at);
      setNow(at);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);

  const elapsed = sampledAt === null ? 0 : Math.max(0, now - sampledAt);
  const adFreeLeft = Math.max(0, data.adFreeRemainingMs - elapsed);
  const dailyIn = Math.max(0, data.dailyInMs - elapsed);
  const weeklyIn = Math.max(0, data.weeklyInMs - elapsed);
  const active = adFreeLeft > 0;

  const receive = (next: Dashboard) => {
    setData(next);
    const at = monotonic();
    setSampledAt(at);
    setNow(at);
  };

  const call = async (path: string, body?: object) => {
    const res = await fetch(path, {
      method: "POST",
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    return (await res.json().catch(() => ({ ok: false, error: "FAILED" }))) as {
      ok: boolean;
      dashboard?: Dashboard;
      error?: string;
    };
  };
  const errorText = (code?: string) =>
    t.has(`errors.${code}` as "errors.FAILED") ? t(`errors.${code}` as "errors.FAILED") : t("errors.FAILED");

  const activate = async () => {
    setBusy("activate");
    const result = await call("/api/referral/activate");
    setBusy(null);
    if (!result.ok || !result.dashboard) return toast.error(errorText(result.error));
    receive(result.dashboard);
    applyAdFreeRemaining(result.dashboard.adFreeRemainingMs);
    toast.success(t("activated", { time: duration(Math.round(result.dashboard.adFreeRemainingMs / 60000)) }));
    // Ad scripts already loaded on this page go away with a fresh load.
    setTimeout(() => window.location.reload(), 1200);
  };

  const claim = async (kind: "daily" | "weekly") => {
    setBusy(kind);
    const result = await call("/api/referral/gift", { kind });
    setBusy(null);
    if (!result.ok || !result.dashboard) return toast.error(errorText(result.error));
    receive(result.dashboard);
    toast.success(t("claimed", { value: kind === "daily" ? "1 h" : "12 h" }));
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      toast.success(t("copied"));
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard blocked: the link is selectable
    }
  };
  const share = async () => {
    try {
      await navigator.share({ title: "LuminaFlix", text: t("shareText"), url: link });
    } catch {
      void copy();
    }
  };

  const stats = [
    { label: t("statVisits"), value: data.visits },
    { label: t("statCredited"), value: data.credited },
    { label: t("statLocked"), value: data.locked },
    { label: t("statEarned"), value: data.minutesEarned },
  ];

  return (
    <div
      data-no-smartlink
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"
    >
      <div className="min-w-0 space-y-6">
        {/* Ad-free time */}
        <section
          className={cn(
            "relative overflow-hidden rounded-3xl border p-5 sm:p-8",
            active ? "border-emerald-500/50 bg-emerald-500/10" : "border-line-strong bg-surface",
          )}
        >
          <div
            aria-hidden
            className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-cyan-500/15 blur-3xl"
          />
          <div className="relative space-y-5">
            {active ? (
              <>
                <p className="flex items-center gap-2 text-xs font-black tracking-widest text-emerald-600 uppercase dark:text-emerald-400">
                  <Timer className="h-4 w-4" aria-hidden />
                  {t("activeLabel")}
                </p>
                <p
                  className="font-mono text-[clamp(2.5rem,14vw,4.5rem)] leading-none font-black tracking-tight text-foreground tabular-nums"
                  aria-live="off"
                >
                  {clock(adFreeLeft)}
                </p>
                <p className="text-sm text-fg-muted">{t("activeHint")}</p>
              </>
            ) : (
              <>
                <p className="text-xs font-black tracking-widest text-fg-subtle uppercase">{t("bankLabel")}</p>
                <p className="text-[clamp(2.5rem,14vw,4.5rem)] leading-none font-black tracking-tight text-foreground">
                  {duration(data.bankedMinutes)}
                </p>
                {data.bankedMinutes === 0 && <p className="text-sm text-fg-muted">{t("bankEmpty")}</p>}
              </>
            )}
            {active && data.bankedMinutes > 0 && (
              <p className="text-sm font-semibold text-fg-soft">
                {t("bankLabel")} : {duration(data.bankedMinutes)}
              </p>
            )}
            <button
              type="button"
              onClick={activate}
              disabled={busy !== null || data.bankedMinutes === 0}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-cyan-500 py-4 text-sm font-black tracking-widest text-black uppercase shadow-[0_14px_40px_-12px_rgba(6,182,212,0.8)] transition-colors hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
            >
              {busy === "activate" ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Zap className="h-4 w-4" aria-hidden />
              )}
              {busy === "activate"
                ? t("using")
                : active && data.bankedMinutes > 0
                  ? t("useMore", { time: duration(data.bankedMinutes) })
                  : t("use")}
            </button>
          </div>
        </section>

        {/* Lock rule */}
        <p
          role="note"
          className={cn(
            "flex gap-3 rounded-2xl border p-4 text-sm leading-relaxed",
            active ? "border-amber-400/50 bg-amber-400/10 text-fg-soft" : "border-line bg-surface text-fg-muted",
          )}
        >
          <AlertTriangle
            className={cn("mt-0.5 h-4 w-4 shrink-0", active ? "text-amber-500" : "text-fg-faint")}
            aria-hidden
          />
          <span>
            <strong className="text-foreground">{t("lockTitle")} — </strong>
            {t("lockBody")}
          </span>
        </p>

        {/* Gifts */}
        <section className="space-y-3">
          <h2 className="text-lg font-black text-foreground">{t("giftsTitle")}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                {
                  kind: "daily",
                  title: t("daily"),
                  value: t("dailyValue"),
                  wait: dailyIn,
                  tone: "from-fuchsia-500 to-orange-400",
                },
                {
                  kind: "weekly",
                  title: t("weekly"),
                  value: t("weeklyValue"),
                  wait: weeklyIn,
                  tone: "from-violet-600 to-cyan-500",
                },
              ] as const
            ).map((gift) => {
              const ready = gift.wait <= 0;
              return (
                <button
                  key={gift.kind}
                  type="button"
                  onClick={() => claim(gift.kind)}
                  disabled={!ready || busy !== null}
                  className={cn(
                    "group relative overflow-hidden rounded-3xl p-5 text-left transition-transform",
                    ready
                      ? cn(
                          "bg-linear-to-br text-white shadow-[0_18px_40px_-16px_rgba(217,70,239,0.7)] hover:-translate-y-0.5",
                          gift.tone,
                        )
                      : "cursor-not-allowed border border-line bg-surface text-fg-muted",
                  )}
                >
                  {ready && (
                    <span
                      aria-hidden
                      className="absolute inset-x-0 top-0 h-full bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.35),transparent_60%)]"
                    />
                  )}
                  <span className="relative flex items-start justify-between gap-3">
                    <span className="space-y-1">
                      <span className="block text-[10px] font-black tracking-widest uppercase opacity-80">
                        {gift.title}
                      </span>
                      <span className="block text-2xl font-black">{gift.value}</span>
                    </span>
                    {busy === gift.kind ? (
                      <Loader2 className="h-8 w-8 animate-spin" aria-hidden />
                    ) : ready ? (
                      <Gift className="h-9 w-9 motion-safe:animate-[gift-hop_2.2s_ease-in-out_infinite]" aria-hidden />
                    ) : (
                      <PartyPopper className="h-8 w-8 opacity-40" aria-hidden />
                    )}
                  </span>
                  <span className="relative mt-4 block text-xs font-black tracking-widest uppercase">
                    {ready
                      ? t("open")
                      : t("nextIn", {
                          time:
                            gift.wait >= 86_400_000
                              ? `${t("days", { n: Math.floor(gift.wait / 86_400_000) })} ${clock(gift.wait % 86_400_000)}`
                              : clock(gift.wait),
                        })}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      <div className="min-w-0 space-y-6">
        {/* Link */}
        <section className="min-w-0 space-y-4 rounded-3xl border border-line bg-surface p-5 sm:p-6">
          <div>
            <h2 className="text-lg font-black text-foreground">{t("linkTitle")}</h2>
            <p className="text-sm text-fg-muted">{t("linkHint")}</p>
          </div>
          <p className="truncate rounded-2xl border border-line-strong bg-tint px-4 py-3 font-mono text-xs text-foreground select-all sm:text-sm">
            {link}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={copy}
              className="flex items-center justify-center gap-2 rounded-2xl border border-line-strong bg-tint py-3 text-xs font-black tracking-widest text-fg-soft uppercase hover:text-foreground"
            >
              {copied ? (
                <Check className="h-4 w-4 text-emerald-500" aria-hidden />
              ) : (
                <Copy className="h-4 w-4" aria-hidden />
              )}
              {copied ? t("copied") : t("copy")}
            </button>
            <button
              type="button"
              onClick={share}
              className="flex items-center justify-center gap-2 rounded-2xl bg-cyan-500 py-3 text-xs font-black tracking-widest text-black uppercase hover:bg-cyan-400"
            >
              <Share2 className="h-4 w-4" aria-hidden />
              {t("share")}
            </button>
          </div>
        </section>

        {/* Stats */}
        <section className="min-w-0 space-y-3 rounded-3xl border border-line bg-surface p-5 sm:p-6">
          <h2 className="text-lg font-black text-foreground">{t("statsTitle")}</h2>
          <dl className="grid grid-cols-2 gap-3">
            {stats.map((s) => (
              <div key={s.label} className="rounded-2xl border border-line bg-tint p-4">
                <dt className="text-[10px] font-black tracking-widest text-fg-subtle uppercase">{s.label}</dt>
                <dd className="mt-1 text-xl font-black text-foreground sm:text-2xl">{s.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </div>
  );
}
