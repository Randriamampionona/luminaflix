"use client";

import { Gift } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useAccess } from "@/lib/ad-control/client";
import { useAdFreeStatus } from "@/lib/ad-free";
import AdWrapper from "./ad-wrapper";
import NativeBannerAd from "./native-banner-ad";

/**
 * The standard ad block of a page ("Advertisement" box with the Adsterra native
 * banner) — one per page — and, below it, a small playful link to /referral
 * ("remove ads for free"). Nothing at all while the member's ad-free time runs.
 */
export default function PageAd({ className }: { className?: string }) {
  const t = useTranslations("referral");
  const status = useAdFreeStatus();
  const access = useAccess();
  // Ad-free member, or Adsterra turned off for this visitor (/admin-ads-control).
  if (status === "adfree" || access?.ads.units.adsterra === false) return null;
  return (
    <div className={className}>
      <AdWrapper className="mb-2!">
        {status === "ads" && access ? <NativeBannerAd /> : <div className="h-25" aria-hidden />}
      </AdWrapper>
      <div className="mb-12 flex justify-center px-4">
        <Link
          href="/referral"
          data-no-smartlink
          className="group inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold text-fg-subtle transition-colors hover:text-brand-bright"
        >
          <Gift
            className="h-3.5 w-3.5 text-fuchsia-500 motion-safe:animate-[gift-hop_2.8s_ease-in-out_infinite]"
            aria-hidden
          />
          {t("adCta")}
          <span aria-hidden className="transition-transform group-hover:translate-x-0.5">
            →
          </span>
        </Link>
      </div>
    </div>
  );
}
