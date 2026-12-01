"use client";

import Script from "next/script";
import { useAdFreeStatus } from "@/lib/ad-free";

const ADSENSE_CLIENT = "ca-pub-5906051574535378";

/**
 * Every site-wide ad script (Monetag Multi-Tag, Google AdSense, Adsterra Social
 * Bar), loaded only when the visitor isn't ad-free — a member with running
 * ad-free time gets none of them. Nothing loads until that's known (a moment).
 */
export default function AdScripts() {
  const status = useAdFreeStatus();
  if (status !== "ads") return null;
  return (
    <>
      {/* Monetag Multi-Tag */}
      <Script
        src="https://quge5.com/88/tag.min.js"
        data-zone="305653"
        strategy="afterInteractive"
        data-cfasync="false"
      />
      {/* Google AdSense */}
      <Script
        id="adsense"
        src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`}
        strategy="afterInteractive"
        crossOrigin="anonymous"
      />
      {/* Adsterra Social Bar */}
      <Script
        id="adsterra-social-bar"
        src="https://brijmohan.org/14/9815009fd118e1e29cc5fc20b6d580e6"
        strategy="afterInteractive"
        data-cfasync="false"
      />
    </>
  );
}
