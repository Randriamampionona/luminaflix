"use client";

import { useEffect, useState } from "react";
import { Skeleton } from "@/components/layout/skeletons";
import { useMediaActions } from "@/hooks/use-media-actions";
import { isBot } from "@/lib/analytics/user-agent";
import { EMPTY_INTERACTION, type MediaInteraction, type MediaRef } from "@/lib/media-interactions";
import DislikeButton from "./dislike-button";
import FavoriteButton from "./favorite-button";
import LikeButton from "./like-button";

interface PlayerActionsProps {
  mediaRef: MediaRef;
}

/**
 * Loads the counts from the browser (GET /api/media/interaction), not while
 * the page renders on the server. Crawlers (GPTBot, ClaudeBot, Googlebot…)
 * open thousands of player pages a day: rendered on the server, each one cost
 * a Firestore read. Crawlers don't run this code (or are recognised and
 * skipped, here and on the server), so their visits cost nothing.
 */
function useInteraction({ mediaId, type, season, episode }: MediaRef) {
  const [interaction, setInteraction] = useState<MediaInteraction | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const load: Promise<MediaInteraction> =
      isBot(navigator.userAgent) || navigator.webdriver
        ? Promise.resolve(EMPTY_INTERACTION)
        : fetch(
            `/api/media/interaction?${new URLSearchParams({
              type,
              id: mediaId,
              ...(season != null ? { s: String(season) } : {}),
              ...(episode != null ? { e: String(episode) } : {}),
            })}`,
            { cache: "no-store", signal: controller.signal },
          )
            .then((res) => (res.ok ? (res.json() as Promise<MediaInteraction>) : EMPTY_INTERACTION))
            .catch(() => EMPTY_INTERACTION);
    load.then((value) => {
      if (!controller.signal.aborted) setInteraction(value);
    });
    return () => controller.abort();
  }, [mediaId, type, season, episode]);

  return interaction;
}

/**
 * Like / Dislike / Favorite bar under the player. Render with a `key` per
 * title/episode so the state resets when the user moves to another episode.
 */
export default function PlayerActions({ mediaRef }: PlayerActionsProps) {
  const initial = useInteraction(mediaRef);
  if (!initial) return <PlayerActionsSkeleton />;
  return <PlayerActionsBar mediaRef={mediaRef} initial={initial} />;
}

function PlayerActionsSkeleton() {
  return (
    <div aria-hidden className="flex gap-2 p-1">
      <Skeleton className="h-12 w-44 rounded-xl" />
      <Skeleton className="h-12 w-36 rounded-xl" />
    </div>
  );
}

function PlayerActionsBar({ mediaRef, initial }: PlayerActionsProps & { initial: MediaInteraction }) {
  const { state, pending, ready, like, dislike, favorite } = useMediaActions(mediaRef, initial);
  // Only disabled until Clerk has loaded; while a request is in flight the
  // hook ignores extra clicks, so the optimistic state stays fully visible.
  const busy = !ready;

  return (
    <div className="flex w-fit max-w-full flex-wrap items-center justify-end gap-2 p-1">
      <FavoriteButton active={state.isFavorite} pending={pending === "favorite"} disabled={busy} onClick={favorite} />
      <div className="flex items-center gap-1 rounded-xl border border-line bg-tint p-1">
        <LikeButton
          active={state.reaction === "like"}
          count={state.likes}
          pending={pending === "like"}
          disabled={busy}
          onClick={like}
        />
        <span aria-hidden className="h-4 w-px bg-tint-strong" />
        <DislikeButton
          active={state.reaction === "dislike"}
          count={state.dislikes}
          pending={pending === "dislike"}
          disabled={busy}
          onClick={dislike}
        />
      </div>
    </div>
  );
}
