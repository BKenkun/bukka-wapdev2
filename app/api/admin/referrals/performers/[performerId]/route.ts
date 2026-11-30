import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { hasPermission, type AdminRole } from "@/lib/admin-permissions"
import { getReferralDashboardData } from "@/lib/referral-analytics"

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ performerId: string }> }
) {
  const session = await auth()
  const role = session?.user?.adminRole as AdminRole | null
  if (!session?.user?.id || !hasPermission(role, "referrals")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { performerId } = await ctx.params
  const performer = await prisma.performer.findUnique({
    where: { id: performerId },
    select: {
      id: true,
      name: true,
      slug: true,
      profileImage: true,
      verified: true,
      portalEmail: true,
      portalActive: true,
      portalPassword: true,
      portalPayoutMethod: true,
      portalPayoutDetails: true,
      portalInviteExpiresAt: true,
    },
  })

  if (!performer) {
    return NextResponse.json({ error: "Actriz no encontrada" }, { status: 404 })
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
    performerId,
    referralCodeId,
    conversionType,
    anonymizeCustomers: false,
  })

  return NextResponse.json({
    performer: {
      id: performer.id,
      name: performer.name,
      slug: performer.slug,
      profileImage: performer.profileImage,
      verified: performer.verified,
      portalEmail: performer.portalEmail,
      portalActive: performer.portalActive,
      hasPortalPassword: Boolean(performer.portalPassword),
      portalPayoutMethod: performer.portalPayoutMethod,
      portalPayoutDetails: performer.portalPayoutDetails,
      portalInviteExpiresAt: performer.portalInviteExpiresAt?.toISOString() ?? null,
    },
    ...dashboard,
  })
}
