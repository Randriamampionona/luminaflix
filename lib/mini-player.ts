"use client";

import { useSyncExternalStore } from "react";

/**
 * Floating mini-player (components/mini-player/player-dock.tsx).
 *
 * The video iframe of a player page is not rendered inside the page: it lives
 * in a layer of the root layout (the "dock"), which survives page changes, so
 * the video never reloads. On the player page the dock sits exactly over the
 * page's player box (its "anchor"); when the visitor leaves the page it turns
 * into a small floating window (bottom corner, draggable) with Expand / Close.
 *
 * Players register with useDockedPlayer() (StreamPlayer, CommunityPlayer).
 */
export interface DockSession {
  /** Iframe address: one session = one iframe (a new address = a new video). */
  src: string;
  title: string;
  /** Page to come back to (Expand), with its query (episode…). */
  href: string;
  /** Artwork for the mini window while the video loads. */
  poster: string | null;
  /** Small line under the title (e.g. "S1 · E3"). */
  subtitle?: string | null;
  /** The visitor started the video (Play pressed / clicked inside it): worth keeping when leaving. */
  engaged: boolean;
  /** Whatever the page needs to resume this exact video when coming back (server, tab…). */
  meta?: Record<string, string | number | null | undefined>;
}

interface DockState {
  session: DockSession | null;
  /** The page's player box the video sits on (null = floating mini window). */
  anchor: HTMLElement | null;
  /** The page asked for its custom fullscreen (the dock follows). */
  fullscreen: boolean;
  /** Border radius of the anchor (copied so the corners match). */
  radius: string;
}

let state: DockState = { session: null, anchor: null, fullscreen: false, radius: "1.5rem" };
const listeners = new Set<() => void>();
const SERVER_STATE: DockState = state;

function set(patch: Partial<DockState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const getDockState = () => state;
export function useDockState() {
  return useSyncExternalStore(subscribe, getDockState, () => SERVER_STATE);
}

/** The iframe currently in the dock (for "clicked inside the video" checks). */
let iframeEl: HTMLIFrameElement | null = null;
export const setDockIframe = (el: HTMLIFrameElement | null) => {
  iframeEl = el;
};
export const getDockIframe = () => iframeEl;

/** A player page shows this video on `anchor` (a new src replaces the previous video). */
export function claimDock(session: DockSession, anchor: HTMLElement, radius: string) {
  cancelRelease();
  const current = state.session;
  const same = current?.src === session.src;
  set({
    session: same ? { ...current, ...session, engaged: current.engaged || session.engaged } : session,
    anchor,
    radius,
  });
}

/** Updates the current session (only if it is still the same video). */
export function updateDockSession(src: string, patch: Partial<DockSession>) {
  if (state.session?.src !== src) return;
  set({ session: { ...state.session, ...patch } });
}

export function setDockFullscreen(src: string, fullscreen: boolean) {
  if (state.session?.src !== src || state.fullscreen === fullscreen) return;
  set({ fullscreen });
}

let releaseTimer: ReturnType<typeof setTimeout> | null = null;
function cancelRelease() {
  if (releaseTimer) clearTimeout(releaseTimer);
  releaseTimer = null;
}

/**
 * The player page lets go of its video (page left, or player unmounted). A
 * short delay lets the next page claim it again (same video → no flicker);
 * then the video floats in the mini window, or stops if it was never started.
 */
export function releaseDock(src: string, anchor: HTMLElement | null) {
  if (state.session?.src !== src || (anchor && state.anchor !== anchor)) return;
  cancelRelease();
  releaseTimer = setTimeout(() => {
    releaseTimer = null;
    if (state.session?.src !== src || (anchor && state.anchor !== anchor)) return;
    if (state.session.engaged) set({ anchor: null, fullscreen: false });
    else set({ session: null, anchor: null, fullscreen: false });
  }, 220);
}

/** The page stops the video itself (server changed, Play not pressed anymore…). */
export function stopDock(src?: string) {
  if (src && state.session?.src !== src) return;
  cancelRelease();
  set({ session: null, anchor: null, fullscreen: false });
}

/** Mini window's ✕ — and any page that needs the sound to itself (Lumina Shorts). */
export function closeMiniPlayer() {
  if (!state.session) return;
  stopDock();
}

export const markDockEngaged = () => {
  if (state.session && !state.session.engaged) set({ session: { ...state.session, engaged: true } });
};
