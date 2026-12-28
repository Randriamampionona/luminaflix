"use client";

import { Dices, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { Container } from "@/components/layout/container";
import { openRoulette } from "@/lib/roulette";
import { cn } from "@/lib/utils";

/** Navbar: dice button that opens the Roulette. */
export function RouletteNavButton({ className }: { className?: string }) {
  const t = useTranslations("roulette");
  return (
    <button
      type="button"
      onClick={openRoulette}
      aria-label={t("cta")}
      title={t("cta")}
      className={cn(
        "group relative flex cursor-pointer items-center justify-center rounded-xl border border-fuchsia-500/40 bg-elevated/50 p-3 text-fuchsia-400 outline-none transition-colors hover:border-fuchsia-400 hover:text-fuchsia-300 focus-visible:ring-2 focus-visible:ring-fuchsia-500",
        className,
      )}
    >
      <Dices className="h-5 w-5 transition-transform duration-500 group-hover:rotate-[200deg]" aria-hidden />
    </button>
  );
}

/** Home page: the big "I don't know what to watch — pick one for me" card. */
export function RouletteBanner() {
  const t = useTranslations("roulette");
  return (
    <section className="py-4 sm:py-6" aria-label={t("cta")}>
      <Container>
        <button
          type="button"
          onClick={openRoulette}
          className="group relative flex w-full cursor-pointer items-center gap-4 overflow-hidden rounded-3xl border border-fuchsia-500/30 bg-linear-to-r from-fuchsia-600/20 via-violet-600/15 to-cyan-500/20 p-4 text-left shadow-[0_20px_60px_-30px_rgba(217,70,239,0.7)] transition-all hover:-translate-y-0.5 hover:border-fuchsia-400/60 sm:gap-6 sm:p-6"
        >
          <span className="pointer-events-none absolute -top-10 -right-10 h-40 w-40 rounded-full bg-fuchsia-500/20 blur-3xl" />
          <span className="relative flex h-14 w-14 shrink-0 rotate-6 items-center justify-center rounded-2xl bg-linear-to-br from-fuchsia-500 to-cyan-500 shadow-[0_0_35px_rgba(217,70,239,0.55)] transition-transform duration-500 group-hover:rotate-[-12deg] sm:h-16 sm:w-16">
            <Dices className="h-8 w-8 text-white" aria-hidden />
          </span>
          <span className="relative min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-[10px] font-black tracking-[0.25em] text-fuchsia-500 uppercase dark:text-fuchsia-300">
              <Sparkles className="h-3 w-3" aria-hidden />
              {t("eyebrow")}
            </span>
            <span className="mt-1 block text-base leading-snug font-black text-foreground sm:text-xl">{t("cta")}</span>
            <span className="mt-0.5 hidden text-xs text-fg-muted sm:block">{t("bannerBody")}</span>
          </span>
          <span className="relative hidden shrink-0 rounded-2xl bg-foreground px-5 py-3 text-[11px] font-black tracking-widest text-background uppercase transition-colors group-hover:bg-fuchsia-500 group-hover:text-white sm:block">
            {t("spin")}
          </span>
        </button>
      </Container>
    </section>
  );
}
