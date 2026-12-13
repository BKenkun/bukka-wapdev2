import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { auth } from "@/auth"
import { canUserAccessForum, getUserPlan } from "@/lib/subscription-guard"
import { normalizeLocale, SUPPORTED_LOCALES } from "@/lib/i18n/config"
import { getRequestLocale } from "@/lib/i18n/server"
import {
  getAllowedFieldsForEntity,
  isTranslatableEntityType,
  TRANSLATABLE_ENTITY_TYPES,
  type TranslatableEntityType,
} from "@/lib/i18n/content-types"
import {
  getAiTranslationProviderStatus,
  TranslationProviderError,
  TranslationProviderUnavailableError,
} from "@/lib/i18n/ai-provider"
import { resolveAndTranslateEntity } from "@/lib/i18n/content-translation"

const translateRequestSchema = z.object({
  entityType: z.enum(TRANSLATABLE_ENTITY_TYPES),
  entityId: z.string().trim().min(1).max(128),
  targetLocale: z.string().trim().min(2).max(10).optional(),
  fields: z.array(z.string().trim().min(1).max(64)).max(10).optional(),
})

// Lightweight per-IP sliding window rate limiter to prevent abuse of AI translation calls
const RATE_LIMIT_WINDOW_MS = 60_000
const RATE_LIMIT_MAX_REQUESTS = 40

const globalForRateLimit = globalThis as unknown as {
  __translateRateLimitMap?: Map<string, number[]>
}

function getRateLimitMap(): Map<string, number[]> {
  if (!globalForRateLimit.__translateRateLimitMap) {
    globalForRateLimit.__translateRateLimitMap = new Map()
  }
  return globalForRateLimit.__translateRateLimitMap
}

function getClientKey(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for")
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim()
    if (first) return first
  }
  return request.headers.get("x-real-ip")?.trim() || "unknown"
}

function isRateLimited(clientKey: string): boolean {
  const map = getRateLimitMap()
  const now = Date.now()
  const cutoff = now - RATE_LIMIT_WINDOW_MS
  const timestamps = (map.get(clientKey) ?? []).filter((ts) => ts > cutoff)

  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    map.set(clientKey, timestamps)
    return true
  }

  timestamps.push(now)
  map.set(clientKey, timestamps)

  // Periodically prune stale entries so memory stays bounded
  if (map.size > 2000) {
    for (const [key, list] of map.entries()) {
      if (list.length === 0 || list[list.length - 1] <= cutoff) {
        map.delete(key)
      }
    }
  }

  return false
}

function isForumEntity(entityType: TranslatableEntityType): boolean {
  return (
    entityType === "FORUM_POST" ||
    entityType === "FORUM_REPLY" ||
    entityType === "FORUM_CATEGORY"
  )
}

export async function GET() {
  const status = getAiTranslationProviderStatus()
  return NextResponse.json({
    configured: status.configured,
    supportedLocales: SUPPORTED_LOCALES,
  })
}

export async function POST(request: NextRequest) {
  try {
    const clientKey = getClientKey(request)
    if (isRateLimited(clientKey)) {
      return NextResponse.json(
        { error: "Too many translation requests. Please try again in a moment." },
        { status: 429 }
      )
    }

    const body = await request.json().catch(() => null)
    const parsed = translateRequestSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid translation request payload" },
        { status: 400 }
      )
    }

    const { entityType, entityId, fields } = parsed.data
    if (!isTranslatableEntityType(entityType)) {
      return NextResponse.json({ error: "Unsupported entity type" }, { status: 400 })
    }

    const targetLocale = parsed.data.targetLocale
      ? normalizeLocale(parsed.data.targetLocale)
      : await getRequestLocale()

    if (!targetLocale) {
      return NextResponse.json({ error: "Unsupported target locale" }, { status: 400 })
    }

    if (fields && fields.length > 0) {
      const allowed = new Set(getAllowedFieldsForEntity(entityType))
      const invalidField = fields.find((f) => !allowed.has(f))
      if (invalidField) {
        return NextResponse.json(
          { error: `Field "${invalidField}" is not translatable for ${entityType}` },
          { status: 400 }
        )
      }
    }

    const session = await auth()
    const isAdmin = Boolean((session?.user as { isAdmin?: boolean } | undefined)?.isAdmin)
    let canAccessForum = isAdmin

    if (isForumEntity(entityType) && !isAdmin) {
      const userPlan = session?.user?.id ? await getUserPlan(session.user.id) : null
      canAccessForum = canUserAccessForum(userPlan)
      if (!canAccessForum) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 })
      }
    }

    const result = await resolveAndTranslateEntity({
      entityType,
      entityId,
      targetLocale,
      requestedFields: fields,
      viewer: { isAdmin, canAccessForum },
    })

    if (!result) {
      return NextResponse.json({ error: "Content not found" }, { status: 404 })
    }

    return NextResponse.json({
      entityType: result.entityType,
      entityId: result.entityId,
      targetLocale: result.targetLocale,
      fields: result.fields,
      fromCache: result.fromCache,
      provider: result.provider,
    })
  } catch (error) {
    if (error instanceof TranslationProviderUnavailableError) {
      return NextResponse.json(
        {
          error: "AI translation is not configured yet on this server.",
          code: error.code,
        },
        { status: 503 }
      )
    }
    if (error instanceof TranslationProviderError) {
      console.error("[api/translate] Provider error:", error.message)
      return NextResponse.json(
        {
          error: "Translation service temporarily unavailable. Please try again.",
          code: error.code,
        },
        { status: error.statusCode }
      )
    }

    console.error("[api/translate] Unexpected error:", error)
    return NextResponse.json(
      { error: "Failed to translate content" },
      { status: 500 }
    )
  }
}
