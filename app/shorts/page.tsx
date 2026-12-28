import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import ShortsFeed from "@/components/shorts/shorts-feed";
import { parseShortParam } from "@/lib/shorts/types";

type SearchParams = Promise<{ s?: string; v?: string }>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("shorts");
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    alternates: { canonical: "/shorts" },
    openGraph: { title: t("metaTitle"), description: t("metaDescription"), type: "website" },
  };
}

/**
 * Lumina Shorts (components/shorts/shorts-feed.tsx). A shared link opens a
 * given short first: /shorts?s=movie-969681&v=<YouTube key>.
 */
export default async function ShortsPage({ searchParams }: { searchParams: SearchParams }) {
  const { s, v } = await searchParams;
  return <ShortsFeed initial={parseShortParam(s, v)} />;
}
