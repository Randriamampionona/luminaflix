import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import AdsControlPanel from "@/components/admin/ads-control-panel";
import AnalyticsForbidden from "@/components/analytics/forbidden";
import { PageShell } from "@/components/layout/page-shell";
import { readAdControlFresh, readAdControlLog } from "@/lib/ad-control/server";
import { checkAnalyticsAdmin } from "@/lib/analytics/admin";
import { clientIpFromHeaders } from "@/lib/analytics/ip";

export const dynamic = "force-dynamic";
/** Server time when the page was made (the panel's starting clock). */
const serverClock = () => Date.now();

export const metadata: Metadata = { title: "Ads control", robots: { index: false, follow: false } };

/**
 * /admin-ads-control — admin only (Clerk user id + verified email, same rule as
 * /analytics; proxy.ts already requires a signed-in visitor for /admin*).
 * Turns ad networks off for everyone or for some user ids / IPs (for good or
 * until a date), and sets the Smartlink cycle. Saved in Firestore and enforced
 * by the server (GET /api/access-check). The admin never gets ads or
 * Smartlinks, and this page is excluded from Smartlinks anyway.
 */
export default async function AdsControlPage() {
  const access = await checkAnalyticsAdmin();
  if (access.status === "signed-out") redirect("/sign-in?redirect_url=%2Fadmin-ads-control");
  if (access.status === "forbidden") {
    return (
      <PageShell>
        <AnalyticsForbidden />
      </PageShell>
    );
  }
  const [config, log, h] = await Promise.all([readAdControlFresh(), readAdControlLog(), headers()]);
  return (
    <PageShell>
      <AdsControlPanel
        initial={config}
        initialLog={log}
        you={{ userId: access.userId, ip: clientIpFromHeaders(h) }}
        serverNow={serverClock()}
      />
    </PageShell>
  );
}
