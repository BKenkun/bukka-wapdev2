import { NextRequest, NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/admin-api-guard"
import { prisma } from "@/lib/prisma"
import {
  isCampaignCurrentlyActive,
  sanitizeCalendarCampaignConfig,
  type CalendarOfficialEdition,
} from "@/lib/calendar-config"
import {
  buildAllStarsSlots,
  buildPerformerSlots,
  getCalendarCampaignConfig,
  getCalendarPhotoPool,
  saveCalendarCampaignConfig,
} from "@/lib/calendar-server"

export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  const guard = await requireAdminApi(request, "products")
  if ("response" in guard) return guard.response

  try {
    const config = await getCalendarCampaignConfig()
    const pool = await getCalendarPhotoPool(config, { includeExcluded: true })

    // Gather basic digital calendar sales stats
    const digitalProductIds = [
      config.customProductId,
      ...config.editions.map((e) => e.productId),
    ].filter((id): id is string => Boolean(id))

    let paidCalendarsCount = 0
    let paidRevenue = 0

    if (digitalProductIds.length > 0) {
      const paidItems = await prisma.orderItem.findMany({
        where: {
          productId: { in: digitalProductIds },
          order: { paymentStatus: "PAID" },
        },
        select: { quantity: true, price: true },
      })
      paidCalendarsCount = paidItems.reduce((sum, i) => sum + i.quantity, 0)
      paidRevenue = paidItems.reduce((sum, i) => sum + Number(i.price) * i.quantity, 0)
    }

    return NextResponse.json({
      config,
      isCurrentlyActive: isCampaignCurrentlyActive(config),
      stats: {
        paidCalendarsCount,
        paidRevenue: Math.round(paidRevenue * 100) / 100,
        availablePerformers: pool.performers.length,
        availablePhotos: pool.allPhotos.length,
      },
      pool: {
        curatedPhotos: pool.curatedPhotos,
        performers: pool.performers,
      },
    })
  } catch (error) {
    console.error("[Admin Calendar] GET error:", error)
    return NextResponse.json(
      { error: "Error cargando la campaña de calendarios" },
      { status: 500 }
    )
  }
}

export async function PUT(request: NextRequest) {
  const guard = await requireAdminApi(request, "products")
  if ("response" in guard) return guard.response

  try {
    const body = await request.json()
    const sanitized = sanitizeCalendarCampaignConfig(body)
    const saved = await saveCalendarCampaignConfig(sanitized, { syncProducts: true })

    return NextResponse.json({
      ok: true,
      config: saved,
      isCurrentlyActive: isCampaignCurrentlyActive(saved),
    })
  } catch (error) {
    console.error("[Admin Calendar] PUT error:", error)
    return NextResponse.json(
      { error: "Error guardando la configuración de campaña" },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  const guard = await requireAdminApi(request, "products")
  if ("response" in guard) return guard.response

  try {
    const body = await request.json()
    const action = typeof body?.action === "string" ? body.action : ""
    const config = await getCalendarCampaignConfig()
    const pool = await getCalendarPhotoPool(config)

    if (action === "auto_all_stars") {
      const slots = buildAllStarsSlots(pool)
      if (slots.length < 13) {
        return NextResponse.json(
          { error: "Se necesitan fotos publicadas de actrices para generar la edición All-Stars" },
          { status: 400 }
        )
      }
      const newEdition: CalendarOfficialEdition = {
        id: `all-stars-${config.year}-${Date.now().toString(36)}`,
        slug: `all-stars-${Date.now().toString(36)}`,
        title: `Edición All-Stars ${config.year}`,
        subtitle: `12 meses con las protagonistas más destacadas del año ${config.year}.`,
        mode: "curated",
        performerId: null,
        performerName: null,
        coverPhotoId: slots[0]?.photoId || null,
        coverImageUrl: slots[0]?.imageUrl || null,
        slots,
        productId: null,
        enabled: true,
        priceOverride: null,
      }

      const saved = await saveCalendarCampaignConfig(
        { ...config, editions: [...config.editions, newEdition] },
        { syncProducts: true }
      )
      return NextResponse.json({ ok: true, config: saved, edition: newEdition })
    }

    if (action === "create_performer_edition") {
      const performerId = typeof body?.performerId === "string" ? body.performerId.trim() : ""
      const perf = pool.performers.find((p) => p.id === performerId)
      if (!perf || perf.photos.length === 0) {
        return NextResponse.json(
          { error: "Actriz no encontrada o sin fotografías disponibles" },
          { status: 400 }
        )
      }
      const slots = buildPerformerSlots(perf)
      const newEdition: CalendarOfficialEdition = {
        id: `perf-${perf.slug}-${config.year}-${Date.now().toString(36)}`,
        slug: `${perf.slug}-${Date.now().toString(36)}`,
        title: `Edición ${perf.name} ${config.year}`,
        subtitle: `Colección monográfica de 12 meses dedicada en exclusiva a ${perf.name}.`,
        mode: "performer",
        performerId: perf.id,
        performerName: perf.name,
        coverPhotoId: slots[0]?.photoId || null,
        coverImageUrl: slots[0]?.imageUrl || null,
        slots,
        productId: null,
        enabled: true,
        priceOverride: null,
      }

      const saved = await saveCalendarCampaignConfig(
        { ...config, editions: [...config.editions, newEdition] },
        { syncProducts: true }
      )
      return NextResponse.json({ ok: true, config: saved, edition: newEdition })
    }

    return NextResponse.json({ error: "Acción no reconocida" }, { status: 400 })
  } catch (error) {
    console.error("[Admin Calendar] POST error:", error)
    return NextResponse.json(
      { error: "Error ejecutando la acción en campaña" },
      { status: 500 }
    )
  }
}
