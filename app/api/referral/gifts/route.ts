import { auth } from "@clerk/nextjs/server";
import { getGiftState } from "@/lib/referral/server";

export const dynamic = "force-dynamic";

/**
 * GET /api/referral/gifts → the floating gift button's state for the signed-in
 * member: { signedIn, dailyInMs, weeklyInMs, bankedMinutes, adFreeRemainingMs }
 * (server clock; 0 ms = ready now). Signed-out visitors: { signedIn: false }.
 */
export async function GET() {
  const headers = { "Cache-Control": "private, no-store, max-age=0" };
  const { userId } = await auth();
  if (!userId) return Response.json({ signedIn: false }, { headers });
  const state = await getGiftState(userId).catch(() => null);
  if (!state) return Response.json({ signedIn: true, error: "UNAVAILABLE" }, { status: 503, headers });
  return Response.json({ signedIn: true, ...state }, { headers });
}
