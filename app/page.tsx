import QuickAccess from "@/components/home/quick-access";
import { Suspense } from "react";
import HomeCTA from "@/components/home-cta";
import BecauseYouWatched from "@/components/home/because-you-watched";
import ForYouRow from "@/components/home/for-you-row";
import TopFans from "@/components/badges/top-fans";
import {
  CollectionsSection,
  CommunitySection,
  FeaturedSection,
  GenresSection,
  HeroSection,
  LatestRow,
  TopFilmsRow,
  TopTvRow,
} from "@/components/home/home-sections";
import { BannerSkeleton, GenreTilesSkeleton, HeroSkeleton, RowSkeleton } from "@/components/skeletons/home-skeletons";
import NewUsersBanner from "@/components/new-users-banner";
import { getWelcomeBanner } from "@/action/get-newest-users.action";
import PageAd from "@/components/ads/page-ad";
import { RouletteBanner } from "@/components/roulette/roulette-button";

/**
 * Streams section by section: each block has a skeleton that matches its
 * final layout, so the page fills in without jumps.
 */
export default async function HomePage() {
  // Cached (refreshed on every sign-up), so this is instant: decided before
  // rendering, the banner never flashes a skeleton when it's hidden.
  const welcome = await getWelcomeBanner();

  return (
    <main className="relative min-h-screen bg-background">
      <Suspense fallback={<HeroSkeleton />}>
        <HeroSection />

        {/* The app's sections at a glance, right under the hero */}
        <QuickAccess />
      </Suspense>

      {/* "I don't know what to watch — pick one for me" */}
      <RouletteBanner />

      {/* Shown for 7 days after the latest sign-up: welcome the newest members. */}
      {welcome && <NewUsersBanner users={welcome.users} />}

      <div className="relative">
        <Suspense fallback={<RowSkeleton />}>
          <TopFilmsRow />
        </Suspense>

        <PageAd />

        {/* From this browser's history; nothing on a first visit. */}
        <BecauseYouWatched />

        {/* From the genres picked in the first-visit onboarding; nothing otherwise. */}
        <ForYouRow />

        <Suspense fallback={<GenreTilesSkeleton />}>
          <GenresSection />
        </Suspense>

        <Suspense fallback={<RowSkeleton />}>
          <CollectionsSection />
        </Suspense>

        <Suspense fallback={<RowSkeleton />}>
          <TopTvRow />
        </Suspense>

        {/* Videos shared by members (approved by the admin) */}
        <Suspense fallback={null}>
          <CommunitySection />
        </Suspense>

        <Suspense fallback={<BannerSkeleton />}>
          <FeaturedSection />
        </Suspense>

        <HomeCTA />

        <Suspense fallback={null}>
          <TopFans />
        </Suspense>

        <Suspense fallback={<RowSkeleton />}>
          <LatestRow />
        </Suspense>
      </div>
    </main>
  );
}
