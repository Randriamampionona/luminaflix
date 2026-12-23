/** 1,36 Go · 474 Ko · 5,2 Mo (FR) / 1.36 GB · 474 KB · 5.2 MB (EN). */
export function formatBytes(bytes: number, fr: boolean) {
  const units = fr ? ["o", "Ko", "Mo", "Go"] : ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = value >= 100 || unit === 0 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toLocaleString(fr ? "fr-FR" : "en-US", { maximumFractionDigits: digits })} ${units[unit]}`;
}

/** 1 h 05 min · 12 min · 40 s */
export function formatDuration(seconds: number) {
  const s = Math.max(1, Math.round(seconds));
  if (s >= 3600) return `${Math.floor(s / 3600)} h ${String(Math.round((s % 3600) / 60)).padStart(2, "0")} min`;
  if (s >= 60) return `${Math.round(s / 60)} min`;
  return `${s} s`;
}

/**
 * YouTube-style view count: 987 · 1.2K · 12K · 1.2M · 1B (EN) / 987 · 1,2 k · 12 k · 1,2 M · 1 Md (FR).
 * One decimal under 10 of a unit, none above; truncated like YouTube (1,999 → 1.9K, never 2K).
 */
export function formatViews(count: number, locale: string) {
  const n = Math.max(0, Math.floor(count || 0));
  if (n < 1000) return n.toLocaleString(locale);
  const unit = n >= 1e9 ? 1e9 : n >= 1e6 ? 1e6 : 1e3;
  const digits = n / unit < 10 ? 1 : 0;
  const step = unit / 10 ** digits;
  const truncated = Math.floor(n / step) * step;
  return new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: digits }).format(truncated);
}
