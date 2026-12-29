import { NextRequest, NextResponse } from "next/server"
import { releaseDueProducts } from "@/lib/product-release"

/**
 * Cron endpoint for scheduled product releases.
 * Activates any scheduled product whose releaseDate <= now and dispatches
 * notification emails to Notify Me subscribers + newsletter broadcast.
 */
export async function POST(request: NextRequest) {
  const expectedSecret = process.env.CRON_SECRET
  const secret = request.headers.get("x-cron-secret")
  if (!expectedSecret || !secret || secret !== expectedSecret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const summary = await releaseDueProducts({
    force: true,
    awaitNotifications: true,
  })

  return NextResponse.json({
    ok: true,
    ...summary,
    now: new Date().toISOString(),
  })
}
