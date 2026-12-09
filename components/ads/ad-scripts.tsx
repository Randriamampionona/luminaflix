"use client";

import Script from "next/script";
import { useEffect } from "react";
import { loadAccess, useAccess } from "@/lib/ad-control/client";
import { useAdFreeStatus } from "@/lib/ad-free";

const ADSENSE_CLIENT = "ca-pub-5906051574535378";

/**
 * Every site-wide ad script (Monetag Multi-Tag, Google AdSense, Adsterra Social
 * Bar), loaded only when the visitor isn't ad-free — a member with running
 * ad-free time gets none of them — and only the networks the server allows for
 * this visitor (/admin-ads-control: switches, targeted rules, end dates).
 * Nothing loads until both are known (a moment). A script already loaded stays
 * until the next full page load.
 */
export default function AdScripts() {
  const status = useAdFreeStatus();
  const access = useAccess();
  useEffect(() => {
    void loadAccess();
  }, []);
  if (status !== "ads" || !access) return null;
  const on = access.ads.units;
  return (
    <>
      {/* Monetag Multi-Tag */}
      {on.monetag && (
        <Script
          src="https://quge5.com/88/tag.min.js"
          data-zone="305653"
          strategy="afterInteractive"
          data-cfasync="false"
        />
      )}
      {/* Google AdSense */}
      {on.adsense && (
        <Script
          id="adsense"
          src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`}
          strategy="afterInteractive"
          crossOrigin="anonymous"
        />
      )}
      {/* Adsterra Social Bar */}
      {on.adsterra && (
        <Script
          id="adsterra-social-bar"
          src="https://brijmohan.org/14/9815009fd118e1e29cc5fc20b6d580e6"
          strategy="afterInteractive"
          data-cfasync="false"
        />
      )}
    </>
  );
}
