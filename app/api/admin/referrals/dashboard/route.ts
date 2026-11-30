import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/auth"
import { hasPermission, type AdminRole } from "@/lib/admin-permissions"
import { getReferralDashboardData } from "@/lib/referral-analytics"

export async function GET(req: NextRequest) {
  const session = await auth()
  const role = session?.user?.adminRole as AdminRole | null
  if (!session?.user?.id || !hasPermission(role, "referrals")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { searchParams } = new URL(req.url)
  const preset = searchParams.get("preset") || "30d"
  const from = searchParams.get("from")
  const to = searchParams.get("to")
  const ownerType = (searchParams.get("ownerType") || "all") as
    | "all"
    | "performer"
    | "partner"
  const conversionType = (searchParams.get("conversionType") || "all") as
    | "all"
    | "SHOP_PURCHASE"
    | "SUBSCRIPTION_NEW"
    | "SUBSCRIPTION_RENEWAL"

  const data = await getReferralDashboardData({
    preset,
    from,
    to,
    ownerType,
    conversionType,
    anonymizeCustomers: false,
  })

  return NextResponse.json(data)
}
