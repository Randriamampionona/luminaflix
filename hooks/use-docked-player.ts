"use client";

import { useEffect, useRef } from "react";
import {
  claimDock,
  getDockState,
  releaseDock,
  setDockFullscreen,
  stopDock,
  updateDockSession,
  useDockState,
  type DockSession,
} from "@/lib/mini-player";

interface DockedPlayer {
  /** The video should be on screen now (Play pressed…). */
  active: boolean;
  /** The page's player box the video sits on. */
  anchorRef: React.RefObject<HTMLElement | null>;
  src: string;
  title: string;
  poster?: string | null;
  subtitle?: string | null;
  /** Started by the visitor already (StreamPlayer: Play pressed). Otherwise the first click inside it. */
  engaged: boolean;
  meta?: DockSession["meta"];
  fullscreen?: boolean;
}

/**
 * Puts a player page's video in the persistent dock (lib/mini-player.ts):
 * shown over `anchorRef` while the page is open, floating in the mini window
 * after the visitor leaves the page, stopped when `active` turns false.
 * Returns whether the dock currently shows this video over the anchor.
 */
export function useDockedPlayer({
  active,
  anchorRef,
  src,
  title,
  poster = null,
  subtitle = null,
  engaged,
  meta,
  fullscreen = false,
}: DockedPlayer) {
  const latest = useRef({ title, poster, subtitle, engaged, meta });
  useEffect(() => {
    latest.current = { title, poster, subtitle, engaged, meta };
  });
  const wasActive = useRef<string | null>(null);

  // Claim / release the dock.
  useEffect(() => {
    if (!active) {
      // Turned off while the page is still open (server changed…): stop the video for good.
      if (wasActive.current) stopDock(wasActive.current);
      wasActive.current = null;
      return;
    }
    const anchor = anchorRef.current;
    if (!anchor) return;
    wasActive.current = src;
    const { title: t, poster: p, subtitle: s, engaged: e, meta: m } = latest.current;
    claimDock(
      { src, title: t, poster: p, subtitle: s, engaged: e, meta: m, href: `${location.pathname}${location.search}` },
      anchor,
      getComputedStyle(anchor).borderRadius || "1.5rem",
    );
    return () => releaseDock(src, anchor);
  }, [active, src, anchorRef]);

  // Title / artwork / resume data changed (same video).
  const metaKey = JSON.stringify(meta ?? {});
  useEffect(() => {
    if (!active) return;
    updateDockSession(src, {
      title,
      poster,
      subtitle,
      meta: latest.current.meta,
      href: `${location.pathname}${location.search}`,
    });
  }, [active, src, title, poster, subtitle, metaKey]);

  useEffect(() => {
    if (active) setDockFullscreen(src, fullscreen);
  }, [active, src, fullscreen]);

  const dock = useDockState();
  return active && dock.session?.src === src && !!dock.anchor;
}

/**
 * The video floating in the mini window, when it is this page's own video
 * (same title / episode): the page resumes it instead of showing Play again.
 * Read once, when the player mounts.
 */
export function readResumableDock(match: (meta: NonNullable<DockSession["meta"]>) => boolean) {
  const session = getDockState().session;
  return session?.meta && match(session.meta) ? session : null;
}
