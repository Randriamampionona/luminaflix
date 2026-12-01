import { auth } from "@clerk/nextjs/server";
import { getAdFreeUntil } from "@/lib/referral/server";

export const dynamic = "force-dynamic";

/**
 * GET /api/referral/status → { adFreeRemainingMs } — how long the signed-in
 * member stays ad-free, from the server's clock (0 for everyone else).
 */
export async function GET() {
  const { userId } = await auth();
  const until = userId ? await getAdFreeUntil(userId) : 0;
  return Response.json(
    { adFreeRemainingMs: Math.max(0, until - Date.now()) },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
