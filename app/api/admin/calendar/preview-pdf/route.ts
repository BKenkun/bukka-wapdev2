import { NextRequest, NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/admin-api-guard"
import {
  type CalendarLanguage,
  type CalendarOrderSelection,
  type CalendarOrientation,
  type CalendarTheme,
  type CalendarWeekStart,
} from "@/lib/calendar-config"
import {
  buildAllStarsSlots,
  buildPerformerSlots,
  getCalendarCampaignConfig,
  getCalendarPhotoPool,
  getCalendarSiteTheme,
  resolveEditionSlots,
} from "@/lib/calendar-server"
import { generateCalendarPdf } from "@/lib/calendar-pdf"

export const dynamic = "force-dynamic"

export async function POST(request: NextRequest) {
  const guard = await requireAdminApi(request, "products")
  if ("response" in guard) return guard.response

  try {
    const body = await request.json().catch(() => ({}))
    const [config, siteTheme] = await Promise.all([
      getCalendarCampaignConfig(),
      getCalendarSiteTheme(),
    ])
    const pool = await getCalendarPhotoPool(config)

    const orientation: CalendarOrientation =
      body.orientation === "horizontal" ? "horizontal" : "vertical"
    const theme: CalendarTheme = body.theme === "ivory" ? "ivory" : "noir"
    const language: CalendarLanguage = ["es", "en", "fr", "de", "pt", "it"].includes(body.language)
      ? body.language
      : "es"
    const weekStart: CalendarWeekStart = body.weekStart === "sunday" ? "sunday" : "monday"

    const editionId = typeof body.editionId === "string" ? body.editionId : null
    const edition = editionId ? config.editions.find((e) => e.id === editionId) || null : null
    const performerId = typeof body.performerId === "string" ? body.performerId : null

    let slots = edition ? resolveEditionSlots(edition, pool) : []
    let editionTitle = edition?.title || config.campaignTitle

    if (slots.length < 13 && performerId) {
      const perf = pool.performers.find((p) => p.id === performerId)
      if (perf) {
        slots = buildPerformerSlots(perf)
        editionTitle = `Edición ${perf.name} ${config.year}`
      }
    }

    if (slots.length < 13) {
      slots = buildAllStarsSlots(pool)
    }

    const selection: CalendarOrderSelection = {
      kind: "PDF_CALENDAR",
      year: config.year,
      mode: edition?.mode || "curated",
      editionId: edition?.id || null,
      editionTitle,
      orientation,
      theme,
      language,
      weekStart,
      dedication:
        typeof body.dedication === "string" && body.dedication.trim()
          ? body.dedication.trim().slice(0, 80)
          : null,
      slots,
      unitPrice: config.basePrice,
      basePrice: config.basePrice,
      customSupplement: 0,
    }

    const pdfBuffer = await generateCalendarPdf({
      selection,
      isAdminPreview: true,
      orderReference: "PREVIEW",
      siteTheme,
      brandName: siteTheme.brandName,
    })

    const safeBrand = siteTheme.brandName.replace(/[^a-zA-Z0-9]+/g, "") || "Bukkakery"
    const filename = `${safeBrand}-Calendario-${config.year}-${orientation}-${theme}-MUESTRA.pdf`

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
      },
    })
  } catch (error) {
    console.error("[Admin Calendar Preview PDF] error:", error)
    return NextResponse.json(
      { error: "No se pudo generar el PDF de muestra" },
      { status: 500 }
    )
  }
}
