import { NextRequest, NextResponse } from "next/server"
import { getCreatorSession } from "@/lib/creator-auth"
import { getReferralDashboardData } from "@/lib/referral-analytics"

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

  const dashboard = await getReferralDashboardData({
    preset,
    from,
    to,
    performerId: session.performerId ?? undefined,
    affiliateAccountId: session.affiliateAccountId ?? undefined,
    referralCodeId,
    conversionType,
    anonymizeCustomers: true,
  })

  return NextResponse.json({
    performer: session,
    ...dashboard,
  })
}
