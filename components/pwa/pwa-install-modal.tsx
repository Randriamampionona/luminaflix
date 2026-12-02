"use client";

import { Check, ChevronDown, Download } from "lucide-react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import ReminderCard, { reminderButton } from "@/components/prompts/reminder-card";
import InstallSteps from "@/components/pwa/install-steps";
import { usePWAInstall } from "@/hooks/use-pwa-install";
import { onGoodMoment } from "@/lib/good-moments";
import { reminderWait, useOnboardingClosedAt } from "@/lib/onboarding";
import { schedulePrompt, setPromptOpen } from "@/lib/prompt-lock";

/** "Maybe later" hides the reminder for this long. */
const SNOOZE_MS = 30 * 60 * 1000;
const DISMISSED_KEY = "lf_pwa_dismissed_at";
const HIDDEN_ON = ["/sign-in", "/sign-up", "/analytics", "/offline", "/launch", "/bot-filter"];

const readNumber = (key: string) => {
  try {
    return Number(localStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
};

const snooze = () => {
  try {
    localStorage.setItem(DISMISSED_KEY, String(Date.now()));
  } catch {
    // storage blocked: the reminder comes back next visit
  }
};

/**
 * "Install LuminaFlix" reminder. First visit: it's a step of the onboarding
 * wizard; this small card only comes afterwards — at a good moment, never
 * while the onboarding is pending, at least 5 min after it was closed
 * (lib/onboarding.ts). "Maybe later" brings it back 30 min later.
 * - One-tap "Install app" when the browser offers it (Chrome / Edge / Android,
 *   usually after the visitor has interacted with the page a little).
 * - Otherwise the steps for this browser: iPhone/iPad, Android menu, desktop
 *   address-bar icon, or Safari "Add to Dock". Desktop Firefox can't install: no popup.
 * - Never shown in the installed app, after an install, or while another
 *   popup (push notifications) is open.
 */
export default function PWAInstallModal() {
  const t = useTranslations("pwa");
  const pathname = usePathname();
  const { canInstall, isInstalled, platform, promptInstall } = usePWAInstall();
  const [open, setOpen] = useState(false);
  /** Bumped on every dismissal to schedule the next reminder. */
  const [cycle, setCycle] = useState(0);
  /** Manual install: the steps are folded until "How?" is pressed. */
  const [showSteps, setShowSteps] = useState(false);
  const onboardingClosedAt = useOnboardingClosedAt();

  // Shown in every browser that can install web apps — with a one-tap button when
  // the browser offers it, otherwise with the steps for that browser.
  const eligible =
    !isInstalled && (canInstall || platform !== "unsupported") && !HIDDEN_ON.some((path) => pathname.startsWith(path));

  useEffect(() => {
    // Nothing until the onboarding has been closed (it offers the app first).
    if (!eligible || onboardingClosedAt === null) return;
    // Offered at a good moment (12 min watched, 3rd visit, a share — lib/good-moments.ts),
    // not on a timer. After "Maybe later": not before 30 min have passed.
    let cancelPrompt: (() => void) | undefined;
    const stopWaiting = onGoodMoment(() => {
      const dismissedAt = readNumber(DISMISSED_KEY);
      const delay = Math.max(1_500, reminderWait(onboardingClosedAt), dismissedAt ? dismissedAt + SNOOZE_MS - Date.now() : 0);
      // If another popup is open at that moment, wait until it's closed (+2 s).
      cancelPrompt = schedulePrompt("install", delay, () => setOpen(true), 2_000);
    });
    return () => {
      stopWaiting();
      cancelPrompt?.();
    };
  }, [eligible, cycle, onboardingClosedAt]);

  useEffect(() => {
    setPromptOpen("install", open && eligible);
    return () => setPromptOpen("install", false);
  }, [open, eligible]);

  const later = useCallback(() => {
    snooze();
    setOpen(false);
    setShowSteps(false);
    setCycle((n) => n + 1);
  }, []);

  // Only while actually on screen (it disappears as soon as the app is installed).
  const visible = open && eligible;

  const install = async () => {
    // prompt() runs inside this click; our popup closes immediately so the app
    // stays usable while the browser's dialog and the installation run.
    const outcome = promptInstall();
    setOpen(false);
    if ((await outcome) === "accepted") toast.success(t("installed"));
    else later(); // dismissed in the browser dialog: same as "Maybe later"
  };

  if (!visible) return null;

  // No one-tap install: this browser's steps instead (folded).
  const manualPlatform = !canInstall && platform !== "unsupported" ? platform : null;

  return (
    <ReminderCard
      id="pwa-reminder"
      // eslint-disable-next-line @next/next/no-img-element -- static app icon, TMDB-only image loader
      icon={<img src="/icons/icon-192.png" alt="" width={40} height={40} className="h-10 w-10" />}
      eyebrow={t("eyebrow")}
      title={t("title")}
      body={t("body")}
      closeLabel={t("close")}
      onClose={later}
    >
      {manualPlatform && showSteps && <InstallSteps platform={manualPlatform} compact />}
      <div className="flex gap-2">
        {manualPlatform ? (
          showSteps ? (
            <button type="button" onClick={later} className={reminderButton.primary}>
              <Check className="h-3.5 w-3.5" aria-hidden />
              {t("gotIt")}
            </button>
          ) : (
            <button type="button" onClick={() => setShowSteps(true)} className={reminderButton.primary}>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden />
              {t("howTo")}
            </button>
          )
        ) : (
          <button type="button" onClick={install} className={reminderButton.primary}>
            <Download className="h-3.5 w-3.5" aria-hidden />
            {t("install")}
          </button>
        )}
        <button type="button" onClick={later} className={reminderButton.secondary}>
          {t("later")}
        </button>
      </div>
    </ReminderCard>
  );
}
