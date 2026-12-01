"use client";

import {
  Activity,
  Clock,
  Eye,
  FileText,
  Globe2,
  MousePointerClick,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  Users,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import type { AnalyticsData } from "@/lib/analytics/queries";
import type { ShortLinkStats } from "@/lib/short-links-server";
import { cn } from "@/lib/utils";
import { CountryChart, TrafficChart } from "./charts";
import { countryName, flag, formatDuration, formatNumber, formatPercent, timeAgo } from "./format";
import LiveVisitorsDialog from "./live-visitors-dialog";
import RangePicker from "./range-picker";
import ReferralPanel from "./referral-panel";
import ShortLinksPanel from "./short-links-panel";
import { Card, CardTitle, Kpi, RankList } from "./ui";
import VisitorsTable from "./visitors-table";
import type { ReferralStats } from "@/lib/referral/server";

/** Optional auto-refresh (off by default: every refresh costs Firestore reads). */
const REFRESH_MS = 2 * 60_000;

export default function AnalyticsDashboard({
  data,
  shortLinks,
  referrals,
}: {
  data: AnalyticsData;
  shortLinks: ShortLinkStats;
  referrals: ReferralStats | null;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"anonymous" | "authenticated">("anonymous");
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [refreshing, startRefresh] = useTransition();

  // Auto-refresh (when switched on): every 2 min while the tab is visible.
  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") startRefresh(() => router.refresh());
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [autoRefresh, router]);

  const { kpis } = data;
  const topPage = data.topPages[0];
  const topCountry = data.countries[0];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.3em] text-brand">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
            Admin · Analytics
          </p>
          <h1 className="mt-2 text-3xl font-black tracking-tight text-foreground sm:text-4xl">
            Traffic overview<span className="text-brand">.</span>
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-fg-subtle">
            <LiveVisitorsDialog sessions={data.live} generatedAt={data.generatedAt} />
            <span>Updated {timeAgo(data.generatedAt)}</span>
            {data.truncated && <span className="text-amber-600">Some days are capped at 5,000 sessions</span>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <RangePicker range={data.range} />
          <button
            type="button"
            onClick={() => startRefresh(() => router.refresh())}
            disabled={refreshing}
            title="Refresh now"
            className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-line-strong bg-tint px-3 py-2 text-xs font-bold text-fg-muted transition-colors hover:text-foreground disabled:cursor-wait"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} aria-hidden />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            aria-pressed={autoRefresh}
            title="Refresh every 2 minutes"
            className={cn(
              "flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors",
              autoRefresh ? "border-cyan-500/40 bg-cyan-500/10 text-brand" : "border-line-strong bg-tint text-fg-muted",
            )}
          >
            <span
              aria-hidden
              className={cn("h-2 w-2 rounded-full", autoRefresh ? "animate-pulse bg-cyan-400" : "bg-fg-faint")}
            />
            Auto
          </button>
        </div>
      </div>

      {kpis.sessions === 0 && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-800 dark:text-amber-200">
          <Activity className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <p>
            No visits recorded for this period yet. Open the site in another browser or private window, browse a few
            pages, then refresh this page (visits to /analytics itself are not counted).
          </p>
        </div>
      )}

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          icon={Users}
          label="Unique visitors"
          value={formatNumber(kpis.uniqueVisitors)}
          sub={`${formatNumber(kpis.sessions)} sessions · ${formatPercent(kpis.authenticatedShare)} signed in`}
        />
        <Kpi
          icon={Clock}
          label="Avg. session"
          value={formatDuration(kpis.avgSessionDuration)}
          sub={`Bounce rate ${formatPercent(kpis.bounceRate)}`}
        />
        <Kpi
          icon={FileText}
          label="Top page"
          value={topPage ? formatNumber(topPage.views) : "—"}
          sub={topPage ? `${topPage.path} · ${formatNumber(kpis.pageViews)} views total` : "No page views yet"}
        />
        <Kpi
          icon={Globe2}
          label="Top location"
          value={topCountry ? `${flag(topCountry.country)} ${formatNumber(topCountry.visitors)}` : "—"}
          sub={
            topCountry ? `${countryName(topCountry.country)} · ${data.countries.length} countries` : "No visitors yet"
          }
        />
      </div>

      {/* Traffic + countries */}
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardTitle icon={Activity}>Traffic</CardTitle>
          <TrafficChart data={data.series} />
        </Card>
        <Card>
          <CardTitle icon={Globe2} hint="Unique visitors">
            Countries
          </CardTitle>
          <CountryChart data={data.countries} />
        </Card>
      </div>

      {/* Pages + devices */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardTitle icon={Eye} hint="Views · visitors">
            Top pages
          </CardTitle>
          <RankList
            empty="No page views for this period."
            items={data.topPages.map((p) => ({
              key: p.path,
              label: <span className="font-mono text-xs">{p.path}</span>,
              value: p.views,
              sub: `· ${formatNumber(p.visitors)}`,
            }))}
          />
        </Card>
        <Card>
          <CardTitle icon={MousePointerClick} hint="Sessions">
            Devices & browsers
          </CardTitle>
          <RankList
            empty="No sessions yet."
            items={[
              ...data.devices.map((d) => ({
                key: `d-${d.device}`,
                label: <span className="capitalize">{d.device}</span>,
                value: d.sessions,
              })),
              ...data.browsers.map((b) => ({ key: `b-${b.browser}`, label: b.browser, value: b.sessions })),
            ]}
          />
        </Card>
      </div>

      {/* Short links (shares): clicks, people, top links */}
      <ShortLinksPanel stats={shortLinks} />

      {/* Referral links and ad-free rewards */}
      <ReferralPanel stats={referrals} />

      {/* Visitors */}
      <Card>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Visitor type"
            className="flex rounded-xl border border-line-strong bg-tint p-1"
          >
            {(
              [
                { key: "anonymous", label: "Anonymous visitors", icon: Globe2, count: data.anonymous.length },
                {
                  key: "authenticated",
                  label: "Authenticated users",
                  icon: UserCheck,
                  count: data.authenticated.length,
                },
              ] as const
            ).map(({ key, label, icon: Icon, count }) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold transition-colors",
                  tab === key ? "bg-surface text-foreground shadow" : "text-fg-muted hover:text-foreground",
                )}
              >
                <Icon className={cn("h-3.5 w-3.5", tab === key && "text-brand")} aria-hidden />
                {label}
                <span className="rounded-md bg-tint-strong px-1.5 py-0.5 text-[10px]">{formatNumber(count)}</span>
              </button>
            ))}
          </div>
          <p className="text-[11px] text-fg-subtle">IPs are masked (last block removed) and never stored in full.</p>
        </div>
        <div role="tabpanel">
          {tab === "anonymous" ? (
            <VisitorsTable key="anonymous" kind="anonymous" rows={data.anonymous} />
          ) : (
            <VisitorsTable key="authenticated" kind="authenticated" rows={data.authenticated} />
          )}
        </div>
      </Card>
    </div>
  );
}
