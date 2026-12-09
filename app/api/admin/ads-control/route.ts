import { headers } from "next/headers";
import { readAdControlFresh, readAdControlLog, saveAdControl } from "@/lib/ad-control/server";
import { defaultConfig, validateConfig } from "@/lib/ad-control/types";
import { checkAnalyticsAdmin } from "@/lib/analytics/admin";
import { clientIpFromHeaders } from "@/lib/analytics/ip";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store, max-age=0" };

/** Admin only (Clerk user id + verified email, lib/analytics/admin.ts). */
async function admin() {
  const access = await checkAnalyticsAdmin();
  return access.status === "admin" ? access.userId : null;
}
const forbidden = () => Response.json({ ok: false, error: "FORBIDDEN" }, { status: 403, headers: NO_STORE });

/** GET → { config, log, you: { userId, ip } } (fresh from Firestore). */
export async function GET() {
  const adminId = await admin();
  if (!adminId) return forbidden();
  const [config, log, h] = await Promise.all([readAdControlFresh(), readAdControlLog(), headers()]);
  return Response.json({ ok: true, config, log, you: { userId: adminId, ip: clientIpFromHeaders(h) } }, { headers: NO_STORE });
}

/** PUT { global, rules, smartlink } → "Apply changes" (checked here, then saved). */
export async function PUT(request: Request) {
  const adminId = await admin();
  if (!adminId) return forbidden();
  const result = validateConfig(await request.json().catch(() => null));
  if (!result.ok) return Response.json(result, { status: 400, headers: NO_STORE });
  const config = await saveAdControl(result.config, adminId, "apply");
  return Response.json({ ok: true, config, log: await readAdControlLog() }, { headers: NO_STORE });
}

/** DELETE → "Reset to default": every format back on, no rules, Smartlinks 2/1 · 10 s +5 s. */
export async function DELETE() {
  const adminId = await admin();
  if (!adminId) return forbidden();
  const config = await saveAdControl(defaultConfig(), adminId, "reset");
  return Response.json({ ok: true, config, log: await readAdControlLog() }, { headers: NO_STORE });
}
