"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { getForYou } from "@/action/get-for-you.action";
import MovieRow from "@/components/movie-row";
import { useFavoriteGenres } from "@/lib/favorite-genres";
import type { Movie } from "@/typing";

/**
 * Home: "For you · Action, Comedy" from the genres picked in the onboarding
 * (nothing when none were picked).
 */
export default function ForYouRow() {
  const t = useTranslations("home");
  const tGenre = useTranslations("onboarding.genres.list");
  const genres = useFavoriteGenres();
  const key = genres.join(",");
  const [result, setResult] = useState<{ key: string; items: Movie[] } | null>(null);

  useEffect(() => {
    if (!key) return;
    let active = true;
    void getForYou(key.split(",").map(Number))
      .catch(() => [] as Movie[])
      .then((items) => {
        if (active) setResult({ key, items });
      });
    return () => {
      active = false;
    };
  }, [key]);

  if (!key || !result || result.key !== key) return null;
  const names = genres
    .slice(0, 3)
    .map((id) => tGenre(String(id) as "28"))
    .join(", ");
  return <MovieRow title={t("forYou", { genres: genres.length > 3 ? `${names}…` : names })} movies={result.items} type="movie" />;
}
