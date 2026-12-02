"use client";

import { BellRing } from "lucide-react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import ReminderCard, { reminderButton } from "@/components/prompts/reminder-card";
import { usePushNotifications } from "@/hooks/use-push-notifications";
import { reminderWait, useOnboardingClosedAt } from "@/lib/onboarding";
import { schedulePrompt, setPromptOpen } from "@/lib/prompt-lock";

/** Timestamp of the last "Not now" / close. The reminder comes back 15 minutes later. */
const DISMISSED_KEY = "fcm_prompt_dismissed_at";
const RETRY_AFTER_MS = 15 * 60 * 1000;
const HIDDEN_ON = ["/sign-in", "/sign-up", "/launch", "/bot-filter"];
/** Installed app: the phone's own Allow / Don't allow dialog was already shown in this app session. */
const NATIVE_ASKED_KEY = "lf_native_push_asked";

const isInstalledApp = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

const readNumber = (key: string) => {
  try {
    return Number(localStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
};
const remember = (key: string) => {
  try {
    localStorage.setItem(key, String(Date.now()));
  } catch {
    // storage blocked: the reminder simply comes back next visit
  }
};

/**
 * Push notifications, for every visitor (signed in or not):
 * - First visit: asked inside the onboarding wizard (components/onboarding).
 * - Afterwards, if still not answered: a small reminder card in the corner —
 *   never while the onboarding is pending, at least 5 min after it was
 *   closed or skipped, never in the first 30 s of a page, then 15 min after
 *   each "Not now" (lib/onboarding.ts).
 * The real browser prompt only opens when the user clicks "Turn on", which
 * keeps the "Block" rate low.
 * - Installed app: the phone's own Allow / Don't allow dialog, once per app
 *   launch, exactly as before.
 */
export default function FcmPermissionModal() {
  const t = useTranslations("push.modal");
  const pathname = usePathname();
  const { supported, permission, busy, requestPermission, subscribe } = usePushNotifications();
  const onboardingClosedAt = useOnboardingClosedAt();
  const [open, setOpen] = useState(false);
  /** Bumped on every dismissal to schedule the next reminder. */
  const [cycle, setCycle] = useState(0);
  const [waitingForBrowser, setWaitingForBrowser] = useState(false);
  /** True while the phone's own permission dialog is on screen. */
  const nativeAsking = useRef(false);

  const eligible = supported && permission === "default" && !HIDDEN_ON.some((path) => pathname.startsWith(path));

  useEffect(() => {
    // Nothing until the onboarding has been closed (it asks first).
    if (!eligible || onboardingClosedAt === null) return;
    // After "Not now": ask again once 15 min have passed — on a later visit, or
    // during this one if the visitor is still here.
    const dismissedAt = readNumber(DISMISSED_KEY);
    const delay = Math.max(
      300,
      reminderWait(onboardingClosedAt),
      dismissedAt ? dismissedAt + RETRY_AFTER_MS - Date.now() : 0,
    );
    // Waits if another popup is open (one at a time).
    return schedulePrompt(
      "push",
      delay,
      () => {
        // Already answered elsewhere (onboarding, the phone's dialog): nothing to remind.
        if (Notification.permission !== "default") return;
        // The phone's own dialog is already asking: don't stack our card on top.
        if (!nativeAsking.current) setOpen(true);
      },
      2_000,
    );
  }, [eligible, cycle, onboardingClosedAt]);

  // Installed app (home-screen icon): ask right away with the phone's own
  // "Allow LuminaFlix to send you notifications?" dialog — once per app launch
  // while the answer is still open. If the system doesn't show it (some
  // browsers require a tap first), our card takes over as usual.
  useEffect(() => {
    if (!supported || permission !== "default" || !isInstalledApp()) return;
    try {
      if (sessionStorage.getItem(NATIVE_ASKED_KEY)) return;
      sessionStorage.setItem(NATIVE_ASKED_KEY, "1");
    } catch {
      // storage blocked: ask anyway
    }
    nativeAsking.current = true;
    void requestPermission()
      .catch(() => "default" as NotificationPermission)
      .then((result) => {
        nativeAsking.current = false;
        if (result === "granted") {
          toast.promise(subscribe(), { loading: t("enabling"), success: t("enabled"), error: t("failed") });
        } else if (result === "default") {
          setCycle((n) => n + 1); // no answer from the system: show our card instead
        }
      });
  }, [supported, permission, requestPermission, subscribe, t]);

  useEffect(() => {
    setPromptOpen("push", open && eligible);
    return () => setPromptOpen("push", false);
  }, [open, eligible]);

  const dismiss = useCallback(() => {
    remember(DISMISSED_KEY);
    setOpen(false);
    setCycle((n) => n + 1);
  }, []);

  const allow = async () => {
    setWaitingForBrowser(false);
    const result = await requestPermission({ onWaitingForBrowser: () => setWaitingForBrowser(true) }).catch(
      () => "default" as NotificationPermission,
    );
    // Close right away: the app must stay usable while the subscription finishes.
    setWaitingForBrowser(false);
    setOpen(false);
    if (result !== "granted") {
      remember(DISMISSED_KEY);
      setCycle((n) => n + 1);
      if (result === "denied") toast.error(t("denied"));
      return;
    }
    toast.promise(subscribe(), { loading: t("enabling"), success: t("enabled"), error: t("failed") });
  };

  // Only while actually on screen (it disappears as soon as permission is granted).
  if (!open || !eligible) return null;

  return (
    <ReminderCard
      id="push-reminder"
      icon={<BellRing className="h-5 w-5 origin-top animate-[push-bell_2.4s_ease-in-out_3] motion-reduce:animate-none" />}
      eyebrow={t("eyebrow")}
      title={t("title")}
      body={t("body")}
      closeLabel={t("close")}
      onClose={dismiss}
    >
      {waitingForBrowser && (
        <p role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] leading-snug font-semibold text-amber-700 dark:text-amber-300">
          {t("waiting")}
        </p>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={allow} disabled={busy} className={reminderButton.primary}>
          <BellRing className={busy ? "h-3.5 w-3.5 animate-pulse" : "h-3.5 w-3.5"} aria-hidden />
          {busy ? t("waitingButton") : t("allowShort")}
        </button>
        <button type="button" onClick={dismiss} className={reminderButton.secondary}>
          {t("later")}
        </button>
      </div>
    </ReminderCard>
  );
}
