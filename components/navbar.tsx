"use client";

import { SignedIn, SignedOut, useUser } from "@clerk/nextjs";
import {
  ArrowRight,
  BarChart3,
  ChevronDown,
  Clapperboard,
  Download,
  Megaphone,
  Menu,
  Search,
  ShieldCheck,
  X,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { memo, useCallback, useState } from "react";
import AccountCard from "@/components/auth/account-card";
import SignInLink from "@/components/auth/sign-in-link";
import LanguageSwitcher from "@/components/i18n/language-switcher";
import { Container } from "@/components/layout/container";
import ThemeToggle from "@/components/theme-toggle";
import BackButton from "@/components/nav/back-button";
import PrefSwitch from "@/components/prefs/pref-switch";
import { useIsAdmin } from "@/hooks/use-is-admin";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useScrolled } from "@/hooks/use-scrolled";
import { NAV_INLINE_COUNT, NAV_ITEMS } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import NavbarActions from "./navbar-actions";
import { RouletteNavButton } from "@/components/roulette/roulette-button";
import NewBadge, { NewDot } from "@/components/whats-new/new-badge";
import WhatsNewBell from "@/components/whats-new/whats-new-bell";
import { navFeature, useUnseenFeatures } from "@/lib/whats-new";

const inlineItems = NAV_ITEMS.slice(0, NAV_INLINE_COUNT);
const overflowItems = NAV_ITEMS.slice(NAV_INLINE_COUNT);
/** Shown only to the admin account (see hooks/use-is-admin.ts). */
const ADMIN_ITEMS = [
  { key: "analytics", href: "/analytics", icon: BarChart3 },
  { key: "mediaInfos", href: "/media-infos", icon: Clapperboard },
  { key: "communityReview", href: "/community/review", icon: ShieldCheck },
  { key: "adsControl", href: "/admin-ads-control", icon: Megaphone },
] as const;

export const Logo = memo(function Logo({ size = "md" }: { size?: "sm" | "md" }) {
  const t = useTranslations("common");
  return (
    <Link
      href="/"
      className="group flex shrink-0 items-center gap-2"
      aria-label={`${t("brandFirst")}${t("brandSecond")} — ${t("home")}`}
    >
      <span
        className={cn(
          "flex rotate-3 items-center justify-center rounded-xl bg-cyan-500 shadow-[0_0_20px_rgba(6,182,212,0.5)] transition-transform duration-300 group-hover:rotate-0",
          size === "md" ? "h-10 w-10" : "h-8 w-8 rounded-lg",
        )}
      >
        <span className={cn("font-black italic leading-none text-black", size === "md" ? "text-xl" : "text-base")}>
          L
        </span>
      </span>
      {/* Wordmark: hidden on phones in the top bar (icon only, more room) */}
      <span
        className={cn(
          "text-2xl font-black uppercase italic tracking-tighter text-foreground",
          size === "md" && "hidden sm:inline",
        )}
      >
        {t("brandFirst")}
        <span className="text-brand">{t("brandSecond")}</span>
      </span>
    </Link>
  );
});

/** Hamburger button; shows the user's avatar when signed in. */
function MenuButton(props: React.ComponentProps<"button">) {
  const menuHasNew = useUnseenFeatures().some((f) => f.navKey);
  const t = useTranslations("nav");
  const { user } = useUser();
  return (
    <button
      type="button"
      aria-label={t("openMenu")}
      {...props}
      className="relative flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-line-strong bg-elevated/50 px-3 text-foreground transition-colors hover:border-cyan-500/50 hover:bg-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
    >
      <Menu className="h-5 w-5" aria-hidden />
      <NewDot show={menuHasNew} className="-top-1 -right-1" />
      {user?.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- Clerk avatar (the global image loader is TMDB-only)
        <img src={user.imageUrl} alt="" className="h-7 w-7 rounded-full border border-line-strong object-cover" />
      )}
    </button>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="text-[10px] font-black uppercase tracking-[0.3em] text-fg-subtle">{children}</p>;
}

