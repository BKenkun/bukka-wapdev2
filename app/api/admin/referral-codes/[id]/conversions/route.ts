import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { hasPermission, type AdminRole } from "@/lib/admin-permissions"
import { getReferralDashboardData } from "@/lib/referral-analytics"

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const session = await auth()
  const role = session?.user?.adminRole as AdminRole | null
  if (!session?.user?.id || !hasPermission(role, "referrals")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { id } = await ctx.params
  const code = await prisma.referralCode.findUnique({
    where: { id },
    select: {
      id: true,
      code: true,
      totalClicks: true,
      totalRevenue: true,
      usedCount: true,
      commissionPercent: true,
      continueRecurringOnDisable: true,
    },
  })
  if (!code) return NextResponse.json({ error: "No encontrado" }, { status: 404 })

  const { searchParams } = new URL(req.url)
  const preset = searchParams.get("preset") || "all"
  const from = searchParams.get("from")
  const to = searchParams.get("to")

  const dashboard = await getReferralDashboardData({
    preset,
    from,
    to,
    referralCodeId: id,
    anonymizeCustomers: false,
  })

  // Also compute current & previous month commission specifically
  const now = new Date()
  const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1)
  const previousMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1)

  const monthRows = await prisma.referralConversion.findMany({
    where: {
      referralCodeId: id,
      status: "CONFIRMED",
      createdAt: { gte: previousMonthStart },
    },
    select: { amount: true, commissionAmount: true, commissionPercent: true, createdAt: true },
  })

  const fallbackPct = Number(code.commissionPercent)
  let commissionCurrentMonth = 0
  let commissionPreviousMonth = 0
  for (const r of monthRows) {
    const comm =
      Number(r.commissionAmount) > 0
        ? Number(r.commissionAmount)
        : Number(r.commissionPercent) > 0
          ? (Number(r.amount) * Number(r.commissionPercent)) / 100
          : (Number(r.amount) * fallbackPct) / 100
    if (r.createdAt >= currentMonthStart) {
      commissionCurrentMonth += comm
    } else {
      commissionPreviousMonth += comm
    }
  }

  const round2 = (n: number) => Math.round(n * 100) / 100

  return NextResponse.json({
    code: {
      id: code.id,
      code: code.code,
      totalClicks: code.totalClicks,
      totalRevenue: Number(code.totalRevenue),
      usedCount: code.usedCount,
      commissionPercent: fallbackPct,
      continueRecurringOnDisable: code.continueRecurringOnDisable,
    },
    range: dashboard.range,
    summary: {
      conversions: dashboard.summary.conversions,
      shopCount: dashboard.summary.shopCount,
      subscriptionCount: dashboard.summary.newSubCount + dashboard.summary.renewalCount,
      newSubCount: dashboard.summary.newSubCount,
      renewalCount: dashboard.summary.renewalCount,
      refundedCount: dashboard.summary.refundedCount,
      totalRevenue: dashboard.summary.revenue,
      clicksInRange: dashboard.summary.clicks,
      conversionRate: dashboard.summary.conversionRate,
      commissionCurrentMonth: round2(commissionCurrentMonth),
      commissionPreviousMonth: round2(commissionPreviousMonth),
      commissionTotal: dashboard.summary.commissionEarned,
    },
    series: dashboard.series,
    conversions: dashboard.conversions,
  })
}
