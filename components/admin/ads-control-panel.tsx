"use client";

import {
  CalendarClock,
  Check,
  History,
  Infinity as InfinityIcon,
  Loader2,
  MousePointerClick,
  Plus,
  RotateCcw,
  Save,
  Target,
  Trash2,
  Users,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import type { AdControlLogEntry } from "@/lib/ad-control/server";
import {
  type AdControlConfig,
  type AdRule,
  type AdUnit,
  AD_UNITS,
  DEFAULT_SMARTLINK,
  isActiveOff,
  isIpTarget,
  isUserIdTarget,
  normalizeIp,
} from "@/lib/ad-control/types";
import { cn } from "@/lib/utils";

/** Network of each format (for grouping / labels). */
const NETWORK: Record<AdUnit, string> = {
  monetagInPage: "Monetag",
  monetagVignette: "Monetag",
  monetagPush: "Monetag",
  monetagOnclick: "Monetag",
  smartlinks: "Monetag",
  adsterra: "Adsterra",
  hilltopads: "HilltopAds",
  adsense: "Google AdSense",
};
const MAX_CYCLES = 6;
const MAX_CAPTURES = 5;
const DAY = 86_400_000;

/** <input type="datetime-local"> value ↔ ms (the admin's own time zone). */
const toLocalInput = (ms: number) => {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromLocalInput = (value: string) => {
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
};

/** What is compared to know if there are unsaved changes. */
const comparable = (c: AdControlConfig, now: number) =>
  JSON.stringify({
    global: Object.fromEntries(AD_UNITS.filter((u) => isActiveOff(c.global[u], now)).map((u) => [u, c.global[u]?.until ?? null])),
    rules: c.rules.filter((r) => isActiveOff(r, now)).map((r) => [r.id, r.units, r.userIds, r.ips, r.until, r.note]),
    smartlink: c.smartlink,
  });

function UntilPicker({
  value,
  onChange,
  now,
  name,
}: {
  value: number | null;
  onChange: (value: number | null) => void;
  now: number;
  name: string;
}) {
  const t = useTranslations("adsControl");
  const forever = value === null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <label
        className={cn(
          "inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 font-bold transition-colors",
          forever ? "border-rose-500/60 bg-rose-500/10 text-foreground" : "border-line text-fg-muted hover:text-foreground",
        )}
      >
        <input type="radio" name={name} checked={forever} onChange={() => onChange(null)} className="accent-rose-500" />
        <InfinityIcon className="h-3.5 w-3.5" aria-hidden />
        {t("forever")}
      </label>
      <label
        className={cn(
          "inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 font-bold transition-colors",
          !forever ? "border-amber-500/60 bg-amber-500/10 text-foreground" : "border-line text-fg-muted hover:text-foreground",
        )}
      >
        <input
          type="radio"
          name={name}
          checked={!forever}
          onChange={() => onChange(now + DAY)}
          className="accent-amber-500"
        />
        <CalendarClock className="h-3.5 w-3.5" aria-hidden />
        {t("until")}
      </label>
      {!forever && (
        <input
          type="datetime-local"
          value={toLocalInput(value)}
          min={toLocalInput(now + 60_000)}
          onChange={(e) => {
            const ms = fromLocalInput(e.target.value);
            if (ms) onChange(ms);
          }}
          aria-label={t("untilDate")}
          className="rounded-xl border border-line-strong bg-background px-3 py-2 font-mono text-xs text-foreground"
        />
      )}
    </div>
  );
}

function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={cn(
        "relative h-7 w-12 shrink-0 cursor-pointer rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500",
        on ? "bg-emerald-500" : "bg-tint-strong",
      )}
    >
      <span
        className={cn(
          "absolute top-1 left-1 h-5 w-5 rounded-full bg-white shadow transition-transform",
          on && "translate-x-5",
        )}
      />
    </button>
  );
}

