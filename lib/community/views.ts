import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Community video views. A view counts only after the visitor clicked Play and
 * kept watching for 30 s, and that rule is enforced here, not in the browser:
 *
 *  1. Play clicked → POST /api/community/views { id, step: "start" }
 *     → a signed ticket (video + visitor + start time). Nothing is stored.
 *  2. 30 s of watching → POST … { id, step: "count", ticket }
 *     → the ticket must be ours, for this video and this visitor, and at least
 *       30 s old; then one view per viewer per video per 24 h
 *       (recordCommunityView in lib/community/server.ts).
 *
 * The visitor is the "lf_vid" cookie (random id, httpOnly, also used by referrals).
 */
export const MIN_WATCH_MS = 30_000;
const TICKET_TTL_MS = 6 * 3600_000;
export const VISITOR_COOKIE = "lf_vid";

const secret = () => process.env.ANALYTICS_SALT || process.env.CLERK_SECRET_KEY || "luminaflix-views";
const sign = (payload: string) => createHmac("sha256", secret()).update(payload).digest("base64url").slice(0, 32);
const payloadOf = (videoId: string, visitorId: string, startedAt: number) =>
  `view.v1|${videoId}|${visitorId}|${startedAt}`;

export const isVisitorId = (value: string | undefined): value is string => !!value && /^[a-f0-9]{32}$/.test(value);
export const newVisitorId = () => randomBytes(16).toString("hex");

/** "<start ms>.<signature>" — can't be forged or moved to another video / visitor. */
export function createViewTicket(videoId: string, visitorId: string, now = Date.now()) {
  return `${now}.${sign(payloadOf(videoId, visitorId, now))}`;
}

/** How long ago the ticket was issued (ms), or null when it isn't a valid ticket for this video and visitor. */
export function viewTicketAge(ticket: unknown, videoId: string, visitorId: string, now = Date.now()) {
  if (typeof ticket !== "string") return null;
  const [at, signature] = ticket.split(".");
  if (!at || !signature || !/^\d{13}$/.test(at)) return null;
  const startedAt = Number(at);
  const age = now - startedAt;
  if (age < 0 || age > TICKET_TTL_MS) return null;
  const expected = Buffer.from(sign(payloadOf(videoId, visitorId, startedAt)));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given) ? age : null;
}
