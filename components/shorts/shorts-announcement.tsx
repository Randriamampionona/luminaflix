"use client";

import { Clapperboard, Hand, Play, Sparkles, Volume2, X } from "lucide-react";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { tmdbImage } from "@/lib/media";
import { useOnboardingClosedAt } from "@/lib/onboarding";

const KEY = "lf_shorts_announced_v1";
/** The announcement is only shown until this date. */
const UNTIL = Date.parse("2027-03-31T23:59:59Z");
/** Pages where it never interrupts. */
const QUIET = /^\/(shorts|sign-in|sign-up|bot-filter|analytics|admin-ads-control|media-infos|community\/review|offline|launch|movies\/|k-drama\/play|tv-shows\/play|anime\/play)/;

const alreadyShown = () => {
  try {
    return !!localStorage.getItem(KEY);
  } catch {
    return true;
  }
};

/**
 * Launch announcement of Lumina Shorts — once per browser, a little while
 * after the first-visit onboarding is out of the way, never on a player page
 * (nobody wants a popup over their movie) nor on the feed itself.
 */
export default function ShortsAnnouncement() {
  const t = useTranslations("shorts.announce");
  const router = useRouter();
  const pathname = usePathname();
  const closedAt = useOnboardingClosedAt();
  const [open, setOpen] = useState(false);
  const [posters, setPosters] = useState<string[]>([]);

  useEffect(() => {
    if (closedAt === null || QUIET.test(pathname) || Date.now() > UNTIL || alreadyShown()) return;
    // At least 8 s into the page and 1 min after the onboarding closed.
    const wait = Math.max(8000 - performance.now(), closedAt + 60_000 - Date.now(), 2000);
    const timer = setTimeout(() => {
      if (alreadyShown() || QUIET.test(window.location.pathname)) return;
      try {
        localStorage.setItem(KEY, String(Date.now()));
      } catch {
        return;
      }
      fetch("/api/roulette")
        .then((r) => r.json() as Promise<{ posters: string[] }>)
        .then((d) => setPosters(d.posters.filter(Boolean).slice(0, 12)))
        .catch(() => {});
      setOpen(true);
    }, wait);
    return () => clearTimeout(timer);
  }, [closedAt, pathname]);

  const go = () => {
    setOpen(false);
    router.push("/shorts");
  };
  const column = posters.length ? [...posters, ...posters] : [];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        showCloseButton={false}
        onOpenAutoFocus={(e) => e.preventDefault()}
        data-no-smartlink
        className="dark max-w-[calc(100%-1.5rem)] grid-cols-1 gap-0 overflow-hidden border-pink-500/30 bg-zinc-950 p-0 text-white shadow-[0_40px_120px_-30px_rgba(236,72,153,0.7)] sm:max-w-lg sm:rounded-3xl"
      >
        <div className="relative flex h-56 items-center justify-center overflow-hidden bg-linear-to-br from-pink-600 via-rose-500 to-amber-400 sm:h-64">
          <div className="pointer-events-none absolute -top-20 -left-16 h-60 w-60 rounded-full bg-white/25 blur-3xl" />
          {/* Phone with a scrolling feed */}
          <div className="relative h-[150%] w-36 rotate-[-8deg] overflow-hidden rounded-[2rem] border-4 border-zinc-950 bg-zinc-900 shadow-2xl sm:w-40">
            {column.length > 0 && (
              <div className="motion-safe:animate-[shorts-scroll_14s_linear_infinite]">
                {column.map((p, i) => (
                  <div key={i} className="relative aspect-9/16 w-full">
                    <Image src={tmdbImage(p)!} alt="" fill sizes="160px" className="object-cover" />
                    <div className="absolute inset-x-2 bottom-3 h-5 rounded-md bg-cyan-500/90" />
                  </div>
                ))}
              </div>
            )}
          </div>
          <span className="absolute top-4 left-4 flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[10px] font-black tracking-widest text-pink-600 uppercase motion-safe:animate-[shorts-ring_1.6s_ease-out_infinite]">
            <Sparkles className="h-3 w-3" aria-hidden />
            {t("badge")}
          </span>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={t("later")}
            className="absolute top-3 right-3 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-black/25 text-white hover:bg-black/40"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <div className="space-y-4 p-6">
          <div className="space-y-1.5">
            <DialogTitle className="text-2xl leading-tight font-black tracking-tight">{t("title")}</DialogTitle>
            <DialogDescription className="text-sm leading-relaxed text-white/70">{t("body")}</DialogDescription>
          </div>
          <ul className="grid grid-cols-3 gap-2 text-center text-[11px] font-bold text-white/80">
            <li className="rounded-2xl bg-white/5 p-3">
              <Hand className="mx-auto mb-1.5 h-5 w-5 text-pink-400" aria-hidden />
              {t("point1")}
            </li>
            <li className="rounded-2xl bg-white/5 p-3">
              <Volume2 className="mx-auto mb-1.5 h-5 w-5 text-amber-300" aria-hidden />
              {t("point2")}
            </li>
            <li className="rounded-2xl bg-white/5 p-3">
              <Play className="mx-auto mb-1.5 h-5 w-5 fill-cyan-400 text-cyan-400" aria-hidden />
              {t("point3")}
            </li>
          </ul>
          <button
            type="button"
            onClick={go}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-linear-to-r from-pink-500 to-amber-400 py-4 text-sm font-black tracking-wide text-white uppercase shadow-[0_15px_40px_-12px_rgba(236,72,153,0.9)] transition-transform hover:brightness-110 active:scale-[0.98]"
          >
            <Clapperboard className="h-5 w-5" aria-hidden />
            {t("cta")}
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="w-full cursor-pointer text-center text-xs font-bold text-white/50 hover:text-white"
          >
            {t("later")}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
