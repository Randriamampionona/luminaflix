"use client";

import { CalendarDays, Gift, Link2, MousePointerClick, Timer, Users, Zap } from "lucide-react";
import type { ReferralStats } from "@/lib/referral/server";
import { ClicksChart } from "./charts";
import { formatNumber } from "./format";
import { Card, CardTitle, Kpi, RankList } from "./ui";

const hours = (minutes: number) =>
  minutes >= 60 ? `${formatNumber(Math.round(minutes / 6) / 10)} h` : `${minutes} min`;

/** /analytics — referral links and ad-free rewards for the selected period. */
export default function ReferralPanel({ stats }: { stats: ReferralStats | null }) {
  if (!stats) return null;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 px-1">
        <Gift className="h-4 w-4 text-fuchsia-500" aria-hidden />
        <h2 className="text-sm font-black tracking-tight text-foreground">Referrals & ad-free rewards</h2>
        <span className="text-[11px] text-fg-subtle">
          · unique visits through members&apos; links (/r/CODE), gifts and ad-free time used
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          icon={MousePointerClick}
          label="Referral visits"
          value={formatNumber(stats.visits)}
          sub={`${formatNumber(stats.credited)} credited · ${formatNumber(stats.locked)} during a countdown · ${formatNumber(stats.capped)} over the daily cap`}
        />
        <Kpi icon={Timer} label="Minutes earned" value={hours(stats.minutesEarned)} sub="By referrals, this period" />
        <Kpi
          icon={Gift}
          label="Gifts opened"
          value={formatNumber(stats.dailyGifts + stats.weeklyGifts)}
          sub={`${formatNumber(stats.dailyGifts)} daily · ${formatNumber(stats.weeklyGifts)} weekly`}
        />
        <Kpi
          icon={Zap}
          label="Ad-free now"
          value={formatNumber(stats.adFreeNow)}
          sub={`${formatNumber(stats.activations)} activations (${hours(stats.minutesActivated)}) · ${formatNumber(stats.members)} members`}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card>
          <CardTitle icon={CalendarDays} hint="purple = visits · cyan = credited">
            Referral visits per day
          </CardTitle>
          <ClicksChart data={stats.perDay} />
        </Card>
        <Card>
          <CardTitle icon={Users} hint="this period">
            Top referrers
          </CardTitle>
          <RankList
            empty="No referral visits in this period."
            items={stats.top.map((r) => ({
              key: r.userId,
              label: (
                <span className="flex items-center gap-2">
                  <Link2 className="h-3.5 w-3.5 text-fg-faint" aria-hidden />
                  <span className="truncate">{r.name}</span>
                  <span className="font-mono text-[10px] text-fg-faint">{r.code}</span>
                  {r.active && (
                    <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-black text-emerald-600 uppercase dark:text-emerald-400">
                      ad-free
                    </span>
                  )}
                </span>
              ),
              value: r.visits,
              sub: `${r.credited} credited`,
            }))}
          />
        </Card>
      </div>
    </div>
  );
}
