"use client";

/**
 * "This tab belongs to the admin" — set when the server recognises the admin
 * (Smartlink check, access check). Only a "yes" is kept: a "no" is asked again
 * on the next load (v2: older tabs may hold a stale "no").
 * Used to skip the Smartlinks and the pre-roll for the admin.
 */
export const ADMIN_FLAG_KEY = "lf_is_admin_v2";

export function rememberAdmin() {
  try {
    sessionStorage.setItem(ADMIN_FLAG_KEY, "1");
  } catch {
    // storage blocked: checked again on the next load
  }
}

export function isRememberedAdmin() {
  try {
    return sessionStorage.getItem(ADMIN_FLAG_KEY) === "1";
  } catch {
    return false;
  }
}
