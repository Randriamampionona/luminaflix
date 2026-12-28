"use client";

import { GripHorizontal, Maximize2, PictureInPicture2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { closeMiniPlayer, markDockEngaged, setDockIframe, useDockState } from "@/lib/mini-player";
import { cn } from "@/lib/utils";

type Corner = "br" | "bl" | "tr" | "tl";
const CORNER_KEY = "lf_mini_corner";
const HINT_KEY = "lf_mini_hint_v1";

const readCorner = (): Corner => {
  try {
    const value = localStorage.getItem(CORNER_KEY);
    return value === "bl" || value === "tr" || value === "tl" ? value : "br";
  } catch {
    return "br";
  }
};

/** Mini window size: 360 px wide on computers, ~60 % of the screen on phones. */
function miniSize() {
  const w = window.innerWidth;
  const width = w >= 768 ? 360 : Math.max(220, Math.min(300, Math.round(w * 0.62)));
  return { width, height: Math.round((width * 9) / 16) };
}

/** Where the mini window sits for a corner (viewport px), clear of the navbar and the gift button. */
function miniRect(corner: Corner) {
  const { width, height } = miniSize();
  const bar = 40; // title bar under the video
  const margin = window.innerWidth >= 768 ? 20 : 12;
  const root = getComputedStyle(document.documentElement);
  const giftOffset = parseFloat(root.getPropertyValue("--lf-gift-offset")) || 0;
  const left = corner.endsWith("l") ? margin : window.innerWidth - width - margin;
  const top = corner.startsWith("t")
    ? 88
    : window.innerHeight - height - bar - margin - (corner === "bl" ? giftOffset : 0);
  return { left, top, width, height };
}

/**
 * The persistent video layer (see lib/mini-player.ts). On the player page it
 * covers the page's player box exactly (positioned in page coordinates, so it
 * scrolls natively with the page); everywhere else it floats as a small
 * window that can be dragged to any corner, expanded back or closed.
 */
export default function PlayerDock() {
  const t = useTranslations("miniPlayer");
  const router = useRouter();
  const { session, anchor, fullscreen, radius } = useDockState();
  const boxRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  // Read once (the dock renders nothing on the server: no hydration mismatch).
  const [corner, setCorner] = useState<Corner>(readCorner);
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const [hint, setHint] = useState(false);
  const mini = !!session && !anchor;

  useEffect(() => {
    setDockIframe(iframeRef.current);
    return () => setDockIframe(null);
  }, [session?.src]);

  // A click inside the video (the page loses focus to the iframe) = the visitor started it.
  useEffect(() => {
    if (!session || session.engaged) return;
    const onBlur = () =>
      window.setTimeout(() => {
        if (document.activeElement === iframeRef.current && iframeRef.current) markDockEngaged();
      }, 0);
    window.addEventListener("blur", onBlur);
    return () => window.removeEventListener("blur", onBlur);
  }, [session]);

  // On the player page: follow the anchor box (page coordinates; checked every frame for layout shifts).
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box || !anchor || fullscreen) return;
    let frame = 0;
    let last = "";
    const follow = () => {
      if (anchor.isConnected) {
        const r = anchor.getBoundingClientRect();
        const key = `${r.top + window.scrollY}|${r.left + window.scrollX}|${r.width}|${r.height}`;
        if (key !== last) {
          last = key;
          Object.assign(box.style, {
            position: "absolute",
            top: `${r.top + window.scrollY}px`,
            left: `${r.left + window.scrollX}px`,
            width: `${r.width}px`,
            height: `${r.height}px`,
            transition: "none",
          });
        }
      }
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [anchor, fullscreen]);

  // Floating: glide from where the video was to the corner.
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box || !mini || drag) return;
    const place = () => {
      const r = miniRect(corner);
      Object.assign(box.style, {
        position: "fixed",
        top: `${r.top}px`,
        left: `${r.left}px`,
        width: `${r.width}px`,
        height: `${r.height}px`,
      });
    };
    const current = box.getBoundingClientRect();
    Object.assign(box.style, {
      position: "fixed",
      top: `${current.top}px`,
      left: `${current.left}px`,
      width: `${current.width}px`,
      height: `${current.height}px`,
      transition: "none",
    });
    const frame = requestAnimationFrame(() => {
      box.style.transition =
        "top 380ms cubic-bezier(.2,.8,.2,1), left 380ms cubic-bezier(.2,.8,.2,1), width 380ms cubic-bezier(.2,.8,.2,1), height 380ms cubic-bezier(.2,.8,.2,1)";
      place();
    });
    window.addEventListener("resize", place);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", place);
    };
  }, [mini, corner, drag]);

  // First time the video floats: a small "your video keeps playing here" bubble.
  useEffect(() => {
    if (!mini) return;
    try {
      if (localStorage.getItem(HINT_KEY)) return;
      localStorage.setItem(HINT_KEY, "1");
    } catch {
      return;
    }
    // After the glide to the corner.
    const show = setTimeout(() => setHint(true), 450);
    const hide = setTimeout(() => setHint(false), 5500);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
  }, [mini]);

  // Drag the mini window by its bar; on release it snaps to the nearest corner.
  const onPointerDown = useCallback((event: React.PointerEvent) => {
    if ((event.target as HTMLElement).closest("button")) return;
    const box = boxRef.current;
    if (!box) return;
    const r = box.getBoundingClientRect();
    // No native drag / text selection (they cancel the pointer).
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ x: event.clientX - r.left, y: event.clientY - r.top });
    box.style.transition = "none";
  }, []);
  const onPointerMove = useCallback(
    (event: React.PointerEvent) => {
      const box = boxRef.current;
      if (!drag || !box) return;
      const { width, height } = miniSize();
      box.style.left = `${Math.min(window.innerWidth - width, Math.max(0, event.clientX - drag.x))}px`;
      box.style.top = `${Math.min(window.innerHeight - height - 40, Math.max(0, event.clientY - drag.y))}px`;
    },
    [drag],
  );
  const onPointerUp = useCallback(() => {
    const box = boxRef.current;
    if (!drag || !box) return;
    const r = box.getBoundingClientRect();
    const next: Corner = `${r.top + r.height / 2 < window.innerHeight / 2 ? "t" : "b"}${r.left + r.width / 2 < window.innerWidth / 2 ? "l" : "r"}`;
    try {
      localStorage.setItem(CORNER_KEY, next);
    } catch {
      // not remembered
    }
    setCorner(next);
    setDrag(null);
  }, [drag]);

  if (!session) return null;

  return (
    <div
      ref={boxRef}
      data-lf-dock
      data-no-smartlink
      className={cn(
        "dark overflow-hidden bg-black text-white",
        fullscreen
          ? "fixed! inset-0! z-9998 h-screen! w-screen! portrait:top-1/2! portrait:left-1/2! portrait:h-[100vw]! portrait:w-[100vh]! portrait:origin-center portrait:-translate-x-1/2 portrait:-translate-y-1/2 portrait:rotate-90"
          : anchor
            ? "z-1"
            : "z-95 rounded-2xl shadow-[0_24px_70px_-12px_rgba(0,0,0,0.8),0_0_0_1px_rgba(255,255,255,0.12)] overflow-visible!",
      )}
      style={anchor && !fullscreen ? { borderRadius: radius } : undefined}
    >
      <div className={cn("relative h-full w-full overflow-hidden bg-black", mini && "rounded-t-2xl")}>
        <iframe
          ref={iframeRef}
          key={session.src}
          src={session.src}
          title={session.title}
          className={cn("h-full w-full border-none", drag && "pointer-events-none")}
          allowFullScreen
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          referrerPolicy="origin"
        />
      </div>

      {mini && (
        <div
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className={cn(
            "flex h-10 touch-none items-center gap-2 rounded-b-2xl border-t border-white/10 bg-zinc-950/95 pr-1 pl-2.5 backdrop-blur-xl select-none",
            drag ? "cursor-grabbing" : "cursor-grab",
          )}
        >
          <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-white/35" aria-hidden />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-[11px] font-black text-white">{session.title}</p>
            {session.subtitle && <p className="truncate text-[9px] font-bold text-cyan-300/80">{session.subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={() => router.push(session.href)}
            aria-label={t("expand")}
            title={t("expand")}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-white/80 transition-colors hover:bg-white/10 hover:text-cyan-300"
          >
            <Maximize2 className="h-4 w-4" aria-hidden />
          </button>
          <button
            type="button"
            onClick={closeMiniPlayer}
            aria-label={t("close")}
            title={t("close")}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-white/80 transition-colors hover:bg-red-500/20 hover:text-red-400"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      )}

      {mini && hint && (
        <div
          role="status"
          className={cn(
            "pointer-events-none absolute left-1/2 w-max max-w-[16rem] -translate-x-1/2 rounded-xl bg-cyan-500 px-3 py-2 text-center text-[11px] leading-snug font-black text-black shadow-[0_10px_30px_-6px_rgba(6,182,212,0.8)] animate-in fade-in zoom-in-95 duration-300",
            corner.startsWith("t") ? "top-[calc(100%+3.25rem)]" : "-top-14",
          )}
        >
          <PictureInPicture2 className="mr-1 inline h-3.5 w-3.5 -translate-y-px" aria-hidden />
          {t("hint")}
        </div>
      )}
    </div>
  );
}
