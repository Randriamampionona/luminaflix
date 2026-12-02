"use client";

import { useAuth } from "@clerk/nextjs";
import { LogIn, UserPlus } from "lucide-react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import SignInLink from "@/components/auth/sign-in-link";
import ReminderCard, { reminderButton } from "@/components/prompts/reminder-card";
import { onGoodMoment } from "@/lib/good-moments";
import { reminderWait, useOnboardingClosedAt } from "@/lib/onboarding";
import { schedulePrompt, setPromptOpen } from "@/lib/prompt-lock";

/**
 * Timing (per browser session — sessionStorage, reset when the tab closes):
 * first prompt 10 min after the visit started, then +5 min after each
 * "Maybe later": 15 min, 20 min, 25 min…
 */
const FIRST_DELAY_MS = 10 * 60 * 1000;
const STEP_MS = 5 * 60 * 1000;
const KEYS = {
  start: "auth_prompt_session_start",
  dismissCount: "auth_prompt_dismiss_count",
  nextTrigger: "auth_prompt_next_trigger",
} as const;
/** Never over these pages (the sign-in pages themselves, the launch screen, admin pages, offline). */
const HIDDEN_ON = ["/sign-in", "/sign-up", "/launch", "/offline", "/analytics", "/media-infos", "/bot-filter"];

const read = (key: string) => {
  try {
    return Number(sessionStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
};
const write = (key: string, value: number) => {
  try {
    sessionStorage.setItem(key, String(value));
  } catch {
    // storage blocked: the timer still works for this page
  }
};

/** Delay after the Nth "Maybe later": 15, 20, 25… minutes. */
const backoffMs = (dismissCount: number) => FIRST_DELAY_MS + dismissCount * STEP_MS;

/**
 * Invites anonymous visitors to sign in or create an account — only for
 * signed-out users (never mounted timers otherwise). First visit: it's a step
 * of the onboarding wizard; this small reminder card only comes afterwards —
 * at a good moment, never while the onboarding is pending, at least 5 min
 * after it was closed (lib/onboarding.ts), then 15 / 20 / 25… min after each
 * "Maybe later". One popup at a time, never during full-screen playback.
 */
export default function AuthPromptModal() {
  const t = useTranslations("authPrompt");
  const pathname = usePathname();
  const { isLoaded, isSignedIn } = useAuth();
  const [open, setOpen] = useState(false);
  /** Bumped after every dismissal to schedule the next prompt. */
  const [cycle, setCycle] = useState(0);
  const onboardingClosedAt = useOnboardingClosedAt();

  const anonymous = isLoaded && !isSignedIn;
  const eligible = anonymous && !HIDDEN_ON.some((path) => pathname.startsWith(path));

  useEffect(() => {
    // Nothing until the onboarding has been closed (it offers the account first).
    if (!eligible || onboardingClosedAt === null) return;
    // Offered at a good moment (12 min watched, 3rd visit, a share — lib/good-moments.ts),
    // then +5 min more after each "Maybe later" (15, 20, 25… min).
    let cancelPrompt: (() => void) | undefined;
    const stopWaiting = onGoodMoment(() => {
      const next = read(KEYS.nextTrigger);
      const delay = Math.max(1_500, reminderWait(onboardingClosedAt), next ? next - Date.now() : 0);
      cancelPrompt = schedulePrompt(
        "auth",
        delay,
        () => {
          // Don't interrupt a movie in full screen: try again once it's closed.
          if (document.fullscreenElement) {
            const onExit = () => {
              if (document.fullscreenElement) return;
              document.removeEventListener("fullscreenchange", onExit);
              setCycle((n) => n + 1);
            };
            document.addEventListener("fullscreenchange", onExit);
            return;
          }
          setOpen(true);
        },
        2_000,
      );
    });
    return () => {
      stopWaiting();
      cancelPrompt?.();
    };
  }, [eligible, cycle, onboardingClosedAt]);

  /** "Maybe later" (also ✕, Escape, clicking outside): next prompt 15, 20, 25… min from now. */
  const later = useCallback(() => {
    const count = read(KEYS.dismissCount) + 1;
    write(KEYS.dismissCount, count);
    write(KEYS.nextTrigger, Date.now() + backoffMs(count));
    setOpen(false);
    setCycle((n) => n + 1);
  }, []);

  /** Going to sign in / sign up: if they come back still signed out, ask again after the current interval. */
  const leaving = useCallback(() => {
    write(KEYS.nextTrigger, Date.now() + backoffMs(read(KEYS.dismissCount)));
    setOpen(false);
  }, []);

  const visible = open && eligible;

  useEffect(() => {
    setPromptOpen("auth", visible);
    return () => setPromptOpen("auth", false);
  }, [visible]);

  if (!visible) return null;

  return (
    <ReminderCard
      id="auth-reminder"
      icon={<UserPlus className="h-5 w-5" />}
      eyebrow={t("eyebrow")}
      title={t("title")}
      body={t("free")}
      closeLabel={t("close")}
      onClose={later}
    >
      <div className="flex gap-2">
        <SignInLink route="/sign-up" onNavigate={leaving} className={reminderButton.primary}>
          <UserPlus className="h-3.5 w-3.5" aria-hidden />
          {t("signUpShort")}
        </SignInLink>
        <SignInLink route="/sign-in" onNavigate={leaving} className={reminderButton.secondary}>
          <LogIn className="h-3.5 w-3.5" aria-hidden />
          {t("signInShort")}
        </SignInLink>
      </div>
    </ReminderCard>
  );
}
