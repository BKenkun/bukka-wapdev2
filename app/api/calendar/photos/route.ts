import { NextRequest, NextResponse } from "next/server"
import { isCampaignCurrentlyActive } from "@/lib/calendar-config"
import { getCalendarCampaignConfig, getCalendarPhotoPool } from "@/lib/calendar-server"

export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const performerId = searchParams.get("performerId")?.trim() || null
    const q = (searchParams.get("q") || "").trim().toLowerCase()
    const offset = Math.max(0, Number.parseInt(searchParams.get("offset") || "0", 10) || 0)
    const limit = Math.min(60, Math.max(1, Number.parseInt(searchParams.get("limit") || "24", 10) || 24))

    const config = await getCalendarCampaignConfig()
    if (!isCampaignCurrentlyActive(config)) {
      return NextResponse.json({ photos: [], total: 0, hasMore: false })
    }

    const pool = await getCalendarPhotoPool(config)

    if (performerId) {
      const perf = pool.performers.find((p) => p.id === performerId)
      if (!perf) {
        return NextResponse.json({ photos: [], total: 0, hasMore: false })
      }
      const items = perf.photos.slice(offset, offset + limit)
      return NextResponse.json(
        {
          photos: items,
          total: perf.photos.length,
          hasMore: offset + items.length < perf.photos.length,
        },
        {
          headers: {
            "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
          },
        }
      )
    }

    const filtered = q
      ? pool.curatedPhotos.filter(
          (p) =>
            p.performerName.toLowerCase().includes(q) ||
            (p.caption || "").toLowerCase().includes(q)
        )
      : pool.curatedPhotos

    const items = filtered.slice(offset, offset + limit)
    return NextResponse.json(
      {
        photos: items,
        total: filtered.length,
        hasMore: offset + items.length < filtered.length,
      },
      {
        headers: {
          "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
        },
      }
    )
  } catch (err) {
    console.error("[Calendar Photos API] error:", err)
    return NextResponse.json({ error: "Error cargando fotografías" }, { status: 500 })
  }
}