/**
 * Bar: logo, main links (xl+), search (lg+) and a menu button on every screen
 * size. Account, theme and language live in the menu drawer, which keeps the
 * bar uncluttered (no wrapping labels) at any width.
 */
export default function Navbar() {
  const t = useTranslations();
  const pathname = usePathname();
  const isScrolled = useScrolled(20);
  const [isOpen, setIsOpen] = useState(false);
  const isAdmin = useIsAdmin();

  // Keep the item highlighted on nested pages (e.g. /movies/123).
  const isActive = useCallback((href: string) => pathname === href || pathname.startsWith(`${href}/`), [pathname]);
  const isMoreActive = overflowItems.some((item) => isActive(item.href));
  const unseen = useUnseenFeatures();
  const overflowHasNew = overflowItems.some((item) => unseen.some((f) => f.navKey === item.key));


  return (
    <nav
      aria-label={t("nav.mainNavigation")}
      className={cn(
        "fixed top-0 z-100 w-full transition-[padding,background-color] duration-500",
        isScrolled
          ? "border-b border-line bg-background/85 py-3 backdrop-blur-xl"
          : "bg-linear-to-b from-background/90 to-transparent py-5",
      )}
    >
      {/* UI STANDARD: same container as every page and the footer. */}
      <Container className="flex items-center justify-between gap-6">
        <div className="flex min-w-0 items-center gap-10">
          {/* Back + logo: the back button sits just left of the logo (small on phones);
              on very wide screens it moves to the far left edge of the bar. */}
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <BackButton className="2xl:absolute 2xl:top-1/2 2xl:left-8 2xl:-translate-y-1/2" />
            <Logo />
          </div>

          <div className="hidden items-center gap-8 xl:flex">
            {inlineItems.map((item) => (
              <Link
                key={item.key}
                href={item.href}
                aria-current={isActive(item.href) ? "page" : undefined}
                className={cn(
                  "whitespace-nowrap text-[10px] font-black uppercase tracking-[0.2em] transition-colors hover:text-brand",
                  isActive(item.href) ? "text-brand" : "text-fg-muted",
                )}
              >
                <span className="relative inline-flex items-center gap-1.5">
                  {t(`nav.${item.key}`)}
                  <NewBadge feature={navFeature(item.key)?.id} />
                </span>
              </Link>
            ))}

            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  "group flex cursor-pointer items-center gap-1 whitespace-nowrap text-[10px] font-black uppercase tracking-[0.2em] outline-none transition-colors hover:text-brand focus-visible:text-brand",
                  isMoreActive ? "text-brand" : "text-fg-muted",
                )}
              >
                <span className="relative">
                  {t("nav.more")}
                  <NewDot show={overflowHasNew} className="-top-1.5 -right-2.5" />
                </span>
                <ChevronDown className="h-3 w-3 transition-transform duration-300 group-data-[state=open]:rotate-180" />
              </DropdownMenuTrigger>
              <DropdownMenuContent className="z-100 min-w-45 rounded-md border border-line-strong bg-surface/95 p-2 backdrop-blur-2xl">
                {overflowItems.map((item) => {
                  const active = isActive(item.href);
                  return (
                    <DropdownMenuItem key={item.key} asChild>
                      <Link
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex items-center justify-between rounded-md px-4 py-3 text-[10px] font-black uppercase tracking-widest transition-colors focus:bg-cyan-500 focus:text-black",
                          active ? "bg-tint text-brand" : "text-fg-muted",
                        )}
                      >
                        <span className="flex items-center gap-2">
                          {t(`nav.${item.key}`)}
                          <NewBadge feature={navFeature(item.key)?.id} />
                        </span>
                        {item.key === "downloadApp" ? (
                          <Download className="h-3.5 w-3.5 text-brand" aria-hidden />
                        ) : (
                          active && <Zap className="h-3 w-3 fill-current" />
                        )}
                      </Link>
                    </DropdownMenuItem>
                  );
                })}
                {isAdmin && (
                  <>
                    <div role="separator" className="my-2 h-px bg-line" />
                    <p className="flex items-center gap-1.5 px-4 pt-1 pb-1.5 text-[9px] font-black tracking-[0.25em] text-brand uppercase">
                      <ShieldCheck className="h-3 w-3" aria-hidden />
                      {t("nav.admin")}
                    </p>
                    {ADMIN_ITEMS.map(({ key, href, icon: Icon }) => {
                      const active = isActive(href);
                      return (
                        <DropdownMenuItem key={key} asChild>
                          <Link
                            href={href}
                            aria-current={active ? "page" : undefined}
                            className={cn(
                              "flex items-center justify-between rounded-md px-4 py-3 text-[10px] font-black uppercase tracking-widest transition-colors focus:bg-cyan-500 focus:text-black",
                              active ? "bg-tint text-brand" : "text-fg-muted",
                            )}
                          >
                            {t(`nav.${key}`)}
                            <Icon className="h-3.5 w-3.5 text-brand" aria-hidden />
                          </Link>
                        </DropdownMenuItem>
                      );
                    })}
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {/* What's new: unread count + drawer of recent features */}
          <WhatsNewBell />
          <NavbarActions />

          {/* "I don't know what to watch — pick one for me" */}
          <RouletteNavButton />

          {/* Phones & tablets: search icon → /search (the bar has the full search box from lg up) */}
          <Link
            href="/search"
            aria-label={t("search.trigger")}
            className="rounded-xl border border-cyan-500/40 bg-elevated/50 p-3 text-brand-bright outline-none transition-colors hover:border-cyan-400 focus-visible:ring-2 focus-visible:ring-cyan-500 lg:hidden"
          >
            <Search className="h-5 w-5" aria-hidden />
          </Link>

          <Sheet open={isOpen} onOpenChange={setIsOpen}>
            <SheetTrigger asChild>
              <MenuButton />
            </SheetTrigger>

            <SheetContent
              side="right"
              showCloseButton={false}
              className="z-100 flex w-full flex-col border-line-strong bg-background/95 p-0 backdrop-blur-2xl sm:w-100 sm:max-w-100"
            >
              <div className="flex w-full shrink-0 items-center justify-between p-6">
                <SheetTitle className="text-2xl font-black uppercase italic tracking-tighter text-foreground">
                  {t("nav.menuTitle")}
                  <span className="text-brand">.</span>
                </SheetTitle>
                <SheetClose asChild>
                  <button
                    type="button"
                    aria-label={t("nav.closeMenu")}
                    className="rounded-xl border border-line-strong bg-elevated/50 p-3 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-cyan-500"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </SheetClose>
              </div>

              <div className="flex flex-1 flex-col gap-10 overflow-y-auto px-6 pb-10 no-scrollbar">
                {/* Account */}
                <section className="space-y-3">
                  <SectionLabel>{t("nav.account")}</SectionLabel>
                  <SignedIn>
                    <AccountCard onAction={() => setIsOpen(false)} />
                  </SignedIn>
                  <SignedOut>
                    <div className="grid grid-cols-2 gap-3">
                      <SignInLink
                        onNavigate={() => setIsOpen(false)}
                        className="rounded-2xl border border-line-strong py-4 text-center text-[10px] font-black uppercase tracking-[0.2em] text-foreground transition-colors hover:border-cyan-500/50"
                      >
                        {t("auth.signIn")}
                      </SignInLink>
                      <SignInLink
                        route="/sign-up"
                        onNavigate={() => setIsOpen(false)}
                        className="flex items-center justify-center gap-2 rounded-2xl bg-inverse py-4 text-center text-[10px] font-black uppercase tracking-[0.2em] text-inverse-fg transition-colors hover:bg-cyan-500 hover:text-black"
                      >
                        {t("auth.join")}
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                      </SignInLink>
                    </div>
                  </SignedOut>
                </section>

                {/* Search (the bar has its own search from lg up): opens the full /search page */}
                <Link
                  href="/search"
                  onClick={() => setIsOpen(false)}
                  className="group relative block shrink-0 lg:hidden"
                >
                  <span
                    aria-hidden
                    className="absolute -inset-0.5 rounded-2xl bg-linear-to-r from-cyan-500 to-blue-600 opacity-20 blur transition duration-500 group-hover:opacity-40"
                  />
                  <span className="relative flex items-center gap-3 overflow-hidden rounded-2xl border border-line-strong bg-surface py-2 pr-2 pl-4">
                    <Search className="h-5 w-5 text-brand-bright" aria-hidden />
                    <span className="flex-1 truncate py-2 text-sm font-bold uppercase tracking-widest text-fg-faint">
                      {t("search.mobilePlaceholder")}
                    </span>
                    <span className="rounded-xl bg-inverse p-3 text-inverse-fg">
                      <ArrowRight className="h-4 w-4" aria-hidden />
                    </span>
                  </span>
                </Link>

                {/* Navigation */}
                <section className="space-y-4">
                  <SectionLabel>{t("nav.menu")}</SectionLabel>
                  <div className="flex flex-col gap-4">
                    {NAV_ITEMS.map((item) => {
                      const active = isActive(item.href);
                      return (
                        <SheetClose key={item.key} asChild>
                          <Link
                            href={item.href}
                            aria-current={active ? "page" : undefined}
                            className={cn(
                              "group flex items-center justify-between text-xl font-black uppercase italic tracking-tighter transition-colors",
                              active ? "text-foreground" : "text-fg-subtle hover:text-foreground",
                            )}
                          >
                            <span className={cn("flex items-center gap-2", item.key === "downloadApp" && !active && "text-brand")}>
                              {t(`nav.${item.key}`)}
                              <NewBadge feature={navFeature(item.key)?.id} className="text-[9px]" />
                            </span>
                            {item.key === "downloadApp" ? (
                              <Download className="h-5 w-5 text-brand" aria-hidden />
                            ) : (
                              <Zap
                                className={cn(
                                  "h-5 w-5 text-brand",
                                  active ? "opacity-100" : "opacity-0 group-hover:opacity-100",
                                )}
                              />
                            )}
                          </Link>
                        </SheetClose>
                      );
                    })}
                  </div>
                </section>

                {/* Admin (only for the admin account) */}
                {isAdmin && (
                  <section className="space-y-3 rounded-3xl border border-cyan-500/30 bg-cyan-500/5 p-5">
                    <SectionLabel>
                      <span className="inline-flex items-center gap-1.5">
                        <ShieldCheck className="h-3.5 w-3.5 text-brand" aria-hidden />
                        {t("nav.admin")}
                      </span>
                    </SectionLabel>
                    <div className="grid grid-cols-2 gap-2">
                      {ADMIN_ITEMS.map(({ key, href, icon: Icon }) => {
                        const active = isActive(href);
                        return (
                          <SheetClose key={key} asChild>
                            <Link
                              href={href}
                              aria-current={active ? "page" : undefined}
                              className={cn(
                                "flex items-center gap-2 rounded-2xl border px-3 py-3 text-xs font-black tracking-wide uppercase transition-colors",
                                active
                                  ? "border-cyan-500/50 bg-cyan-500/15 text-brand"
                                  : "border-line-strong bg-tint text-fg-soft hover:text-foreground",
                              )}
                            >
                              <Icon className="h-4 w-4 shrink-0 text-brand" aria-hidden />
                              <span className="truncate">{t(`nav.${key}`)}</span>
                            </Link>
                          </SheetClose>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Preferences */}
                <section className="mt-auto space-y-4 rounded-3xl border border-line bg-tint-soft p-5">
                  <SectionLabel>{t("nav.preferences")}</SectionLabel>
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-fg-muted">{t("theme.label")}</p>
                    <ThemeToggle variant="full" />
                  </div>
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-fg-muted">{t("language.label")}</p>
                    <LanguageSwitcher align="start" className="w-full justify-between" />
                  </div>
                  <div className="space-y-2">
                    <PrefSwitch pref="frOnly" />
                    <PrefSwitch pref="dataSaver" />
                    <PrefSwitch pref="noSeasonal" />
                  </div>
                </section>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </Container>
    </nav>
  );
}
