import { NextRequest, NextResponse } from "next/server"
import { getCreatorSession } from "@/lib/creator-auth"
import { getReferralDashboardData } from "@/lib/referral-analytics"
import { getCreatorNotificationPrefs } from "@/lib/creator-notifications"
import { listCreatorPortalLandings } from "@/lib/campaign-landings"

export async function GET(req: NextRequest) {
  const session = await getCreatorSession()
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { searchParams } = new URL(req.url)
  const preset = searchParams.get("preset") || "30d"
  const from = searchParams.get("from")
  const to = searchParams.get("to")
  const referralCodeId = searchParams.get("codeId") || undefined
  const conversionType = (searchParams.get("conversionType") || "all") as
    | "all"
    | "SHOP_PURCHASE"
    | "SUBSCRIPTION_NEW"
    | "SUBSCRIPTION_RENEWAL"

  const [dashboard, notificationPrefs, portalLandings] = await Promise.all([
    getReferralDashboardData({
      preset,
      from,
      to,
      performerId: session.performerId ?? undefined,
      affiliateAccountId: session.affiliateAccountId ?? undefined,
      referralCodeId,
      conversionType,
      anonymizeCustomers: true,
    }),
    getCreatorNotificationPrefs(session.accountType, session.accountId),
    listCreatorPortalLandings(),
  ])

  const activeCampaignLandings = portalLandings.map((l) => ({
    id: l.id,
    slug: l.slug,
    title: l.title,
    headline: l.headline,
    promoCode: l.promoCode || null,
    expiresAt: l.expiresAt,
  }))

  return NextResponse.json({
    performer: session,
    notificationPrefs,
    activeCampaignLandings,
    ...dashboard,
  })
}
