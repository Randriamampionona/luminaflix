import { auth, currentUser } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/layout/page-header";
import { PageShell } from "@/components/layout/page-shell";
import ReferralDashboard from "@/components/referral/referral-dashboard";
import { dashboardOf, getOrCreateAccount, ipHashOf } from "@/lib/referral/server";
import { SITE_URL } from "@/lib/site-url";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("metadata.pages");
  return { title: t("referralMe"), robots: { index: false, follow: false } };
}

/** /referral/me — signed-in members: link, stats, banked / running ad-free time, gifts. */
export default async function ReferralMePage() {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in?redirect_url=%2Freferral%2Fme");
  const [t, user, h] = await Promise.all([getTranslations("referral.me"), currentUser(), headers()]);
  const name = user?.username || [user?.firstName, user?.lastName].filter(Boolean).join(" ") || "Membre";
  // The owner's IP (hashed) is remembered so their own visits never count.
  const account = await getOrCreateAccount(userId, name, ipHashOf(h) ?? undefined);

  return (
    <PageShell>
      <PageHeader eyebrow={t("eyebrow")} title={t("title")} accent={t("accent")} description={t("description")} />
      <ReferralDashboard initial={dashboardOf(account)} link={`${SITE_URL}/r/${account.code}`} />
    </PageShell>
  );
}
