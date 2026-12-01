import { auth } from "@clerk/nextjs/server";
import { ArrowRight, BadgeCheck, CalendarDays, Gift, ShieldCheck, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Container } from "@/components/layout/container";

export async function generateMetadata(): Promise<Metadata> {
  const [t, tl] = await Promise.all([getTranslations("metadata.pages"), getTranslations("referral.landing")]);
  return { title: t("referral"), description: tl("description"), alternates: { canonical: "/referral" } };
}

const WAY_ICONS = [Users, Gift, CalendarDays];

/** /referral — how to remove ads without paying (public page). */
export default async function ReferralPage() {
  const [t, { userId }] = await Promise.all([getTranslations("referral.landing"), auth()]);
  const ways = t.raw("ways") as { title: string; value: string; body: string }[];
  const steps = t.raw("steps") as { title: string; body: string }[];
  const rules = t.raw("rules") as string[];
  const cta =
    "inline-flex items-center justify-center gap-2 rounded-2xl bg-cyan-500 px-7 py-4 text-sm font-black tracking-widest text-black uppercase shadow-[0_14px_40px_-12px_rgba(6,182,212,0.8)] hover:bg-cyan-400";

  return (
    <main className="min-h-screen bg-background pb-20 text-foreground">
      <section className="relative overflow-hidden border-b border-line">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="absolute -top-40 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-fuchsia-500/15 blur-3xl" />
          <div className="absolute top-40 -left-40 h-80 w-80 rounded-full bg-cyan-500/20 blur-3xl" />
        </div>
        <Container className="relative flex flex-col items-center gap-6 pt-36 pb-20 text-center sm:pt-44">
          <span className="inline-flex items-center gap-2 rounded-full border border-fuchsia-500/40 bg-fuchsia-500/10 px-4 py-1.5 text-[10px] font-black tracking-[0.25em] text-fuchsia-500 uppercase">
            <Gift className="h-3.5 w-3.5" aria-hidden />
            {t("eyebrow")}
          </span>
          <h1 className="text-5xl leading-none font-black tracking-tight uppercase italic sm:text-7xl">
            {t("title")} <span className="text-brand">{t("accent")}</span>
          </h1>
          <p className="max-w-2xl text-base text-fg-muted sm:text-lg">{t("description")}</p>
          <p className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 px-4 py-2 text-sm font-black text-emerald-600 dark:text-emerald-400">
            <BadgeCheck className="h-4 w-4" aria-hidden />
            {t("free")}
          </p>
          {userId ? (
            <Link href="/referral/me" className={cta}>
              {t("ctaMe")}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          ) : (
            <Link href="/sign-in?redirect_url=%2Freferral%2Fme" className={cta}>
              {t("ctaSignIn")}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          )}
        </Container>
      </section>

      <Container className="space-y-16 pt-14">
        <section className="space-y-6">
          <h2 className="text-2xl font-black tracking-tight uppercase italic">
            {t("waysTitle")}
            <span className="text-brand not-italic">.</span>
          </h2>
          <ul className="grid gap-4 md:grid-cols-3">
            {ways.map((way, i) => {
              const Icon = WAY_ICONS[i] ?? Gift;
              return (
                <li key={way.title} className="space-y-3 rounded-3xl border border-line bg-surface p-6">
                  <div className="flex items-center justify-between">
                    <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-fuchsia-500/15 text-fuchsia-500">
                      <Icon className="h-5 w-5" aria-hidden />
                    </span>
                    <span className="rounded-full bg-cyan-500 px-3 py-1 text-sm font-black text-black">
                      {way.value}
                    </span>
                  </div>
                  <h3 className="text-lg font-black">{way.title}</h3>
                  <p className="text-sm leading-relaxed text-fg-muted">{way.body}</p>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="space-y-6">
          <h2 className="text-2xl font-black tracking-tight uppercase italic">
            {t("howTitle")}
            <span className="text-brand not-italic">.</span>
          </h2>
          <ol className="grid gap-4 md:grid-cols-3">
            {steps.map((step, i) => (
              <li key={step.title} className="space-y-2 rounded-3xl border border-line bg-surface p-6">
                <span className="text-[10px] font-black tracking-widest text-fg-faint uppercase">0{i + 1}</span>
                <h3 className="text-base font-black">{step.title}</h3>
                <p className="text-sm leading-relaxed text-fg-muted">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="space-y-4 rounded-3xl border border-amber-400/40 bg-amber-400/5 p-6">
          <h2 className="flex items-center gap-2 text-lg font-black">
            <ShieldCheck className="h-5 w-5 text-amber-500" aria-hidden />
            {t("rulesTitle")}
          </h2>
          <ul className="space-y-2 text-sm leading-relaxed text-fg-muted">
            {rules.map((rule) => (
              <li key={rule} className="flex gap-2">
                <span aria-hidden className="text-amber-500">
                  •
                </span>
                {rule}
              </li>
            ))}
          </ul>
        </section>
      </Container>
    </main>
  );
}