function Card({ icon: Icon, title, hint, children }: { icon: typeof Users; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-5 rounded-3xl border border-line bg-surface p-5 sm:p-7">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-cyan-500/10 text-brand">
          <Icon className="h-5 w-5" aria-hidden />
        </span>
        <div>
          <h2 className="text-lg font-black tracking-tight text-foreground">{title}</h2>
          {hint && <p className="mt-0.5 text-xs leading-relaxed text-fg-muted">{hint}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

/**
 * /admin-ads-control panel. Everything is edited here and only saved with
 * "Apply changes" (PUT /api/admin/ads-control); "Reset to default" puts every
 * format back on, removes the rules and restores the 2, 1… · 10 s +5 s cycle.
 * The server checks and stores it (Firestore) and applies it to each visitor.
 */
export default function AdsControlPanel({
  initial,
  initialLog,
  you,
  serverNow,
}: {
  initial: AdControlConfig;
  initialLog: AdControlLogEntry[];
  you: { userId: string; ip: string | null };
  serverNow: number;
}) {
  const t = useTranslations("adsControl");
  const locale = useLocale();
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [log, setLog] = useState(initialLog);
  const [now, setNow] = useState(serverNow);
  const [busy, setBusy] = useState<"apply" | "reset" | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  // New targeted rule
  const [ruleUnits, setRuleUnits] = useState<AdUnit[]>([...AD_UNITS]);
  const [ruleTargets, setRuleTargets] = useState("");
  const [ruleUntil, setRuleUntil] = useState<number | null>(null);
  const [ruleNote, setRuleNote] = useState("");
  const [ruleError, setRuleError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const date = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }), [locale]);
  const dirty = comparable(draft, now) !== comparable(saved, now);
  // History entries saved before the Monetag split may name the old "monetag" (Multi-Tag).
  const unitLabel = (u: string) => (AD_UNITS.includes(u as AdUnit) ? t(`units.${u as AdUnit}.label`) : t("legacyMonetag"));

  const setGlobal = (unit: AdUnit, off: { until: number | null } | null) =>
    setDraft((d) => {
      const global = { ...d.global };
      if (off) global[unit] = off;
      else delete global[unit];
      return { ...d, global };
    });

  const addRule = () => {
    const lines = ruleTargets
      .split(/[\s,;]+/)
      .map((l) => l.trim())
      .filter(Boolean);
    const userIds = lines.filter(isUserIdTarget);
    const ips = lines.filter((l) => !isUserIdTarget(l) && isIpTarget(l)).map(normalizeIp);
    const bad = lines.filter((l) => !isUserIdTarget(l) && !isIpTarget(l));
    if (bad.length) return setRuleError(t("badTargets", { list: bad.slice(0, 5).join(", ") }));
    if (ruleUnits.length === 0) return setRuleError(t("noUnit"));
    if (userIds.length + ips.length === 0) return setRuleError(t("noTarget"));
    const rule: AdRule = {
      id: `r-${Date.now().toString(36)}`,
      units: ruleUnits,
      userIds: [...new Set(userIds)],
      ips: [...new Set(ips)],
      until: ruleUntil,
      note: ruleNote.trim().slice(0, 120),
      createdAt: Date.now(),
    };
    setDraft((d) => ({ ...d, rules: [rule, ...d.rules] }));
    setRuleTargets("");
    setRuleNote("");
    setRuleError(null);
    toast.message(t("ruleAdded"));
  };

  const setCaptures = (captures: number[]) => setDraft((d) => ({ ...d, smartlink: { ...d.smartlink, captures } }));
  const setSmart = (key: "firstSec" | "stepSec", value: number) =>
    setDraft((d) => ({ ...d, smartlink: { ...d.smartlink, [key]: value } }));

  const send = async (method: "PUT" | "DELETE") => {
    setBusy(method === "PUT" ? "apply" : "reset");
    try {
      const res = await fetch("/api/admin/ads-control", {
        method,
        headers: { "Content-Type": "application/json" },
        body: method === "PUT" ? JSON.stringify(draft) : undefined,
      });
      const data = (await res.json()) as { ok: boolean; error?: string; config?: AdControlConfig; log?: AdControlLogEntry[] };
      if (!data.ok || !data.config) {
        toast.error(t(`errors.${data.error ?? "UNKNOWN"}` as "errors.UNKNOWN"));
        return;
      }
      setSaved(data.config);
      setDraft(data.config);
      if (data.log) setLog(data.log);
      setConfirmReset(false);
      toast.success(method === "PUT" ? t("applied") : t("resetDone"));
    } catch {
      toast.error(t("errors.UNKNOWN"));
    } finally {
      setBusy(null);
    }
  };

  const activeRules = draft.rules.filter((r) => isActiveOff(r, now));
  const offCount = AD_UNITS.filter((u) => isActiveOff(draft.global[u], now)).length;
  const cycles = Array.from({ length: MAX_CYCLES }, (_, i) => ({
    clicks: draft.smartlink.captures[i % draft.smartlink.captures.length],
    seconds: draft.smartlink.firstSec + i * draft.smartlink.stepSec,
  }));

  return (
    <div data-no-smartlink className="space-y-8 pb-40">
      <PageHeader eyebrow={t("eyebrow")} title={t("title")} accent={t("accent")} description={t("description")} />

      {/* Status */}
      <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
        <span
          className={cn(
            "rounded-full border px-3 py-1.5",
            offCount ? "border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-300" : "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300",
          )}
        >
          {t("statusGlobal", { on: AD_UNITS.length - offCount, total: AD_UNITS.length })}
        </span>
        <span className="rounded-full border border-line px-3 py-1.5 text-fg-muted">{t("statusRules", { n: activeRules.length })}</span>
        {saved.updatedAt > 0 && (
          <span className="text-fg-subtle">{t("lastSaved", { date: date.format(saved.updatedAt) })}</span>
        )}
      </div>

      {/* 1. Networks, for everyone */}
      <Card icon={Users} title={t("globalTitle")} hint={t("globalHint")}>
        <ul className="divide-y divide-line">
          {AD_UNITS.map((unit) => {
            const off = draft.global[unit];
            const isOff = isActiveOff(off, now);
            return (
              <li key={unit} className="space-y-3 py-4 first:pt-0 last:pb-0">
                <div className="flex items-center gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-fg-subtle">{NETWORK[unit]}</p>
                    <p className="text-sm font-black text-foreground">{unitLabel(unit)}</p>
                    <p className="text-xs text-fg-muted">{t(`units.${unit}.hint`)}</p>
                  </div>
                  <span
                    className={cn(
                      "hidden rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-widest sm:inline",
                      isOff ? "bg-rose-500/10 text-rose-600 dark:text-rose-300" : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-300",
                    )}
                  >
                    {isOff
                      ? off?.until
                        ? t("offUntil", { date: date.format(off.until) })
                        : t("offForever")
                      : t("on")}
                  </span>
                  <Switch
                    on={!isOff}
                    label={unitLabel(unit)}
                    onChange={(on) => setGlobal(unit, on ? null : { until: null })}
                  />
                </div>
                {isOff && (
                  <div className="rounded-2xl border border-line bg-tint-soft p-3">
                    <p className="mb-2 text-[11px] font-bold text-fg-muted">{t("offHow")}</p>
                    <UntilPicker
                      name={`until-${unit}`}
                      value={off?.until ?? null}
                      now={now}
                      onChange={(until) => setGlobal(unit, { until })}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Card>

      {/* 2. Targeted rules */}
      <Card icon={Target} title={t("rulesTitle")} hint={t("rulesHint")}>
        <div className="space-y-4 rounded-2xl border border-line bg-tint-soft p-4">
          <div>
            <p className="mb-2 text-[11px] font-black uppercase tracking-widest text-fg-subtle">{t("ruleUnits")}</p>
            <div className="flex flex-wrap gap-2">
              {AD_UNITS.map((unit) => {
                const on = ruleUnits.includes(unit);
                return (
                  <button
                    key={unit}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => setRuleUnits((u) => (on ? u.filter((x) => x !== unit) : [...u, unit]))}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors",
                      on ? "border-cyan-500 bg-cyan-500/10 text-foreground" : "border-line text-fg-muted",
                    )}
                  >
                    {on && <Check className="h-3 w-3 text-brand" aria-hidden />}
                    {unitLabel(unit)}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <label htmlFor="rule-targets" className="mb-2 block text-[11px] font-black uppercase tracking-widest text-fg-subtle">
              {t("ruleTargets")}
            </label>
            <textarea
              id="rule-targets"
              value={ruleTargets}
              onChange={(e) => setRuleTargets(e.target.value)}
              rows={3}
              placeholder={"user_2abc…\n41.188.10.20\n197.149.*"}
              className="w-full rounded-xl border border-line-strong bg-background px-3 py-2 font-mono text-xs text-foreground"
            />
            <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => setRuleTargets((v) => `${v}${v && !v.endsWith("\n") ? "\n" : ""}${you.userId}`)}
                className="cursor-pointer rounded-lg border border-line px-2 py-1 font-mono text-fg-muted hover:text-foreground"
              >
                + {t("myId")} ({you.userId.slice(0, 12)}…)
              </button>
              {you.ip && (
                <button
                  type="button"
                  onClick={() => setRuleTargets((v) => `${v}${v && !v.endsWith("\n") ? "\n" : ""}${you.ip}`)}
                  className="cursor-pointer rounded-lg border border-line px-2 py-1 font-mono text-fg-muted hover:text-foreground"
                >
                  + {t("myIp")} ({you.ip})
                </button>
              )}
            </div>
          </div>
          <div>
            <p className="mb-2 text-[11px] font-black uppercase tracking-widest text-fg-subtle">{t("ruleDuration")}</p>
            <UntilPicker name="rule-until" value={ruleUntil} now={now} onChange={setRuleUntil} />
          </div>
          <input
            value={ruleNote}
            onChange={(e) => setRuleNote(e.target.value)}
            maxLength={120}
            placeholder={t("ruleNote")}
            className="w-full rounded-xl border border-line-strong bg-background px-3 py-2 text-xs text-foreground"
          />
          {ruleError && <p className="text-xs font-bold text-rose-600 dark:text-rose-300">{ruleError}</p>}
          <button
            type="button"
            onClick={addRule}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-cyan-500 px-4 py-2.5 text-[11px] font-black uppercase tracking-widest text-black hover:bg-cyan-400"
          >
            <Plus className="h-4 w-4" aria-hidden />
            {t("addRule")}
          </button>
        </div>

        {activeRules.length === 0 ? (
          <p className="text-xs text-fg-subtle">{t("noRules")}</p>
        ) : (
          <ul className="space-y-2">
            {activeRules.map((rule) => (
              <li key={rule.id} className="flex items-start gap-3 rounded-2xl border border-line p-3">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap gap-1.5">
                    {rule.units.map((u) => (
                      <span key={u} className="rounded-md bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-black text-rose-600 dark:text-rose-300">
                        {unitLabel(u)}
                      </span>
                    ))}
                    <span className="rounded-md bg-tint px-1.5 py-0.5 text-[10px] font-bold text-fg-muted">
                      {rule.until ? t("offUntil", { date: date.format(rule.until) }) : t("offForever")}
                    </span>
                  </div>
                  <p className="font-mono text-[11px] break-all text-fg-soft">{[...rule.userIds, ...rule.ips].join(" · ")}</p>
                  {rule.note && <p className="text-[11px] text-fg-subtle">{rule.note}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, rules: d.rules.filter((r) => r.id !== rule.id) }))}
                  aria-label={t("removeRule")}
                  title={t("removeRule")}
                  className="cursor-pointer rounded-lg p-2 text-fg-subtle hover:bg-rose-500/10 hover:text-rose-500"
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* 3. Smartlink cycle */}
      <Card icon={MousePointerClick} title={t("smartTitle")} hint={t("smartHint")}>
        <div>
          <p className="mb-2 text-[11px] font-black uppercase tracking-widest text-fg-subtle">{t("captures")}</p>
          <div className="flex flex-wrap items-end gap-2">
            {draft.smartlink.captures.map((value, i) => (
              <label key={i} className="flex flex-col items-center gap-1 text-[10px] font-bold text-fg-subtle">
                {t("cycleN", { n: i + 1 })}
                <input
                  type="number"
                  min={0}
                  max={MAX_CAPTURES}
                  value={value}
                  onChange={(e) => {
                    const n = Math.max(0, Math.min(MAX_CAPTURES, Math.round(Number(e.target.value) || 0)));
                    setCaptures(draft.smartlink.captures.map((c, j) => (j === i ? n : c)));
                  }}
                  className="w-16 rounded-xl border border-line-strong bg-background px-2 py-2 text-center font-mono text-sm text-foreground"
                />
              </label>
            ))}
            <div className="flex gap-1 pb-1">
              <button
                type="button"
                disabled={draft.smartlink.captures.length >= MAX_CYCLES}
                onClick={() => setCaptures([...draft.smartlink.captures, 1])}
                aria-label={t("addCycle")}
                className="cursor-pointer rounded-lg border border-line px-2.5 py-1.5 text-sm font-black text-fg-muted hover:text-foreground disabled:opacity-40"
              >
                +
              </button>
              <button
                type="button"
                disabled={draft.smartlink.captures.length <= 1}
                onClick={() => setCaptures(draft.smartlink.captures.slice(0, -1))}
                aria-label={t("removeCycle")}
                className="cursor-pointer rounded-lg border border-line px-2.5 py-1.5 text-sm font-black text-fg-muted hover:text-foreground disabled:opacity-40"
              >
                −
              </button>
            </div>
          </div>
          <p className="mt-2 text-[11px] text-fg-subtle">{t("capturesHint")}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-[11px] font-black uppercase tracking-widest text-fg-subtle">
            {t("firstSec")}
            <input
              type="number"
              min={1}
              max={3600}
              value={draft.smartlink.firstSec}
              onChange={(e) => setSmart("firstSec", Math.max(1, Math.min(3600, Math.round(Number(e.target.value) || 1))))}
              className="mt-2 block w-full rounded-xl border border-line-strong bg-background px-3 py-2 font-mono text-sm normal-case tracking-normal text-foreground"
            />
          </label>
          <label className="block text-[11px] font-black uppercase tracking-widest text-fg-subtle">
            {t("stepSec")}
            <input
              type="number"
              min={0}
              max={600}
              value={draft.smartlink.stepSec}
              onChange={(e) => setSmart("stepSec", Math.max(0, Math.min(600, Math.round(Number(e.target.value) || 0))))}
              className="mt-2 block w-full rounded-xl border border-line-strong bg-background px-3 py-2 font-mono text-sm normal-case tracking-normal text-foreground"
            />
          </label>
        </div>
        <div className="rounded-2xl border border-line bg-tint-soft p-3">
          <p className="mb-2 text-[11px] font-black uppercase tracking-widest text-fg-subtle">{t("preview")}</p>
          <ol className="grid gap-1.5 text-xs sm:grid-cols-2">
            {cycles.map((c, i) => (
              <li key={i} className="font-mono text-fg-soft">
                {t("previewLine", { n: i + 1, clicks: c.clicks, seconds: c.seconds })}
              </li>
            ))}
          </ol>
          <p className="mt-2 text-[11px] text-fg-subtle">
            {t("defaultIs", {
              clicks: DEFAULT_SMARTLINK.captures.join(", "),
              first: DEFAULT_SMARTLINK.firstSec,
              step: DEFAULT_SMARTLINK.stepSec,
            })}
          </p>
        </div>
      </Card>

      {/* History */}
      {log.length > 0 && (
        <Card icon={History} title={t("historyTitle")}>
          <ul className="space-y-1.5 text-xs">
            {log.map((entry, i) => (
              <li key={i} className="flex flex-wrap gap-x-2 text-fg-muted">
                <span className="font-mono text-fg-subtle">{date.format(entry.at)}</span>
                <span className="font-bold text-foreground">{entry.action === "reset" ? t("logReset") : t("logApply")}</span>
                <span>
                  {t("logSummary", {
                    off: entry.globalOff.length ? entry.globalOff.map((u) => unitLabel(u)).join(", ") : "—",
                    rules: entry.rules,
                    clicks: entry.smartlink.captures.join("/"),
                    first: entry.smartlink.firstSec,
                    step: entry.smartlink.stepSec,
                  })}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Action bar */}
      <div className="fixed inset-x-0 bottom-0 z-70 border-t border-line bg-surface/95 px-4 py-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3">
          <p className={cn("flex-1 text-xs font-bold", dirty ? "text-amber-600 dark:text-amber-300" : "text-fg-subtle")}>
            {dirty ? t("unsaved") : t("upToDate")}
          </p>
          {confirmReset ? (
            <>
              <span className="text-xs font-bold text-rose-600 dark:text-rose-300">{t("resetConfirm")}</span>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="cursor-pointer rounded-xl border border-line px-4 py-2.5 text-[11px] font-black uppercase tracking-widest text-fg-muted"
              >
                {t("cancel")}
              </button>
              <button
                type="button"
                onClick={() => send("DELETE")}
                disabled={busy !== null}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-rose-500 px-4 py-2.5 text-[11px] font-black uppercase tracking-widest text-white hover:bg-rose-400 disabled:opacity-60"
              >
                {busy === "reset" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RotateCcw className="h-4 w-4" aria-hidden />}
                {t("resetYes")}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              disabled={busy !== null}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-line-strong px-4 py-2.5 text-[11px] font-black uppercase tracking-widest text-fg-soft hover:border-rose-500/60 hover:text-rose-500 disabled:opacity-60"
            >
              <RotateCcw className="h-4 w-4" aria-hidden />
              {t("reset")}
            </button>
          )}
          <button
            type="button"
            onClick={() => send("PUT")}
            disabled={!dirty || busy !== null}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-cyan-500 px-5 py-2.5 text-[11px] font-black uppercase tracking-widest text-black shadow-[0_10px_30px_-12px_rgba(6,182,212,0.9)] hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy === "apply" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />}
            {t("apply")}
          </button>
        </div>
      </div>
    </div>
  );
}
