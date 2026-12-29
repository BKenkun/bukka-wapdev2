import { NextResponse } from "next/server"
import { releaseDueProducts } from "@/lib/product-release"

/**
 * Triggered when a client product countdown hits zero so due scheduled products activate
 * and dispatch subscriber notifications immediately without waiting for cron.
 */
export async function POST() {
  try {
    const summary = await releaseDueProducts({
      force: true,
      awaitNotifications: false,
    })
    return NextResponse.json({ ok: true, ...summary })
  } catch (error) {
    console.error("Error triggering product release:", error)
    return NextResponse.json({ ok: false }, { status: 500 })
  }
}
