import { auth } from "@clerk/nextjs/server";
import { cookies } from "next/headers";
import { clientIpFromHeaders, hashIp } from "@/lib/analytics/ip";
import { isBot } from "@/lib/analytics/user-agent";
import { recordCommunityView } from "@/lib/community/server";
import { isCommunityId } from "@/lib/community/types";
import {
  createViewTicket,
  isVisitorId,
  MIN_WATCH_MS,
  newVisitorId,
  VISITOR_COOKIE,
  viewTicketAge,
} from "@/lib/community/views";
import { createRateLimiter } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
/** 60 requests per IP per minute. */
const isLimited = createRateLimiter({ max: 60, windowMs: 60_000 });
/** At most 20 counted views per IP per video per 24 h (shared mobile IPs, scripts). */
const ipCapped = createRateLimiter({ max: 20, windowMs: 24 * 3600_000 });

/**
 * POST /api/community/views — community video views (lib/community/views.ts).
 *   { id, step: "start" }          Play clicked → { ok, ticket }
 *   { id, step: "count", ticket }  after 30 s of watching → { ok, counted, views }
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { id?: unknown; step?: unknown; ticket?: unknown } | null;
  const id = typeof body?.id === "string" ? body.id : "";
  if (!isCommunityId(id) || (body?.step !== "start" && body?.step !== "count")) {
    return Response.json({ ok: false, error: "INVALID" }, { status: 400, headers: NO_STORE });
  }
  if (isBot(request.headers.get("user-agent"))) return Response.json({ ok: false }, { headers: NO_STORE });
  const ipHash = hashIp(clientIpFromHeaders(request.headers));
  if (isLimited(ipHash)) return Response.json({ ok: false, error: "RATE_LIMITED" }, { status: 429, headers: NO_STORE });

  const jar = await cookies();
  const cookie = jar.get(VISITOR_COOKIE)?.value;

  if (body.step === "start") {
    const visitorId = isVisitorId(cookie) ? cookie : newVisitorId();
    if (visitorId !== cookie) {
      jar.set(VISITOR_COOKIE, visitorId, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: 60 * 60 * 24 * 730,
        path: "/",
      });
    }
    return Response.json({ ok: true, ticket: createViewTicket(id, visitorId) }, { headers: NO_STORE });
  }

  // step "count": a ticket of this visitor for this video, issued at least 30 s ago.
  const age = isVisitorId(cookie) ? viewTicketAge(body.ticket, id, cookie) : null;
  if (age === null) return Response.json({ ok: false, error: "INVALID_TICKET" }, { status: 400, headers: NO_STORE });
  if (age < MIN_WATCH_MS - 500) {
    return Response.json({ ok: false, error: "TOO_EARLY" }, { status: 400, headers: NO_STORE });
  }
  if (ipCapped(`${id}:${ipHash}`)) return Response.json({ ok: true, counted: false, views: null }, { headers: NO_STORE });
  try {
    const { userId } = await auth();
    const result = await recordCommunityView(id, userId ? `u:${userId}` : `v:${cookie}`);
    if (!result) return Response.json({ ok: false, error: "NOT_FOUND" }, { status: 404, headers: NO_STORE });
    return Response.json({ ok: true, ...result }, { headers: NO_STORE });
  } catch (error) {
    console.error("[community] view failed", error);
    return Response.json({ ok: false, error: "FAILED" }, { status: 500, headers: NO_STORE });
  }
}
