"use client";

import { X } from "lucide-react";
import { useEffect } from "react";

/**
 * Subtle reminder (notifications, account, install app) after the onboarding
 * was skipped: a small card in the bottom corner — no dark backdrop, the page
 * stays scrollable and clickable, focus isn't moved. Escape or ✕ = "Later".
 * Excluded from the Smartlinks (data-no-smartlink).
 */
export default function ReminderCard({
  id,
  icon,
  eyebrow,
  title,
  body,
  closeLabel,
  onClose,
  children,
}: {
  id: string;
  icon: React.ReactNode;
  eyebrow: string;
  title: string;
  body?: React.ReactNode;
  closeLabel: string;
  onClose: () => void;
  children?: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      data-no-smartlink
      role="dialog"
      aria-modal="false"
      aria-labelledby={`${id}-title`}
      aria-describedby={body ? `${id}-body` : undefined}
      className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom,0px)+0.75rem+var(--lf-gift-offset,0px))] z-106 overflow-hidden rounded-3xl border border-line-strong bg-surface/95 shadow-[0_18px_60px_-18px_rgba(6,182,212,0.5)] backdrop-blur-xl animate-in fade-in slide-in-from-bottom-6 duration-500 sm:inset-x-auto sm:bottom-[calc(1.25rem+var(--lf-gift-offset,0px))] sm:left-5 sm:w-[23rem]"
    >
      <div aria-hidden className="h-0.5 w-full bg-linear-to-r from-cyan-400 via-cyan-500 to-blue-500" />
      <button
        type="button"
        onClick={onClose}
        aria-label={closeLabel}
        className="absolute top-3 right-3 cursor-pointer rounded-full p-1.5 text-fg-subtle transition-colors hover:bg-tint hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
      >
        <X className="h-3.5 w-3.5" />
      </button>
      <div className="space-y-3 p-4">
        <div className="flex items-start gap-3 pr-7">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-linear-to-br from-cyan-400 to-blue-600 text-white shadow-[0_8px_20px_-8px_rgba(6,182,212,0.8)]">
            {icon}
          </span>
          <div className="min-w-0">
            <p className="text-[9px] font-black uppercase tracking-[0.25em] text-brand">{eyebrow}</p>
            <h2 id={`${id}-title`} className="text-sm leading-snug font-black text-foreground">
              {title}
            </h2>
            {body && (
              <p id={`${id}-body`} className="mt-0.5 line-clamp-2 text-xs leading-snug text-fg-muted">
                {body}
              </p>
            )}
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Button styles shared by the reminders. */
export const reminderButton = {
  primary:
    "flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-cyan-500 px-3 py-2.5 text-[10px] font-black uppercase tracking-widest text-black transition-colors hover:bg-cyan-400 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-cyan-500/40 disabled:cursor-wait disabled:opacity-60",
  secondary:
    "flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-line-strong px-3 py-2.5 text-[10px] font-black uppercase tracking-widest text-fg-muted transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500",
};
