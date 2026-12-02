"use client";

import { useAuth } from "@clerk/nextjs";
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  Check,
  Clapperboard,
  Download,
  Film,
  Gift,
  HardDrive,
  Heart,
  LogIn,
  Megaphone,
  MonitorPlay,
  Sparkles,
  Upload,
  UserPlus,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import SignInLink from "@/components/auth/sign-in-link";
import AnimatedLogo from "@/components/brand/animated-logo";
import InstallSteps from "@/components/pwa/install-steps";
import { usePushNotifications } from "@/hooks/use-push-notifications";
import { usePWAInstall } from "@/hooks/use-pwa-install";
import { GENRE_CHOICES, readFavoriteGenres, saveFavoriteGenres } from "@/lib/favorite-genres";
import {
  ONBOARDING_STEPS,
  setOnboardingOpenHere,
  useOnboarding,
  writeOnboarding,
  type OnboardingState,
  type OnboardingStep,
} from "@/lib/onboarding";
import { schedulePrompt, setPromptOpen } from "@/lib/prompt-lock";
import { isPushSupported } from "@/lib/push-client";
import { cn } from "@/lib/utils";

/** Opens a moment after the first page has painted. */
const SHOW_DELAY_MS = 1_200;
/** Never over these pages (accounts, splash, checks, offline, admin). */
const HIDDEN_ON = ["/sign-in", "/sign-up", "/launch", "/bot-filter", "/offline", "/analytics", "/media-infos"];

/** Visitors from before the onboarding existed (counted by components/engagement-tracker.tsx) don't get it. */
function isReturningVisitor() {
  try {
    const count = Number(localStorage.getItem("lf_visit_count")) || 0;
    const countedThisTab = sessionStorage.getItem("lf_visit_counted") === "1";
    return (countedThisTab ? count - 1 : count) >= 1;
  } catch {
    return true;
  }
}

/**
 * First-visit onboarding, native-app style: one screen at a time instead of
 * several popups — 1. notifications, 2. account, 3. install the app,
 * 4. favourite genres. Steps that don't apply are left out (already allowed,
 * signed in, installed, not possible in this browser).
 * - "Skip" (top right) or Escape closes it; the individual reminders then come
 *   later, one at a time, as small cards (lib/onboarding.ts) — never right away.
 * - "Create an account" leaves for the sign-up page; the wizard comes back at
 *   the next step afterwards.
 * - Excluded from the Smartlinks (data-no-smartlink): every tap does what it says.
 */
