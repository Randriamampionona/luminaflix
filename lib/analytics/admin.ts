import "server-only";
import { currentUser } from "@clerk/nextjs/server";

/**
 * The admin pages are reserved to the owner's account. Both the Clerk user id
 * AND the primary email must match.
 * Built-in: the current account. ANALYTICS_ADMIN_USER_ID / ANALYTICS_ADMIN_EMAIL
 * can add more (comma-separated) — they add to the built-in values, so an old
 * id left in the server's .env can't lock the owner out.
 */
const list = (value: string | undefined) =>
  (value ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
const ADMIN_USER_IDS = new Set(["user_3LKfgzfi1sGtAXLRWmYPwjiSPTx", ...list(process.env.ANALYTICS_ADMIN_USER_ID)]);
const ADMIN_EMAILS = new Set(
  ["tojorandria474@gmail.com", ...list(process.env.ANALYTICS_ADMIN_EMAIL)].map((e) => e.toLowerCase()),
);

type AdminCheck = { status: "admin"; userId: string } | { status: "signed-out" } | { status: "forbidden" };

export async function checkAnalyticsAdmin(): Promise<AdminCheck> {
  const user = await currentUser();
  if (!user) return { status: "signed-out" };

  const primaryEmail =
    user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId)?.emailAddress?.toLowerCase() ?? "";
  const emailVerified =
    user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId)?.verification?.status === "verified";

  return ADMIN_USER_IDS.has(user.id) && ADMIN_EMAILS.has(primaryEmail) && emailVerified
    ? { status: "admin", userId: user.id }
    : { status: "forbidden" };
}

/**
 * Quick check from the session only (no Clerk API call) — used to hide the
 * admin from the visitor stats and to show the admin links in the menu.
 * The admin pages themselves still run the full check above.
 */
export function isAdminUserId(userId: string | null | undefined) {
  return !!userId && ADMIN_USER_IDS.has(userId);
}

/**
 * Cookie set on the admin's browsers: visits stay out of the stats even when
 * the admin is signed out on that device.
 */
export const ADMIN_NO_TRACK_COOKIE = "lf_no_track";
