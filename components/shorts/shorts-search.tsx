"use client";

import { ArrowLeft, Loader2, Search, Star, X } from "lucide-react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { tmdbImage } from "@/lib/media";
import type { ShortCandidate } from "@/lib/shorts/types";
import { cn } from "@/lib/utils";

/**
 * In-feed search: type a title, pick a result → its shorts play right away
 * (the feed checks it can be watched in French first).
 */
export default function ShortsSearch({
  onClose,
  onPick,
  pending,
  unavailable,
}: {
  onClose: () => void;
  onPick: (candidate: ShortCandidate) => void;
  /** "kind:id" being checked. */
  pending: string | null;
  /** "kind:id" found not playable in French. */
  unavailable: Set<string>;
}) {
  const t = useTranslations("shorts.search");
  const tk = useTranslations("shorts.kinds");
  const locale = useLocale();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ShortCandidate[] | null>(null);
  const [loading, setLoading] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => input.current?.focus(), []);
  // Fewer than 2 letters: no results shown (the last ones are kept for when the query comes back).
  const searching = query.trim().length >= 2;
  const shown = searching ? results : null;

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      fetch(`/api/shorts/search?q=${encodeURIComponent(q)}&lang=${locale === "fr" ? "fr" : "en"}`, { signal: controller.signal })
        .then((r) => r.json() as Promise<{ items: ShortCandidate[] }>)
        .then((d) => setResults(d.items))
        .catch(() => {})
        .finally(() => setLoading(false));
    }, 320);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, locale]);

  return (
    <div
      data-no-smartlink
      className="absolute inset-0 z-40 flex flex-col bg-black/92 backdrop-blur-xl animate-in fade-in slide-in-from-top-4 duration-200"
      role="dialog"
      aria-label={t("title")}
    >
      <div className="mx-auto flex w-full max-w-xl items-center gap-2 px-3 pt-[calc(env(safe-area-inset-top,0px)+0.75rem)]">
        <button
          type="button"
          onClick={onClose}
          aria-label={t("close")}
          className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-white hover:bg-white/10"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden />
        </button>
        <label className="flex h-11 flex-1 items-center gap-2 rounded-full bg-white/10 px-4 ring-1 ring-white/15 focus-within:ring-cyan-400">
          <Search className="h-4 w-4 shrink-0 text-white/50" aria-hidden />
          <input
            ref={input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && onClose()}
            placeholder={t("placeholder")}
            className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-white/40"
            enterKeyHint="search"
          />
          {query && (
            <button type="button" onClick={() => setQuery("")} aria-label={t("clear")} className="cursor-pointer text-white/50 hover:text-white">
              <X className="h-4 w-4" aria-hidden />
            </button>
          )}
        </label>
      </div>

      <div className="mx-auto mt-4 w-full max-w-xl flex-1 overflow-y-auto px-3 pb-8">
        {searching && loading && (
          <p className="flex items-center justify-center gap-2 py-6 text-xs text-white/50">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            {t("searching")}
          </p>
        )}
        {!loading && shown && shown.length === 0 && <p className="py-10 text-center text-sm text-white/50">{t("noResults")}</p>}
        {!shown && !(searching && loading) && <p className="py-10 text-center text-sm text-white/40">{t("hint")}</p>}
        <ul className="space-y-1.5">
          {shown?.map((c) => {
            const key = `${c.k}:${c.id}`;
            const poster = tmdbImage(c.pp);
            const off = unavailable.has(key);
            return (
              <li key={key}>
                <button
                  type="button"
                  disabled={off || pending === key}
                  onClick={() => onPick(c)}
                  className={cn(
                    "flex w-full cursor-pointer items-center gap-3 rounded-2xl p-2 text-left transition-colors hover:bg-white/10 disabled:cursor-default",
                    off && "opacity-45",
                  )}
                >
                  <span className="relative h-16 w-11 shrink-0 overflow-hidden rounded-lg bg-white/10">
                    {poster && <Image src={poster} alt="" fill sizes="44px" className="object-cover" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-white">{c.t}</span>
                    <span className="mt-0.5 flex items-center gap-2 text-[11px] text-white/55">
                      {tk(c.k)}
                      {c.y && <span>{c.y}</span>}
                      {c.r > 0 && (
                        <span className="flex items-center gap-0.5 text-amber-300">
                          <Star className="h-3 w-3 fill-current" aria-hidden />
                          {c.r.toFixed(1)}
                        </span>
                      )}
                    </span>
                    {off && <span className="mt-0.5 block text-[11px] text-amber-300">{t("unavailable")}</span>}
                  </span>
                  {pending === key && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-cyan-400" aria-hidden />}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
