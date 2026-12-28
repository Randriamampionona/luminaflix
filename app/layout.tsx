import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { frFR } from "@clerk/localizations";
import { shadcn } from "@clerk/themes";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import NextTopLoader from "nextjs-toploader";
import Navbar from "@/components/navbar";
import Footer from "@/components/footer";
import PostAuthRedirect from "@/components/auth/post-auth-redirect";
import ThemeProvider from "@/components/providers/theme-provider";
import { MediaDetailsProvider } from "@/components/media/media-details-provider";
import Toaster from "@/components/providers/toaster";
import FcmPermissionModal from "@/components/fcm-permission-modal";
import AuthPromptModal from "@/components/auth-prompt-modal";
import LiveVisitorChat from "@/components/live-visitor-chat";
import SeasonalLayer from "@/components/seasonal/seasonal-layer";
import PrefsScript from "@/components/prefs/prefs-script";
import EngagementTracker from "@/components/engagement-tracker";
import AppMovedNotice from "@/components/app-moved-notice";
import AdFreeSync from "@/components/ads/ad-free-sync";
import AdScripts from "@/components/ads/ad-scripts";
import SmartlinkInterceptor from "@/components/ads/smartlink-interceptor";
import AccessGuard from "@/components/ads/access-guard";
import GiftFab from "@/components/referral/gift-fab";
import ReferralVisitTracker from "@/components/referral/referral-visit-tracker";
import AppVersionGuard from "@/components/app-version-guard";
import PullToReload from "@/components/nav/pull-to-reload";
import AnalyticsTracker from "@/components/analytics/analytics-tracker";
import OfflineGuard from "@/components/offline-guard";
import UploadWidget from "@/components/community/upload-widget";
import PlayerDock from "@/components/mini-player/player-dock";
import RouletteDialog from "@/components/roulette/roulette-dialog";
import ShortsAnnouncement from "@/components/shorts/shorts-announcement";
import PWAInstallModal from "@/components/pwa/pwa-install-modal";
import OnboardingWizard from "@/components/onboarding/onboarding-wizard";
import ServiceWorkerRegistrar from "@/components/pwa/service-worker-registrar";
import { PWA_CAPTURE_SCRIPT } from "@/hooks/use-pwa-install";
import { localeMeta, type Locale } from "@/i18n/config";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const viewport: Viewport = {
  // Browser UI colour follows the OS scheme (the page follows the user's choice).
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f5f7" },
    { media: "(prefers-color-scheme: dark)", color: "#020202" },
  ],
  width: "device-width",
  initialScale: 1,
  // No pinch-to-zoom: the app (and the installed PWA) behaves like a native app.
  maximumScale: 1,
  userScalable: false,
};

const DOMAIN = process.env.NEXT_PUBLIC_DOMAIN || "http://localhost:3000";

/** Google AdSense publisher id (AdSense → Sites → lumina-flix.live). */
const ADSENSE_CLIENT = "ca-pub-5906051574535378";

/** HilltopAds site verification (HilltopAds → Manage Site & Zones → Meta tag). */
const HILLTOPADS_VERIFICATION = "963987561cc99496659a69215d82f65151893ba4";

