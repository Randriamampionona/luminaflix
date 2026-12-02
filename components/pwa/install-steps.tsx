"use client";

import {
  AppWindow,
  Check,
  EllipsisVertical,
  MonitorDown,
  Share,
  SquarePlus,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { InstallPlatform } from "@/hooks/use-pwa-install";
import { cn } from "@/lib/utils";

/** Step-by-step install instructions when the browser has no one-tap install (yet). */
const MANUAL_STEPS: Record<Exclude<InstallPlatform, "unsupported">, { key: string; icon: LucideIcon }[]> = {
  ios: [
    { key: "iosStep1", icon: Share },
    { key: "iosStep2", icon: SquarePlus },
    { key: "iosStep3", icon: Check },
  ],
  android: [
    { key: "androidStep1", icon: EllipsisVertical },
    { key: "androidStep2", icon: SquarePlus },
    { key: "androidStep3", icon: Check },
  ],
  desktop: [
    { key: "desktopStep1", icon: MonitorDown },
    { key: "desktopStep2", icon: AppWindow },
    { key: "desktopStep3", icon: Check },
  ],
  "mac-safari": [
    { key: "macStep1", icon: Share },
    { key: "macStep2", icon: SquarePlus },
    { key: "macStep3", icon: Check },
  ],
};

/**
 * "How to install" for this browser (iPhone/iPad Share menu, Android menu,
 * desktop address-bar icon, Safari "Add to Dock"). Used by the onboarding
 * wizard and the install reminder.
 */
export default function InstallSteps({
  platform,
  compact = false,
}: {
  platform: Exclude<InstallPlatform, "unsupported">;
  compact?: boolean;
}) {
  const t = useTranslations("pwa");
  return (
    <ol className={cn("text-left", compact ? "space-y-1.5" : "space-y-2")}>
      {MANUAL_STEPS[platform].map(({ key, icon: Icon }, index) => (
        <li
          key={key}
          className={cn(
            "flex items-center gap-3 rounded-2xl border border-line bg-tint-soft font-semibold text-fg-soft",
            compact ? "px-3 py-2 text-[11px]" : "px-4 py-3 text-xs",
          )}
        >
          <span
            className={cn(
              "flex shrink-0 items-center justify-center rounded-full bg-cyan-500 font-black text-black",
              compact ? "h-5 w-5 text-[10px]" : "h-6 w-6 text-[11px]",
            )}
          >
            {index + 1}
          </span>
          <span className="flex-1">{t(key as "iosStep1")}</span>
          <Icon className="h-4 w-4 shrink-0 text-brand" aria-hidden />
        </li>
      ))}
    </ol>
  );
}
