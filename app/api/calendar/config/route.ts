import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import {
  computeCalendarUnitPrice,
  isCampaignCurrentlyActive,
} from "@/lib/calendar-config"
import {
  buildAllStarsSlots,
  getCalendarCampaignConfig,
  getCalendarPhotoPool,
  resolveEditionSlots,
} from "@/lib/calendar-server"

export const dynamic = "force-dynamic"

export async function GET() {
  try {
    const [config, session] = await Promise.all([
      getCalendarCampaignConfig(),
      auth(),
    ])

    const active = isCampaignCurrentlyActive(config)

    // Check if logged-in user has a subscription shop discount
    let vipDiscountPercent = 0
    if (session?.user?.id) {
      const user = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: {
          SubscriptionPlan: {
            select: { shopDiscount: true },
          },
        },
      })
      vipDiscountPercent = user?.SubscriptionPlan?.shopDiscount || 0
    }

    if (!active) {
      return NextResponse.json(
        {
          active: false,
          campaign: {
            year: config.year,
            campaignTitle: config.campaignTitle,
            campaignSubtitle: config.campaignSubtitle,
            startsAt: config.startsAt,
            endsAt: config.endsAt,
          },
          vipDiscountPercent,
          editions: [],
          curatedPhotos: [],
          performers: [],
          defaultAllStarsSlots: [],
        },
        { headers: { "Cache-Control": "no-store" } }
      )
    }

    const pool = await getCalendarPhotoPool(config)
    const defaultAllStarsSlots = buildAllStarsSlots(pool)

    const resolvedEditions = config.editions
      .filter((ed) => ed.enabled)
      .map((ed) => {
        const slots = resolveEditionSlots(ed, pool)
        const pricing = computeCalendarUnitPrice(config, ed.mode, ed)
        return {
          ...ed,
          coverImageUrl: ed.coverImageUrl || slots[0]?.imageUrl || null,
          slots,
          price: pricing.total,
        }
      })

    const customPricing = computeCalendarUnitPrice(config, "custom", null)

    return NextResponse.json(
      {
        active: true,
        campaign: {
          year: config.year,
          campaignTitle: config.campaignTitle,
          campaignSubtitle: config.campaignSubtitle,
          startsAt: config.startsAt,
          endsAt: config.endsAt,
          basePrice: config.basePrice,
          customSupplement: config.customSupplement,
          customPrice: customPricing.total,
          allowVertical: config.allowVertical,
          allowHorizontal: config.allowHorizontal,
          defaultOrientation: config.defaultOrientation,
          defaultTheme: config.defaultTheme,
          customProductId: config.customProductId,
        },
        vipDiscountPercent,
        editions: resolvedEditions,
        curatedPhotos: pool.curatedPhotos,
        performers: pool.performers,
        defaultAllStarsSlots,
      },
      { headers: { "Cache-Control": "no-store" } }
    )
  } catch (error) {
    console.error("[Calendar] GET /api/calendar/config error:", error)
    return NextResponse.json(
      { error: "Error loading calendar configuration" },
      { status: 500 }
    )
  }
}