export async function generateMetadata(): Promise<Metadata> {
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations("metadata");

  return {
    metadataBase: new URL(DOMAIN),
    title: { default: t("defaultTitle"), template: "%s | LuminaFlix" },
    description: t("description"),
    robots: { index: true, follow: true },
    keywords: ["streaming", "movies", "tv shows", "anime", "k-drama", "luminaflix"],
    authors: [{ name: "Tooj Rtn" }],
    creator: "Tooj Rtn",
    publisher: "LuminaFlix",
    // Installable on iPhone / iPad (also required there for push notifications).
    appleWebApp: { capable: true, title: "LuminaFlix", statusBarStyle: "black-translucent" },
    icons: { apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }] },
    // Next only emits the newer `mobile-web-app-capable`; older iOS versions read this one.
    // google-adsense-account: Google AdSense site ownership (the "Meta tag" method).
    // HILLTOPADS_VERIFICATION: HilltopAds site ownership (their "Meta tag" method).
    other: {
      "apple-mobile-web-app-capable": "yes",
      "google-adsense-account": ADSENSE_CLIENT,
      [HILLTOPADS_VERIFICATION]: HILLTOPADS_VERIFICATION,
    },
    // HilltopAds "Boost your revenue": <meta name="referrer" content="no-referrer-when-downgrade" />
    referrer: "no-referrer-when-downgrade",
    openGraph: {
      type: "website",
      locale: localeMeta[locale].og,
      alternateLocale: Object.values(localeMeta)
        .map((m) => m.og)
        .filter((og) => og !== localeMeta[locale].og),
      url: DOMAIN,
      siteName: "LuminaFlix",
      title: "LuminaFlix",
      description: t("ogDescription"),
      images: [{ url: "/og-image.png", width: 1024, height: 1024, alt: t("ogAlt") }],
    },
  };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const locale = (await getLocale()) as Locale;

  return (
    <ClerkProvider
      localization={locale === "fr" ? frFR : undefined}
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      // Clerk reads the same CSS tokens as the app, so it follows light/dark.
      appearance={{
        baseTheme: shadcn,
        variables: { colorPrimary: "#06b6d4", colorPrimaryForeground: "#000000", borderRadius: "0.75rem" },
      }}
    >
      {/* No hard-coded "dark": next-themes sets the class before first paint. */}
      <html lang={locale} suppressHydrationWarning>
        <body className={`${geistSans.variable} ${geistMono.variable} bg-background antialiased`}>
          {/* Catches the browser's install prompt before React loads (see hooks/use-pwa-install.ts). */}
          <script dangerouslySetInnerHTML={{ __html: PWA_CAPTURE_SCRIPT }} />
          <ThemeProvider>
            <NextIntlClientProvider>
              <NextTopLoader
                color="#06b6d4"
                initialPosition={0.08}
                crawlSpeed={200}
                height={3}
                crawl
                showSpinner={false}
                easing="ease"
                speed={200}
                shadow="0 0 10px #06b6d4, 0 0 5px #06b6d4"
              />
              <MediaDetailsProvider>
                <Navbar />
                {children}
                <Footer />
              </MediaDetailsProvider>
              {/* Player videos: over the player box on its page, floating mini-player everywhere else */}
              <PlayerDock />
              {/* "Pick one for me" (navbar dice, home banner) */}
              <RouletteDialog />
              {/* Lumina Shorts launch: once per browser, after the onboarding */}
              <ShortsAnnouncement />
              <PostAuthRedirect />
              <Toaster />
              {/* Reminders (small cards) after the first-visit onboarding: notifications, account (signed-out only), install */}
              <FcmPermissionModal />
              <AuthPromptModal />
              {/* Admin → visitor live chat: invisible until the admin writes (Realtime Database). */}
              <LiveVisitorChat />
              {/* Halloween, Christmas, New Year, Valentine's Day decorations (nothing outside events). */}
              <SeasonalLayer />
              {/* Data-saver preference applied before the first paint */}
              <PrefsScript />
              {/* Visits (good moments for the app / account offers) + daily streak for badges */}
              <EngagementTracker />
              {/* Once, for visitors coming from the old address (lumina-flix.vercel.app) */}
              <AppMovedNotice />
              {/* Monetag Smartlinks on links & buttons (first 1–2 clicks of a cycle, new tab) */}
              {/* Ad-free time (referral rewards): decides whether ads load at all */}
              <AdFreeSync />
              <AdScripts />
              {/* Visits arriving through a member's referral link (/r/CODE) */}
              <ReferralVisitTracker />
              <SmartlinkInterceptor />
              {/* Ad blocker / VPN: "please turn it off" (not for the admin or ad-free members) */}
              <AccessGuard />
              {/* Floating "ad-free gift" button, bottom-left (the upload widget stacks above it) */}
              <GiftFab />
              {/* Tabs left open on an old version load the new one (page change / idle player) */}
              <AppVersionGuard />
              {/* Grab handle at the top center: pull down to reload the app */}
              <PullToReload />
              {/* Page-view tracking → ANALYTICS collection (admin dashboard at /analytics) */}
              <AnalyticsTracker />
              <ServiceWorkerRegistrar />
              <PWAInstallModal />
              {/* First visit: notifications, account, app, genres — one step at a time */}
              <OnboardingWizard />
              <OfflineGuard />
              {/* Community uploads keep going while browsing: floating progress (hidden on /community/upload) */}
              <UploadWidget />
            </NextIntlClientProvider>
          </ThemeProvider>
        </body>
      </html>
    </ClerkProvider>
  );
}