export default function OnboardingWizard() {
  const t = useTranslations("onboarding");
  const pathname = usePathname();
  const saved = useOnboarding();
  const { isLoaded, isSignedIn } = useAuth();
  const pwa = usePWAInstall();
  /** The steps of this run (null = closed). */
  const [steps, setSteps] = useState<OnboardingStep[] | null>(null);
  const [index, setIndex] = useState(0);
  const dialogRef = useRef<HTMLDivElement>(null);

  const hiddenHere = HIDDEN_ON.some((path) => pathname.startsWith(path));
  const due = saved === null || saved?.state === "paused";
  const resume = saved?.state === "paused" ? saved.resume : undefined;

  /** Latest values for the delayed opening. */
  const live = useRef({ signedIn: false, pwa });
  useEffect(() => {
    live.current = { signedIn: !!isSignedIn, pwa };
  });

  useEffect(() => {
    if (saved === undefined || !isLoaded || hiddenHere || steps) return;
    if (saved === null && isReturningVisitor()) {
      writeOnboarding({ state: "legacy", at: 0 });
      return;
    }
    if (!due) return;
    let cancelled = false;
    let stopFullscreenWait: (() => void) | undefined;

    const show = () => {
      void isPushSupported()
        .catch(() => false)
        .then((pushOk) => {
          if (cancelled) return;
          const { signedIn, pwa: install } = live.current;
          const from = resume ? ONBOARDING_STEPS.indexOf(resume) : 0;
          const list = ONBOARDING_STEPS.slice(Math.max(0, from)).filter((step) => {
            if (step === "notifications") return pushOk && Notification.permission === "default";
            if (step === "account") return !signedIn;
            if (step === "install") return !install.isInstalled && (install.canInstall || install.platform !== "unsupported");
            return true;
          });
          writeOnboarding({ state: "open", at: Date.now() });
          setIndex(0);
          setSteps(list.length > 0 ? list : ["genres"]);
        });
    };

    // One popup at a time (e.g. the "we moved" notice), never over a movie in full screen.
    const cancelPrompt = schedulePrompt(
      "onboarding",
      SHOW_DELAY_MS,
      () => {
        if (!document.fullscreenElement) return show();
        const onExit = () => {
          if (document.fullscreenElement) return;
          document.removeEventListener("fullscreenchange", onExit);
          show();
        };
        document.addEventListener("fullscreenchange", onExit);
        stopFullscreenWait = () => document.removeEventListener("fullscreenchange", onExit);
      },
      1_500,
    );
    return () => {
      cancelled = true;
      cancelPrompt();
      stopFullscreenWait?.();
    };
  }, [saved, isLoaded, hiddenHere, steps, due, resume]);

  const open = steps !== null && !hiddenHere;

  // While open: no other popup, no page scroll behind.
  useEffect(() => {
    if (!open) return;
    setPromptOpen("onboarding", true);
    setOnboardingOpenHere(true);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      setPromptOpen("onboarding", false);
      setOnboardingOpenHere(false);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  const close = useCallback((state: OnboardingState) => {
    writeOnboarding(state);
    setSteps(null);
  }, []);

  const skip = useCallback(() => close({ state: "skipped", at: Date.now() }), [close]);

  // Escape = Skip.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && skip();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, skip]);

  const step = steps?.[index];

  // Each new step: focus goes to its title (screen readers read it).
  useEffect(() => {
    if (step) dialogRef.current?.querySelector<HTMLElement>("h2")?.focus();
  }, [step]);

  if (!open || !steps || !step) return null;

  /** Next step after `from` (or the end). Uses the step id, so late async answers stay correct. */
  const advanceFrom = (from: OnboardingStep) => {
    const position = steps.indexOf(from);
    if (position >= steps.length - 1) {
      close({ state: "done", at: Date.now() });
      toast.success(t("welcome"));
    } else {
      setIndex(position + 1);
    }
  };

  /** "Create an account" / "Sign in": come back at the following step afterwards. */
  const leaveForAccount = () => {
    const next = steps[steps.indexOf("account") + 1];
    close(next ? { state: "paused", at: Date.now(), resume: next } : { state: "done", at: Date.now() });
  };

  return (
    <div
      data-no-smartlink
      className="fixed inset-0 z-115 flex items-stretch justify-center bg-background animate-in fade-in duration-300 sm:items-center sm:bg-black/70 sm:p-6 sm:backdrop-blur-md"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t("label")}
        className="relative flex h-full w-full flex-col overflow-hidden bg-surface sm:h-auto sm:max-h-[min(46rem,calc(100dvh-3rem))] sm:max-w-md sm:rounded-[2rem] sm:border sm:border-line-strong sm:shadow-[0_30px_100px_-30px_rgba(6,182,212,0.6)] sm:animate-in sm:zoom-in-95 sm:duration-300"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute -top-28 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-cyan-500/20 blur-3xl"
        />

        {/* Top bar: back · progress · Skip */}
        <div className="relative flex items-center gap-3 px-4 pt-[calc(env(safe-area-inset-top,0px)+1rem)] pb-2 sm:px-5 sm:pt-5">
          <button
            type="button"
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            aria-label={t("back")}
            className={cn(
              "flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-tint hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500",
              index === 0 && "invisible",
            )}
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div
            className="flex flex-1 gap-1.5"
            role="progressbar"
            aria-valuemin={1}
            aria-valuemax={steps.length}
            aria-valuenow={index + 1}
            aria-label={t("stepOf", { current: index + 1, total: steps.length })}
          >
            {steps.map((id, i) => (
              <span key={id} className="h-1 flex-1 overflow-hidden rounded-full bg-tint-strong">
                <span
                  className={cn(
                    "block h-full rounded-full bg-cyan-500 transition-[width] duration-500",
                    i <= index ? "w-full" : "w-0",
                  )}
                />
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={skip}
            className="shrink-0 cursor-pointer rounded-full px-3 py-1.5 text-xs font-bold text-fg-subtle transition-colors hover:bg-tint hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
          >
            {t("skip")}
          </button>
        </div>

        {/* The step (key: replays the entrance animation on every step) */}
        <div
          key={step}
          className="no-scrollbar relative flex min-h-0 flex-1 flex-col overflow-y-auto animate-in fade-in slide-in-from-right-6 duration-300"
        >
          {step === "notifications" && <NotificationsStep onNext={() => advanceFrom("notifications")} />}
          {step === "account" && <AccountStep onNext={() => advanceFrom("account")} onLeave={leaveForAccount} />}
          {step === "install" && <InstallStep onNext={() => advanceFrom("install")} />}
          {step === "genres" && <GenresStep onNext={() => advanceFrom("genres")} isLast={index === steps.length - 1} />}
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── Shared layout ───────────────────────── */

function StepLayout({
  art,
  eyebrow,
  title,
  body,
  children,
  actions,
}: {
  art: React.ReactNode;
  eyebrow: string;
  title: string;
  body: string;
  children?: React.ReactNode;
  actions: React.ReactNode;
}) {
  return (
    <>
      <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6 py-4 text-center sm:px-8">
        {art}
        <div className="space-y-2">
          <p className="text-[10px] font-black uppercase tracking-[0.3em] text-brand">{eyebrow}</p>
          <h2 tabIndex={-1} className="text-2xl leading-tight font-black tracking-tight text-foreground outline-none">
            {title}
          </h2>
          <p className="mx-auto max-w-sm text-sm leading-relaxed text-fg-muted">{body}</p>
        </div>
        {children && <div className="w-full max-w-sm">{children}</div>}
      </div>
      <div className="sticky bottom-0 space-y-2 bg-linear-to-t from-surface via-surface to-surface/0 px-6 pt-6 pb-[calc(env(safe-area-inset-bottom,0px)+1.25rem)] sm:px-8 sm:pb-7">
        {actions}
      </div>
    </>
  );
}

const primaryButton =
  "flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-cyan-500 py-4 text-[11px] font-black uppercase tracking-widest text-black shadow-[0_14px_40px_-12px_rgba(6,182,212,0.9)] transition-colors hover:bg-cyan-400 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-cyan-500/40 disabled:cursor-wait disabled:opacity-60";
const secondaryButton =
  "flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-line-strong bg-tint py-3.5 text-[11px] font-black uppercase tracking-widest text-foreground transition-colors hover:border-cyan-500/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500";
const textButton =
  "w-full cursor-pointer rounded-2xl py-2.5 text-[11px] font-bold uppercase tracking-widest text-fg-subtle transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500";

function IconArt({ icon: Icon, ping = false }: { icon: LucideIcon; ping?: boolean }) {
  return (
    <span className="relative flex h-24 w-24 items-center justify-center">
      {ping && (
        <span
          aria-hidden
          className="absolute inset-2 animate-ping rounded-[1.75rem] bg-cyan-500/25 [animation-iteration-count:3] motion-reduce:hidden"
        />
      )}
      <span className="relative flex h-20 w-20 items-center justify-center rounded-[1.75rem] bg-linear-to-br from-cyan-400 to-blue-600 text-white shadow-[0_16px_40px_-12px_rgba(6,182,212,0.85)]">
        <Icon className="h-9 w-9" aria-hidden />
      </span>
    </span>
  );
}

function PerkList({ perks }: { perks: { icon: LucideIcon; title: string; body?: string }[] }) {
  return (
    <ul className="grid grid-cols-2 gap-2 text-left">
      {perks.map(({ icon: Icon, title, body }) => (
        <li key={title} className="rounded-2xl border border-line bg-tint-soft p-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-500/12 text-brand">
            <Icon className="h-4 w-4" aria-hidden />
          </span>
          <p className="mt-2 text-xs leading-tight font-bold text-foreground">{title}</p>
          {body && <p className="mt-0.5 text-[11px] leading-snug text-fg-muted">{body}</p>}
        </li>
      ))}
    </ul>
  );
}

/* ───────────────────────── 1. Notifications ───────────────────────── */

/** Notification permission, kept up to date (the phone's own dialog may be answered meanwhile). */
function useLivePermission() {
  const [permission, setPermission] = useState<NotificationPermission>(() => Notification.permission);
  useEffect(() => {
    let status: PermissionStatus | undefined;
    const update = () => setPermission(Notification.permission);
    void navigator.permissions
      ?.query({ name: "notifications" as PermissionName })
      .then((s) => {
        status = s;
        s.onchange = update;
      })
      .catch(() => {});
    window.addEventListener("focus", update);
    return () => {
      if (status) status.onchange = null;
      window.removeEventListener("focus", update);
    };
  }, []);
  return [permission, setPermission] as const;
}

function NotificationsStep({ onNext }: { onNext: () => void }) {
  const t = useTranslations("onboarding.notifications");
  const tPush = useTranslations("push.modal");
  const tCommon = useTranslations("onboarding");
  // The app's own notification handler (same as the reminder and the installed app).
  const { supported, busy, requestPermission, subscribe } = usePushNotifications();
  const [permission, setPermission] = useLivePermission();
  const [waitingForBrowser, setWaitingForBrowser] = useState(false);

  const enable = async () => {
    setWaitingForBrowser(false);
    const result = await requestPermission({ onWaitingForBrowser: () => setWaitingForBrowser(true) }).catch(
      () => "default" as NotificationPermission,
    );
    setWaitingForBrowser(false);
    setPermission(result);
    if (result === "granted") {
      // Registration finishes in the background; the onboarding goes on.
      toast.promise(subscribe(), {
        loading: tPush("enabling"),
        success: tPush("enabled"),
        error: tPush("failed"),
      });
      setTimeout(onNext, 700);
    } else if (result === "denied") {
      toast.error(tPush("denied"));
      setTimeout(onNext, 700);
    }
    // "default" (prompt closed without an answer): stay, "Later" moves on.
  };

  const granted = permission === "granted";
  const denied = permission === "denied";

  return (
    <StepLayout
      art={
        <div className="w-full max-w-xs space-y-4">
          <div className="flex justify-center">
            <IconArt icon={BellRing} ping={!granted} />
          </div>
          {/* What a notification looks like */}
          <div aria-hidden className="rounded-2xl border border-line bg-background/80 p-3 text-left shadow-sm">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-500 text-sm font-black italic text-black">
                L
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-semibold text-fg-subtle">{tPush("previewApp")}</p>
                <p className="truncate text-xs font-bold text-foreground">{tPush("previewTitle")}</p>
                <p className="line-clamp-2 text-[11px] leading-snug text-fg-muted">{tPush("previewBody")}</p>
              </div>
              <span className="flex h-12 w-14 shrink-0 items-center justify-center rounded-lg bg-linear-to-br from-amber-700 via-orange-900 to-stone-900 text-white/70">
                <Film className="h-4 w-4" />
              </span>
            </div>
          </div>
        </div>
      }
      eyebrow={t("eyebrow")}
      title={t("title")}
      body={t("body")}
      actions={
        granted || denied ? (
          <>
            <p
              role="status"
              className={cn(
                "flex items-center justify-center gap-2 text-xs font-bold",
                granted ? "text-emerald-600 dark:text-emerald-400" : "text-fg-muted",
              )}
            >
              {granted && <Check className="h-4 w-4" aria-hidden />}
              {granted ? t("done") : t("blocked")}
            </p>
            <button type="button" onClick={onNext} className={primaryButton}>
              {tCommon("next")}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </button>
          </>
        ) : (
          <>
            {waitingForBrowser && (
              <p
                role="status"
                className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-left text-xs leading-relaxed font-semibold text-amber-700 dark:text-amber-300"
              >
                {tPush("waiting")}
              </p>
            )}
            <button type="button" onClick={enable} disabled={busy || !supported} className={primaryButton}>
              <BellRing className={busy ? "h-4 w-4 animate-pulse" : "h-4 w-4"} aria-hidden />
              {busy ? tPush("waitingButton") : t("cta")}
            </button>
            <button type="button" onClick={onNext} className={textButton}>
              {tCommon("later")}
            </button>
          </>
        )
      }
    >
      <ul className="space-y-2 text-left">
        {[
          { icon: Clapperboard, text: tPush("bullet1") },
          { icon: Sparkles, text: tPush("bullet2") },
          { icon: Megaphone, text: tPush("bullet3") },
        ].map(({ icon: Icon, text }) => (
          <li key={text} className="flex items-center gap-3 text-xs font-semibold text-fg-soft">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-cyan-500/10 text-brand">
              <Icon className="h-3.5 w-3.5" aria-hidden />
            </span>
            {text}
          </li>
        ))}
      </ul>
    </StepLayout>
  );
}

/* ───────────────────────── 2. Account ───────────────────────── */

function AccountStep({ onNext, onLeave }: { onNext: () => void; onLeave: () => void }) {
  const t = useTranslations("onboarding.account");
  const tCommon = useTranslations("onboarding");
  return (
    <StepLayout
      art={<AnimatedLogo size={88} background className="drop-shadow-[0_16px_40px_rgba(6,182,212,0.45)]" />}
      eyebrow={t("eyebrow")}
      title={t("title")}
      body={t("body")}
      actions={
        <>
          <SignInLink route="/sign-up" onNavigate={onLeave} className={primaryButton}>
            <UserPlus className="h-4 w-4" aria-hidden />
            {t("signUp")}
          </SignInLink>
          <SignInLink route="/sign-in" onNavigate={onLeave} className={secondaryButton}>
            <LogIn className="h-4 w-4" aria-hidden />
            {t("signIn")}
          </SignInLink>
          <button type="button" onClick={onNext} className={textButton}>
            {tCommon("later")}
          </button>
        </>
      }
    >
      <PerkList
        perks={[
          { icon: Gift, title: t("perks.adFree.title"), body: t("perks.adFree.body") },
          { icon: Upload, title: t("perks.community.title"), body: t("perks.community.body") },
          { icon: Heart, title: t("perks.list.title"), body: t("perks.list.body") },
          { icon: Sparkles, title: t("perks.picks.title"), body: t("perks.picks.body") },
        ]}
      />
    </StepLayout>
  );
}

/* ───────────────────────── 3. Install the app ───────────────────────── */

function InstallStep({ onNext }: { onNext: () => void }) {
  const t = useTranslations("onboarding.install");
  const tPwa = useTranslations("pwa");
  const tCommon = useTranslations("onboarding");
  const { canInstall, isInstalled, platform, promptInstall } = usePWAInstall();

  const install = async () => {
    // prompt() runs inside this click.
    const outcome = await promptInstall();
    if (outcome === "accepted") {
      toast.success(tPwa("installed"));
      onNext();
    }
  };

  const manualPlatform = !canInstall && platform !== "unsupported" ? platform : null;

  return (
    <StepLayout
      art={
        <span className="relative">
          <span
            aria-hidden
            className="absolute inset-0 animate-ping rounded-[1.6rem] bg-cyan-500/25 [animation-iteration-count:2] motion-reduce:hidden"
          />
          {/* eslint-disable-next-line @next/next/no-img-element -- static app icon, TMDB-only image loader */}
          <img
            src="/icons/icon-192.png"
            alt=""
            width={88}
            height={88}
            className="relative h-22 w-22 rounded-[1.6rem] shadow-[0_16px_40px_-12px_rgba(6,182,212,0.8)] ring-1 ring-line-strong"
          />
        </span>
      }
      eyebrow={t("eyebrow")}
      title={t("title")}
      body={t("body")}
      actions={
        isInstalled ? (
          <button type="button" onClick={onNext} className={primaryButton}>
            <Check className="h-4 w-4" aria-hidden />
            {t("installed")}
          </button>
        ) : manualPlatform ? (
          <>
            <button type="button" onClick={onNext} className={primaryButton}>
              <Check className="h-4 w-4" aria-hidden />
              {t("doneManual")}
            </button>
            <button type="button" onClick={onNext} className={textButton}>
              {tCommon("later")}
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={install} className={primaryButton}>
              <Download className="h-4 w-4" aria-hidden />
              {t("cta")}
            </button>
            <button type="button" onClick={onNext} className={textButton}>
              {tCommon("later")}
            </button>
          </>
        )
      }
    >
      {manualPlatform ? (
        <div className="space-y-2">
          <p className="text-left text-[11px] font-black uppercase tracking-widest text-fg-subtle">{t("howTo")}</p>
          <InstallSteps platform={manualPlatform} />
        </div>
      ) : (
        <PerkList
          perks={[
            { icon: Zap, title: tPwa("perk1") },
            { icon: MonitorPlay, title: tPwa("perk2") },
            { icon: BellRing, title: tPwa("perk3") },
            { icon: HardDrive, title: tPwa("perk4") },
          ]}
        />
      )}
    </StepLayout>
  );
}

/* ───────────────────────── 4. Favourite genres ───────────────────────── */

function GenresStep({ onNext, isLast }: { onNext: () => void; isLast: boolean }) {
  const t = useTranslations("onboarding.genres");
  const tCommon = useTranslations("onboarding");
  const [picked, setPicked] = useState<number[]>(readFavoriteGenres);

  const toggle = (id: number) =>
    setPicked((current) => (current.includes(id) ? current.filter((g) => g !== id) : [...current, id]));

  const save = () => {
    saveFavoriteGenres(picked);
    onNext();
  };

  return (
    <StepLayout
      art={<IconArt icon={Clapperboard} />}
      eyebrow={t("eyebrow")}
      title={t("title")}
      body={t("body")}
      actions={
        <>
          <p className="text-center text-[11px] font-semibold text-fg-subtle" aria-live="polite">
            {t("selected", { count: picked.length })}
          </p>
          <button type="button" onClick={save} className={primaryButton}>
            {isLast ? t("finish") : tCommon("next")}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {GENRE_CHOICES.map(({ id, icon: Icon }) => {
          const on = picked.includes(id);
          return (
            <button
              key={id}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(id)}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-2xl border px-3 py-2.5 text-left text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 active:scale-95",
                on
                  ? "border-cyan-500 bg-cyan-500/15 text-foreground shadow-[0_8px_24px_-12px_rgba(6,182,212,0.9)]"
                  : "border-line bg-tint-soft text-fg-soft hover:border-cyan-500/40",
              )}
            >
              <Icon className={cn("h-4 w-4 shrink-0", on ? "text-brand" : "text-fg-subtle")} aria-hidden />
              <span className="min-w-0 flex-1 truncate">{t(`list.${id}` as "list.28")}</span>
              {on && <Check className="h-3.5 w-3.5 shrink-0 text-brand" aria-hidden />}
            </button>
          );
        })}
      </div>
    </StepLayout>
  );
}
