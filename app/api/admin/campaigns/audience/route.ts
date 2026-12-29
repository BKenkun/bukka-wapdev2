import { NextRequest, NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/admin-api-guard"
import {
  resolveCampaignAudience,
  type CampaignAudienceSegment,
} from "@/lib/email-campaigns"

const VALID_SEGMENTS: CampaignAudienceSegment[] = [
  "newsletter_subscribers",
  "all_users",
  "active_members",
  "free_users",
  "all_contacts",
]

export async function GET(req: NextRequest) {
  const guard = await requireAdminApi(req, "campaigns")
  if ("response" in guard) return guard.response

  const segmentParam = req.nextUrl.searchParams.get("segment") || "newsletter_subscribers"
  const segment = VALID_SEGMENTS.includes(segmentParam as CampaignAudienceSegment)
    ? (segmentParam as CampaignAudienceSegment)
    : "newsletter_subscribers"

  try {
    const resolution = await resolveCampaignAudience(segment)
    return NextResponse.json({
      segment: resolution.segment,
      totalRaw: resolution.totalRaw,
      eligibleCount: resolution.eligibleCount,
      excludedOptOutCount: resolution.excludedOptOutCount,
    })
  } catch (error) {
    console.error("[AdminCampaigns] Audience count error:", error)
    return NextResponse.json(
      { error: "Error al calcular la audiencia" },
      { status: 500 }
    )
  }
}
