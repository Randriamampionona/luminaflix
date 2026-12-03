import { auth } from "@clerk/nextjs/server";
import { isAdminUserId } from "@/lib/analytics/admin";
import { clientIpFromHeaders, hashIp } from "@/lib/analytics/ip";
import { lookupVpn } from "@/lib/analytics/vpn";
import { getAdFreeUntil } from "@/lib/referral/server";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store, max-age=0" };

/**
 * GET /api/access-check → { exempt, vpn } for components/ads/access-guard.tsx.
 * - exempt: "admin" or "ad-free" (a member with ad-free time running, from the
 *   server's clock) — they are never blocked; null for everyone else.
 * - vpn: the visitor's IP is a known VPN / proxy / data-center address
 *   (proxycheck.io, cached 24 h per IP and shared with the analytics).
 *   Unknown (quota reached, timeout) counts as "no VPN".
 * ACCESS_GUARD=off turns the whole guard off (no rebuild needed).
 */
export async function GET(request: Request) {
  if (process.env.ACCESS_GUARD === "off") return Response.json({ disabled: true }, { headers: NO_STORE });

  const { userId } = await auth().catch(() => ({ userId: null }));
  if (isAdminUserId(userId)) return Response.json({ exempt: "admin", vpn: false }, { headers: NO_STORE });
  if (userId) {
    const until = await getAdFreeUntil(userId).catch(() => 0);
    if (until > Date.now()) return Response.json({ exempt: "ad-free", vpn: false }, { headers: NO_STORE });
  }

  const ip = clientIpFromHeaders(request.headers);
  const vpn = process.env.VPN_BLOCK === "off" ? null : await lookupVpn(ip, hashIp(ip));
  return Response.json({ exempt: null, vpn: vpn?.detected === true }, { headers: NO_STORE });
}
