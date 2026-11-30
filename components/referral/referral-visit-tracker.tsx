"use client";

import { useEffect } from "react";

/**
 * After arriving through a referral link (/r/CODE), reports the visit once
 * (POST /api/referral/visit — the server checks everything). Running in the
 * page means robots that don't execute scripts never count.
 */
export default function ReferralVisitTracker() {
  useEffect(() => {
    if (!document.cookie.split("; ").includes("lf_ref_pending=1")) return;
    document.cookie = "lf_ref_pending=; Max-Age=0; path=/";
    void fetch("/api/referral/visit", { method: "POST", cache: "no-store" }).catch(() => {});
  }, []);
  return null;
}
