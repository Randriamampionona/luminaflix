import { auth } from "@clerk/nextjs/server";
import { cookies } from "next/headers";
import { createRateLimiter } from "@/lib/rate-limit";
import { ipHashOf, recordVisit } from "@/lib/referral/server";

export const dynamic = "force-dynamic";

const BOT =
  /bot|crawl|spider|slurp|facebookexternalhit|whatsapp|telegram|preview|headless|python|curl|wget|httpclient/i;
/** 30 reports per IP per hour. */
const isLimited = createRateLimiter({ max: 30, windowMs: 60 * 60 * 1000 });

/**
 * POST /api/referral/visit — sent once by the page after arriving through a
 * referral link (/r/CODE). All checks are here: code, freshness (1 h), bots,
 * one count per visitor per referrer (IP hash + visitor id), never the owner.
 */
export async function POST(request: Request) {
  const jar = await cookies();
  const clear = () => {
    jar.delete("lf_ref");
    jar.delete("lf_ref_pending");
  };
  const [code, at] = (jar.get("lf_ref")?.value ?? "").split(".");
  const visitorId = jar.get("lf_vid")?.value ?? "";
  const ipHash = ipHashOf(request.headers);
  clear();
  if (!code || !visitorId || !/^[a-f0-9]{32}$/.test(visitorId) || Date.now() - Number(at) > 3600_000) {
    return Response.json({ ok: false, result: "invalid" });
  }
  if (BOT.test(request.headers.get("user-agent") ?? "")) return Response.json({ ok: false, result: "invalid" });
  if (isLimited(ipHash ?? visitorId)) return Response.json({ ok: false, result: "invalid" }, { status: 429 });
  try {
    const { userId } = await auth();
    const result = await recordVisit({ code, ipHash, visitorId, visitorUserId: userId });
    return Response.json({ ok: result === "credited", result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[referral] visit failed", error);
    return Response.json({ ok: false, result: "invalid" }, { status: 500 });
  }
}
