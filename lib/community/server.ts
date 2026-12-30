import "server-only";
import { createHash, randomInt } from "node:crypto";
import admin from "firebase-admin";
import { revalidateTag, unstable_cache } from "next/cache";
import { cache } from "react";
import { getDb, logFirebaseError } from "@/lib/firebase-admin";
import type { CommunityCategory, CommunityStatus, CommunityVideo } from "./types";

/**
 * Firestore storage of community uploads. Only metadata is stored — the video
 * itself lives on DoodStream (file code + embed URL).
 *
 *   COMMUNITY_VIDEOS/{com_id}   the upload (see CommunityVideo)
 *   COMMUNITY_POSTERS/{com_id}  uploaded poster, small WebP as base64 (served by /api/community/poster/[id])
 *   COMMUNITY_VIEWS_SEEN/{hash} last counted view of a viewer on a video ({ videoId, at, expireAt }),
 *                               the video's counter being COMMUNITY_VIDEOS/{com_id}.views
 *
 * Queries use a single equality filter (no composite index needed); sorting
 * is done here.
 */
const VIDEOS = "COMMUNITY_VIDEOS";
const POSTERS = "COMMUNITY_POSTERS";
const VIEWS_SEEN = "COMMUNITY_VIEWS_SEEN";
/** A viewer adds at most one view per video per 24 h. */
const VIEW_REPEAT_MS = 24 * 3600_000;
const COMMUNITY_TAG = "community";

const byNewest = (a: CommunityVideo, b: CommunityVideo) => b.createdAt.localeCompare(a.createdAt);

/** A new unique id like TMDB's, prefixed: com_1560520. */
export async function newCommunityId() {
  const db = getDb();
  for (let i = 0; i < 8; i++) {
    const id = `com_${randomInt(1_000_000, 9_999_999)}`;
    const snap = await db.collection(VIDEOS).doc(id).get();
    if (!snap.exists) return id;
  }
  throw new Error("Could not allocate a community id");
}

export async function createCommunityVideo(video: CommunityVideo, poster: string | null) {
  const db = getDb();
  const batch = db.batch();
  batch.set(db.collection(VIDEOS).doc(video.id), { ...video, searchText: searchTextOf(video) });
  if (poster) batch.set(db.collection(POSTERS).doc(video.id), { data: poster, createdAt: video.createdAt });
  await batch.commit();
  revalidateTag(COMMUNITY_TAG, { expire: 0 });
}

function searchTextOf(v: Pick<CommunityVideo, "title" | "seriesTitle" | "cast" | "description">) {
  return normalize([v.title, v.seriesTitle, v.cast].filter(Boolean).join(" "));
}

const normalize = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function fromDoc(data: FirebaseFirestore.DocumentData): CommunityVideo {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { searchText, ...video } = data;
  return video as CommunityVideo;
}

async function listByStatus(status: CommunityStatus, limit = 1000) {
  const snap = await getDb().collection(VIDEOS).where("status", "==", status).limit(limit).get();
  return snap.docs.map((d) => fromDoc(d.data())).sort(byNewest);
}

/**
 * Approved uploads, newest first. Reads every approved document, so cached
 * 10 min (crawlers keep the home / search pages busy all day); refreshed at
 * once on every upload and review anyway.
 */
export const getApprovedCommunity = unstable_cache(
  async () => {
    try {
      return await listByStatus("approved");
    } catch (error) {
      logFirebaseError("community", error);
      return [] as CommunityVideo[];
    }
  },
  ["community-approved-v1"],
  { revalidate: 600, tags: [COMMUNITY_TAG] },
);

/** Approved uploads filtered by category and text. */
export async function findApprovedCommunity({ category, query }: { category?: CommunityCategory; query?: string }) {
  const words = normalize(query ?? "")
    .split(" ")
    .filter(Boolean);
  const all = await getApprovedCommunity();
  return all.filter((v) => {
    if (category && v.category !== category) return false;
    if (!words.length) return true;
    const text = searchTextOf(v);
    return words.every((w) => text.includes(w));
  });
}

/** One upload. Deduplicated per request: the page and its metadata share 1 read. */
export const getCommunityVideo = cache(async (id: string) => {
  try {
    const snap = await getDb().collection(VIDEOS).doc(id).get();
    return snap.exists ? fromDoc(snap.data()!) : null;
  } catch (error) {
    logFirebaseError("community", error);
    return null;
  }
});

export async function getCommunityVideos(ids: string[]) {
  if (!ids.length) return [] as CommunityVideo[];
  const db = getDb();
  const snaps = await db.getAll(...ids.map((id) => db.collection(VIDEOS).doc(id)));
  return snaps.filter((s) => s.exists).map((s) => fromDoc(s.data()!));
}

export async function getCommunityPoster(id: string) {
  const snap = await getDb().collection(POSTERS).doc(id).get();
  const data = snap.data()?.data;
  return typeof data === "string" ? data : null;
}

/** A member's own uploads (any status), newest first — "My shares" on the upload page. */
export async function getUploaderCommunity(userId: string) {
  try {
    const snap = await getDb().collection(VIDEOS).where("uploaderId", "==", userId).limit(100).get();
    return snap.docs.map((d) => fromDoc(d.data())).sort(byNewest);
  } catch (error) {
    logFirebaseError("community", error);
    return [] as CommunityVideo[];
  }
}

/** Admin dashboard: every upload by status + counts. */
export async function getCommunityReviewData() {
  const [pending, approved, rejected] = await Promise.all([
    listByStatus("pending"),
    listByStatus("approved"),
    listByStatus("rejected", 200),
  ]);
  return {
    pending,
    approved,
    rejected,
    counts: {
      pending: pending.length,
      approved: approved.length,
      rejected: rejected.length,
      total: pending.length + approved.length + rejected.length,
    },
  };
}

export async function updateCommunityVideo(
  id: string,
  patch: Partial<Pick<CommunityVideo, "status" | "adult" | "reviewedAt">> & { reviewedBy?: string },
) {
  await getDb().collection(VIDEOS).doc(id).update(patch);
  revalidateTag(COMMUNITY_TAG, { expire: 0 });
}

/**
 * Adds one view to an approved upload, unless this viewer (user id, else
 * visitor cookie) already counted one on it in the last 24 h. The caller has
 * checked the 30 s of watching (lib/community/views.ts). Returns the counter,
 * or null when the video doesn't exist / isn't approved.
 */
export async function recordCommunityView(videoId: string, viewerKey: string) {
  const db = getDb();
  const videoRef = db.collection(VIDEOS).doc(videoId);
  const seenRef = db
    .collection(VIEWS_SEEN)
    .doc(createHash("sha256").update(`${videoId}|${viewerKey}`).digest("hex").slice(0, 32));
  return db.runTransaction(async (tx) => {
    const [video, seen] = await Promise.all([tx.get(videoRef), tx.get(seenRef)]);
    if (!video.exists || video.data()?.status !== "approved") return null;
    const views = Number(video.data()?.views) || 0;
    const now = Date.now();
    if (now - (Number(seen.data()?.at) || 0) < VIEW_REPEAT_MS) return { counted: false, views };
    // expireAt: lets a Firestore TTL policy delete old entries (optional).
    tx.set(seenRef, { videoId, at: now, expireAt: admin.firestore.Timestamp.fromMillis(now + VIEW_REPEAT_MS) });
    tx.update(videoRef, { views: admin.firestore.FieldValue.increment(1) });
    return { counted: true, views: views + 1 };
  });
}
