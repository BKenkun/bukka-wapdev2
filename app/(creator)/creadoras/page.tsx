import { redirect } from "next/navigation"
import { getCreatorSession } from "@/lib/creator-auth"
import { getReferralDashboardData } from "@/lib/referral-analytics"
import { CreatorDashboardClient } from "@/components/creator/creator-dashboard-client"

export const dynamic = "force-dynamic"

export default async function CreatorDashboardPage() {
  const session = await getCreatorSession()
  if (!session) {
    redirect("/creadoras/login")
  }

  const initialData = await getReferralDashboardData({
    preset: "30d",
    performerId: session.performerId ?? undefined,
    affiliateAccountId: session.affiliateAccountId ?? undefined,
    anonymizeCustomers: true,
  })

  return (
    <CreatorDashboardClient
      initialPerformer={session}
      initialData={initialData}
    />
  )
}
