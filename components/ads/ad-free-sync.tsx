"use client";

import { useAuth } from "@clerk/nextjs";
import { useEffect } from "react";
import { fallbackToAds, refreshAdFree } from "@/lib/ad-free";

/** Keeps lib/ad-free.ts in line with the signed-in member's ad-free time (root layout). */
export default function AdFreeSync() {
  const { isLoaded, isSignedIn } = useAuth();

  useEffect(() => {
    const timer = setTimeout(fallbackToAds, 4000);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!isLoaded) return;
    void refreshAdFree(!!isSignedIn);
    if (!isSignedIn) return;
    const onVisible = () => document.visibilityState === "visible" && void refreshAdFree(true);
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [isLoaded, isSignedIn]);

  return null;
}
