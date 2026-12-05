import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import {
  EMAIL_PREFERENCE_CATEGORIES,
  getEmailPreferences,
  updateEmailPreferences,
  verifyUnsubscribeToken,
  type EmailPreferenceCategory,
  type EmailPreferenceState,
} from "@/lib/email/preferences"

function toPublicPreferences(state: EmailPreferenceState) {
  return {
    maskedEmail: state.maskedEmail,
    allowVideos: state.allowVideos,
    allowPerformers: state.allowPerformers,
    allowProducts: state.allowProducts,
    allowCasting: state.allowCasting,
    allowMarketing: state.allowMarketing,
    allUnsubscribed: state.allUnsubscribed,
    unsubscribedAllAt: state.unsubscribedAllAt,
    updatedAt: state.updatedAt,
  }
}

const categoryEnum = z.enum(EMAIL_PREFERENCE_CATEGORIES as [EmailPreferenceCategory, ...EmailPreferenceCategory[]])

const updateBodySchema = z.object({
  token: z.string().min(10).max(2048).optional(),
  mode: z.enum(["quick", "all", "resubscribe", "custom"]).optional(),
  category: z.union([categoryEnum, z.literal("all")]).optional(),
  allowVideos: z.boolean().optional(),
  allowPerformers: z.boolean().optional(),
  allowProducts: z.boolean().optional(),
  allowCasting: z.boolean().optional(),
  allowMarketing: z.boolean().optional(),
  unsubscribeAll: z.boolean().optional(),
  resubscribeAll: z.boolean().optional(),
})

/**
 * GET /api/email/unsubscribe?token=...
 * Validates a signed unsubscribe token and returns the recipient's current granular preferences.
 * Never mutates state on GET so link-prefetching email security scanners cannot accidentally unsubscribe users.
 */
export async function GET(request: NextRequest) {
  try {
    await ensureDbSchemaSynced()
    const token = request.nextUrl.searchParams.get("token")
    const verified = verifyUnsubscribeToken(token)

    if (!verified) {
      return NextResponse.json(
        { error: "Invalid or expired email preferences link." },
        { status: 400 }
      )
    }

    const preferences = await getEmailPreferences(verified.email)

    return NextResponse.json({
      valid: true,
      category: verified.category,
      preferences: toPublicPreferences(preferences),
    })
  } catch (error) {
    console.error("[Email Unsubscribe] GET error:", error)
    return NextResponse.json(
      { error: "Unable to load email preferences." },
      { status: 500 }
    )
  }
}

/**
 * POST /api/email/unsubscribe
 * Supports:
 * 1) RFC 8058 One-Click Unsubscribe from Gmail / Apple Mail / Yahoo
 *    (`application/x-www-form-urlencoded` body containing `List-Unsubscribe=One-Click` and `?token=...`)
 * 2) Client-triggered quick unsubscribe / unsubscribe-all / resubscribe-all / granular updates via JSON.
 */
export async function POST(request: NextRequest) {
  try {
    await ensureDbSchemaSynced()
    const queryToken = request.nextUrl.searchParams.get("token")
    const contentType = request.headers.get("content-type") || ""

    // Handle RFC 8058 One-Click form POST or empty POST with ?token=...
    if (!contentType.includes("application/json")) {
      const verified = verifyUnsubscribeToken(queryToken)
      if (!verified) {
        return NextResponse.json(
          { error: "Invalid or expired unsubscribe token." },
          { status: 400 }
        )
      }

      const updated =
        verified.category === "all"
          ? await updateEmailPreferences(verified.email, { unsubscribeAll: true })
          : await updateEmailPreferences(verified.email, {
              disableCategory: verified.category,
            })

      return NextResponse.json({
        success: true,
        mode: "one-click",
        category: verified.category,
        preferences: toPublicPreferences(updated),
      })
    }

    const rawBody = await request.json().catch(() => null)
    const parsed = updateBodySchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid preference update payload." },
        { status: 400 }
      )
    }

    const token = parsed.data.token || queryToken
    const verified = verifyUnsubscribeToken(token)
    if (!verified) {
      return NextResponse.json(
        { error: "Invalid or expired unsubscribe link." },
        { status: 400 }
      )
    }

    const data = parsed.data
    let updated: EmailPreferenceState

    if (data.mode === "all" || data.unsubscribeAll) {
      updated = await updateEmailPreferences(verified.email, { unsubscribeAll: true })
    } else if (data.mode === "resubscribe" || data.resubscribeAll) {
      updated = await updateEmailPreferences(verified.email, { resubscribeAll: true })
    } else if (data.mode === "quick") {
      const targetCategory = data.category ?? verified.category
      updated =
        targetCategory === "all"
          ? await updateEmailPreferences(verified.email, { unsubscribeAll: true })
          : await updateEmailPreferences(verified.email, {
              disableCategory: targetCategory,
            })
    } else {
      updated = await updateEmailPreferences(verified.email, {
        allowVideos: data.allowVideos,
        allowPerformers: data.allowPerformers,
        allowProducts: data.allowProducts,
        allowCasting: data.allowCasting,
        allowMarketing: data.allowMarketing,
      })
    }

    return NextResponse.json({
      success: true,
      category: verified.category,
      preferences: toPublicPreferences(updated),
    })
  } catch (error) {
    console.error("[Email Unsubscribe] POST error:", error)
    return NextResponse.json(
      { error: "Unable to update email preferences." },
      { status: 500 }
    )
  }
}

/**
 * PUT /api/email/unsubscribe
 * Granular preference save from the public preference center UI.
 */
export async function PUT(request: NextRequest) {
  return POST(request)
}
