import { auth, currentUser } from "@clerk/nextjs/server";
import { headers } from "next/headers";
import { activateAdFree, claimGift, dashboardOf, getOrCreateAccount, ipHashOf } from "@/lib/referral/server";

export const dynamic = "force-dynamic";

type Kind = "daily" | "weekly";
const isKind = (value: unknown): value is Kind => value === "daily" || value === "weekly";

/**
 * POST /api/referral/gift — cooldowns checked on the server.
 * - { kind: "daily" | "weekly" }: one gift, added to the bank (/referral/me).
 * - { kinds: [...], activate: true }: every listed gift that is ready, then the
 *   whole bank starts at once (floating gift button: "Claim and start now").
 * The member's referral account is created on the way if they never opened /referral/me.
 */
export async function POST(request: Request) {
  const { userId } = await auth();
  if (!userId) return Response.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { kind?: unknown; kinds?: unknown; activate?: unknown } | null;
  const kinds = [...new Set(Array.isArray(body?.kinds) ? body.kinds : [body?.kind])].filter(isKind);
  if (kinds.length === 0) return Response.json({ ok: false, error: "INVALID" }, { status: 400 });

  const [user, h] = await Promise.all([currentUser(), headers()]);
  const name = user?.username || [user?.firstName, user?.lastName].filter(Boolean).join(" ") || "Membre";
  let account = await getOrCreateAccount(userId, name, ipHashOf(h) ?? undefined);

  let claimed = 0;
  let lastError: Awaited<ReturnType<typeof claimGift>> | null = null;
  for (const kind of kinds) {
    const result = await claimGift(userId, kind);
    if (result.ok) {
      claimed += 1;
      account = result.account;
    } else lastError = result;
  }
  if (claimed === 0) return Response.json(lastError ?? { ok: false, error: "COOLDOWN" }, { status: 409 });

  if (body?.activate === true) {
    const started = await activateAdFree(userId);
    if (started.ok) account = started.account;
  }
  return Response.json(
    { ok: true, claimed, dashboard: dashboardOf(account) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
