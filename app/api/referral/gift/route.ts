import { auth } from "@clerk/nextjs/server";
import { claimGift, dashboardOf } from "@/lib/referral/server";

export const dynamic = "force-dynamic";

/** POST /api/referral/gift { kind: "daily" | "weekly" } — cooldowns checked on the server. */
export async function POST(request: Request) {
  const { userId } = await auth();
  if (!userId) return Response.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { kind?: string } | null;
  if (body?.kind !== "daily" && body?.kind !== "weekly")
    return Response.json({ ok: false, error: "INVALID" }, { status: 400 });
  const result = await claimGift(userId, body.kind);
  if (!result.ok) return Response.json(result, { status: 409 });
  return Response.json(
    { ok: true, dashboard: dashboardOf(result.account) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
