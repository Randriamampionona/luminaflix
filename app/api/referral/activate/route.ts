import { auth } from "@clerk/nextjs/server";
import { activateAdFree, dashboardOf } from "@/lib/referral/server";

export const dynamic = "force-dynamic";

/** POST /api/referral/activate — starts the banked ad-free time (server clock). */
export async function POST() {
  const { userId } = await auth();
  if (!userId) return Response.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });
  const result = await activateAdFree(userId);
  if (!result.ok) return Response.json(result, { status: 409 });
  return Response.json(
    { ok: true, dashboard: dashboardOf(result.account) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
