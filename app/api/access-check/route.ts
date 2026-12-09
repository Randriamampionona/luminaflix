import { auth } from "@clerk/nextjs/server";
import { readAdControl } from "@/lib/ad-control/server";
import { allOff, AD_UNITS, effectiveUnits } from "@/lib/ad-control/types";
import { isAdminUserId } from "@/lib/analytics/admin";
import { clientIpFromHeaders, hashIp } from "@/lib/analytics/ip";
import { lookupVpn } from "@/lib/analytics/vpn";
import { getAdFreeUntil } from "@/lib/referral/server";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store, max-age=0" };

/**
 * GET /api/access-check — asked once per page load by the browser
 * (lib/ad-control/client.ts). Everything is decided here, on the server:
 * - ads: which ad formats this visitor gets (/admin-ads-control: global
 *   switches, rules on their user id / IP, end dates) and the Smartlink cycle.
 *   The admin and members with ad-free time running get none.
 * - exempt: "admin", "ad-free" or "ads-off" (every format is off for them) —
 *   the ad blocker / VPN screen never shows for them; null for everyone else.
 * - vpn: the IP is a known VPN / proxy / data-center address (proxycheck.io,
 *   cached 24 h per IP, shared with the analytics). Unknown counts as "no VPN".
 * - disabled: ACCESS_GUARD=off (the ad blocker / VPN screen is turned off).
 */
export async function GET(request: Request) {
  const disabled = process.env.ACCESS_GUARD === "off";
  const [session, config] = await Promise.all([auth().catch(() => ({ userId: null })), readAdControl()]);
  const userId = session.userId ?? null;
  const ip = clientIpFromHeaders(request.headers);
  const reply = (body: object) => Response.json({ disabled, ...body }, { headers: NO_STORE });

  if (isAdminUserId(userId)) {
    return reply({ exempt: "admin", vpn: false, ads: { units: allOff(), smartlink: config.smartlink } });
  }
  if (userId) {
    const until = await getAdFreeUntil(userId).catch(() => 0);
    if (until > Date.now()) return reply({ exempt: "ad-free", vpn: false, ads: { units: allOff(), smartlink: config.smartlink } });
  }

  const units = effectiveUnits(config, { userId, ip });
  const ads = { units, smartlink: config.smartlink };
  if (!AD_UNITS.some((u) => units[u])) return reply({ exempt: "ads-off", vpn: false, ads });

  const vpn = disabled || process.env.VPN_BLOCK === "off" ? null : await lookupVpn(ip, hashIp(ip));
  return reply({ exempt: null, vpn: vpn?.detected === true, ads });
}
