import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import {
  computeCalendarUnitPrice,
  isCampaignCurrentlyActive,
  type CalendarMode,
} from "@/lib/calendar-config"
import {
  buildAllStarsSlots,
  getCalendarCampaignConfig,
  getCalendarPhotoPool,
  getCalendarSiteTheme,
  resolveEditionSlots,
} from "@/lib/calendar-server"
import {
  CalendarStudioClient,
  type StudioCampaignPayload,
} from "@/components/calendar/calendar-studio-client"

export const dynamic = "force-dynamic"

interface CalendarPageSearchParams {
  mode?: string
  edition?: string
  performer?: string
}

export default async function CalendarStudioPage({
  searchParams,
}: {
  searchParams: Promise<CalendarPageSearchParams>
}) {
  const [params, config, session, siteTheme] = await Promise.all([
    searchParams,
    getCalendarCampaignConfig(),
    auth(),
    getCalendarSiteTheme(),
  ])

  let vipDiscountPercent = 0
  if (session?.user?.id) {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { SubscriptionPlan: { select: { shopDiscount: true } } },
    })
    vipDiscountPercent = user?.SubscriptionPlan?.shopDiscount || 0
  }

  const active = isCampaignCurrentlyActive(config)
  const customPricing = computeCalendarUnitPrice(config, "custom", null)

  let payload: StudioCampaignPayload

  if (!active) {
    payload = {
      active: false,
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
      editions: [],
      curatedPhotos: [],
      performers: [],
      defaultAllStarsSlots: [],
    }
  } else {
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

    // Keep initial RSC payload lean (max 13 photos per performer for instant edition preview;
    // full galleries load on demand in the photo picker via /api/calendar/photos)
    const leanPerformers = pool.performers.map((perf) => ({
      ...perf,
      photos: perf.photos.slice(0, 13),
    }))

    payload = {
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
      performers: leanPerformers,
      defaultAllStarsSlots,
    }
  }

  const initialMode: CalendarMode | undefined =
    params.mode === "curated" || params.mode === "performer" || params.mode === "custom"
      ? params.mode
      : undefined

  return (
    <CalendarStudioClient
      initialData={payload}
      initialMode={initialMode}
      initialEditionId={params.edition || null}
      initialPerformerId={params.performer || null}
      siteTheme={siteTheme}
    />
  )
}
