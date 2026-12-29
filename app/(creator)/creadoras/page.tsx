import { redirect } from "next/navigation"
import { getCreatorSession } from "@/lib/creator-auth"
import { getReferralDashboardData } from "@/lib/referral-analytics"
import { getCreatorNotificationPrefs } from "@/lib/creator-notifications"
import { listCreatorPortalLandings } from "@/lib/campaign-landings"
import { CreatorDashboardClient } from "@/components/creator/creator-dashboard-client"

export const dynamic = "force-dynamic"

export default async function CreatorDashboardPage() {
  const session = await getCreatorSession()
  if (!session) {
    redirect("/creadoras/login")
  }

  const [initialData, initialNotificationPrefs, portalLandings] = await Promise.all([
    getReferralDashboardData({
      preset: "30d",
      performerId: session.performerId ?? undefined,
      affiliateAccountId: session.affiliateAccountId ?? undefined,
      anonymizeCustomers: true,
    }),
    getCreatorNotificationPrefs(session.accountType, session.accountId),
    listCreatorPortalLandings(),
  ])

  const initialCampaignLandings = portalLandings.map((l) => ({
    id: l.id,
    slug: l.slug,
    title: l.title,
    headline: l.headline,
    promoCode: l.promoCode || null,
    expiresAt: l.expiresAt,
  }))

  return (
    <CreatorDashboardClient
      initialPerformer={session}
      initialData={initialData}
      initialNotificationPrefs={initialNotificationPrefs}
      initialCampaignLandings={initialCampaignLandings}
    />
  )
}
