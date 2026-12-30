import { getMediaInteraction } from "@/action/stream-actions";
import { MEDIA_TYPES, type MediaType } from "@/lib/media-interactions";

/**
 * GET /api/media/interaction?type=TV_SHOW&id=1399&s=1&e=2 → MediaInteraction
 *
 * Counts + the signed-in user's like / favorite for the player's action bar,
 * loaded by the browser after the page shows (components/player/actions).
 * Crawlers get zeros without any Firestore read (see getMediaInteraction).
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const type = params.get("type") as MediaType | null;
  const num = (key: string) => (params.has(key) ? Number(params.get(key)) : null);
  const interaction = await getMediaInteraction({
    mediaId: params.get("id") ?? "",
    type: type && MEDIA_TYPES.includes(type) ? type : ("" as MediaType),
    season: num("s"),
    episode: num("e"),
  });
  // Contains the user's own reaction: never shared through a cache.
  return Response.json(interaction, { headers: { "Cache-Control": "private, no-store" } });
}
