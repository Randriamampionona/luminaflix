import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { publicUrl } from "@/lib/public-origin";
import { isReferralCode } from "@/lib/referral/server";

export const dynamic = "force-dynamic";

/**
 * GET /r/AB12CD34 — a member's referral link. Remembers the code (httpOnly
 * cookie, 1 h) and goes to the home page; the visit itself is reported by the
 * page's script (POST /api/referral/visit), so robots that don't run scripts
 * (link previews, crawlers) never count.
 */
export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = await params;
  const code = raw.toUpperCase();
  const response = NextResponse.redirect(publicUrl("/", request.headers), 307);
  if (!isReferralCode(code)) return response;
  const jar = await cookies();
  const secure = process.env.NODE_ENV === "production";
  response.cookies.set("lf_ref", `${code}.${Date.now()}`, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    maxAge: 3600,
    path: "/",
  });
  response.cookies.set("lf_ref_pending", "1", { sameSite: "lax", secure, maxAge: 3600, path: "/" });
  // Visitor id (with the IP, it makes a visit unique per referrer).
  if (!jar.get("lf_vid")) {
    response.cookies.set("lf_vid", randomBytes(16).toString("hex"), {
      httpOnly: true,
      sameSite: "lax",
      secure,
      maxAge: 60 * 60 * 24 * 730,
      path: "/",
    });
  }
  return response;
}
