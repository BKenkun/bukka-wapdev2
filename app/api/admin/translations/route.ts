import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import { DEFAULT_LOCALE, normalizeLocale, SUPPORTED_LOCALES, type AppLocale } from "@/lib/i18n/config"
import {
  getAllowedFieldsForEntity,
  TRANSLATABLE_ENTITY_TYPES,
  type TranslatableEntityType,
} from "@/lib/i18n/content-types"
import {
  getAiTranslationProviderStatus,
  TranslationProviderError,
  TranslationProviderUnavailableError,
} from "@/lib/i18n/ai-provider"
import {
  computeSourceHash,
  loadAuthoritativeEntityFields,
  resolveAndTranslateEntity,
  sanitizeTranslatedValue,
} from "@/lib/i18n/content-translation"

const overrideSchema = z.object({
  action: z.literal("override"),
  entityType: z.enum(TRANSLATABLE_ENTITY_TYPES),
  entityId: z.string().trim().min(1).max(128),
  field: z.string().trim().min(1).max(64),
  targetLocale: z.string().trim().min(2).max(10),
  translatedText: z.string().trim().min(1).max(50000),
})

const pretranslateSchema = z.object({
  action: z.literal("pretranslate"),
  entityType: z.enum(TRANSLATABLE_ENTITY_TYPES),
  entityIds: z.array(z.string().trim().min(1).max(128)).min(1).max(10),
  targetLocales: z.array(z.string().trim().min(2).max(10)).min(1).max(7),
  fields: z.array(z.string().trim().min(1).max(64)).max(10).optional(),
  forceRefresh: z.boolean().optional(),
})

const postBodySchema = z.discriminatedUnion("action", [
  overrideSchema,
  pretranslateSchema,
])

const deleteBodySchema = z.object({
  id: z.string().trim().min(1).max(128).optional(),
  entityType: z.enum(TRANSLATABLE_ENTITY_TYPES).optional(),
  entityId: z.string().trim().min(1).max(128).optional(),
  targetLocale: z.string().trim().min(2).max(10).optional(),
  includeManual: z.boolean().optional(),
})

async function requireAdmin() {
  const session = await auth()
  const isAdmin = Boolean((session?.user as { isAdmin?: boolean } | undefined)?.isAdmin)
  if (!session?.user || !isAdmin) {
    return null
  }
  return session
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireAdmin()
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    await ensureDbSchemaSynced()

    const { searchParams } = new URL(request.url)

    // Optional catalog lookup for the Admin Batch Pre-translate picker
    const catalogEntityType = searchParams.get("catalogEntityType")
    if (catalogEntityType) {
      const catalogQuery = searchParams.get("catalogSearch")?.trim() || ""
      const take = 25
      let items: Array<{ id: string; label: string; secondary: string }> = []

      switch (catalogEntityType) {
        case "VIDEO": {
          const rows = await prisma.video.findMany({
            where: catalogQuery
              ? {
                  OR: [
                    { title: { contains: catalogQuery, mode: "insensitive" } },
                    { slug: { contains: catalogQuery, mode: "insensitive" } },
                  ],
                }
              : undefined,
            orderBy: { releaseDate: "desc" },
            take,
            select: { id: true, title: true, slug: true, status: true },
          })
          items = rows.map((r) => ({ id: r.id, label: r.title, secondary: `${r.status} · /${r.slug}` }))
          break
        }
        case "PERFORMER": {
          const rows = await prisma.performer.findMany({
            where: catalogQuery
              ? {
                  OR: [
                    { name: { contains: catalogQuery, mode: "insensitive" } },
                    { slug: { contains: catalogQuery, mode: "insensitive" } },
                  ],
                }
              : undefined,
            orderBy: { updatedAt: "desc" },
            take,
            select: { id: true, name: true, slug: true, bio: true },
          })
          items = rows.map((r) => ({
            id: r.id,
            label: r.name,
            secondary: r.bio ? `Bio (${r.bio.length} chars) · /${r.slug}` : `Sin bio · /${r.slug}`,
          }))
          break
        }
        case "BLOG_POST": {
          const rows = await prisma.blogPost.findMany({
            where: catalogQuery
              ? {
                  OR: [
                    { title: { contains: catalogQuery, mode: "insensitive" } },
                    { slug: { contains: catalogQuery, mode: "insensitive" } },
                  ],
                }
              : undefined,
            orderBy: { updatedAt: "desc" },
            take,
            select: { id: true, title: true, slug: true, status: true },
          })
          items = rows.map((r) => ({ id: r.id, label: r.title, secondary: `${r.status} · /${r.slug}` }))
          break
        }
        case "PRODUCT": {
          const rows = await prisma.product.findMany({
            where: catalogQuery
              ? {
                  OR: [
                    { name: { contains: catalogQuery, mode: "insensitive" } },
                    { slug: { contains: catalogQuery, mode: "insensitive" } },
                  ],
                }
              : undefined,
            orderBy: { updatedAt: "desc" },
            take,
            select: { id: true, name: true, slug: true, status: true },
          })
          items = rows.map((r) => ({ id: r.id, label: r.name, secondary: `${r.status} · /${r.slug}` }))
          break
        }
        case "PAGE": {
          const rows = await prisma.page.findMany({
            where: catalogQuery
              ? {
                  OR: [
                    { title: { contains: catalogQuery, mode: "insensitive" } },
                    { slug: { contains: catalogQuery, mode: "insensitive" } },
                  ],
                }
              : undefined,
            orderBy: { updatedAt: "desc" },
            take,
            select: { id: true, title: true, slug: true, status: true },
          })
          items = rows.map((r) => ({ id: r.id, label: r.title, secondary: `${r.status} · /${r.slug}` }))
          break
        }
        default:
          return NextResponse.json({ error: "Unsupported catalogEntityType" }, { status: 400 })
      }

      return NextResponse.json({
        entityType: catalogEntityType,
        allowedFields: getAllowedFieldsForEntity(catalogEntityType as TranslatableEntityType),
        items,
      })
    }

    const entityTypeParam = searchParams.get("entityType")
    const entityIdParam = searchParams.get("entityId")?.trim() || undefined
    const targetLocaleParam = searchParams.get("targetLocale")
    const searchParam = searchParams.get("search")?.trim() || undefined
    const manualOnlyParam = searchParams.get("manualOnly") === "true"
    const limitParam = Math.min(100, Math.max(1, Number(searchParams.get("limit") || 50)))

    const where: Record<string, unknown> = {}
    if (
      entityTypeParam &&
      (TRANSLATABLE_ENTITY_TYPES as readonly string[]).includes(entityTypeParam)
    ) {
      where.entityType = entityTypeParam
    }
    if (entityIdParam) {
      where.entityId = entityIdParam
    }
    if (targetLocaleParam) {
      const normalized = normalizeLocale(targetLocaleParam)
      if (normalized) where.targetLocale = normalized
    }
    if (manualOnlyParam) {
      where.isManualOverride = true
    }
    if (searchParam) {
      where.OR = [
        { entityId: { contains: searchParam, mode: "insensitive" } },
        { translatedText: { contains: searchParam, mode: "insensitive" } },
        { field: { contains: searchParam, mode: "insensitive" } },
      ]
    }

    const [totalAllCount, filteredCount, manualCount, byLocale, byEntity, recent] = await Promise.all([
      prisma.contentTranslation.count(),
      prisma.contentTranslation.count({ where }),
      prisma.contentTranslation.count({ where: { isManualOverride: true } }),
      prisma.contentTranslation.groupBy({
        by: ["targetLocale"],
        _count: { _all: true },
      }),
      prisma.contentTranslation.groupBy({
        by: ["entityType"],
        _count: { _all: true },
      }),
      prisma.contentTranslation.findMany({
        where,
        orderBy: { updatedAt: "desc" },
        take: limitParam,
      }),
    ])

    const providerStatus = getAiTranslationProviderStatus()

    return NextResponse.json({
      provider: providerStatus,
      supportedLocales: SUPPORTED_LOCALES,
      stats: {
        totalCount: totalAllCount,
        filteredCount,
        manualCount,
        byLocale: Object.fromEntries(byLocale.map((r) => [r.targetLocale, r._count._all])),
        byEntity: Object.fromEntries(byEntity.map((r) => [r.entityType, r._count._all])),
      },
      translations: recent,
    })
  } catch (error) {
    console.error("[api/admin/translations] GET error:", error)
    return NextResponse.json(
      { error: "Failed to load translation cache" },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireAdmin()
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    await ensureDbSchemaSynced()

    const body = await request.json().catch(() => null)
    const parsed = postBodySchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request body", details: parsed.error.flatten() },
        { status: 400 }
      )
    }

    if (parsed.data.action === "override") {
      const { entityType, entityId, field, translatedText } = parsed.data
      const targetLocale = normalizeLocale(parsed.data.targetLocale)
      if (!targetLocale) {
        return NextResponse.json({ error: "Unsupported target locale" }, { status: 400 })
      }

      const allowed = new Set(getAllowedFieldsForEntity(entityType))
      if (!allowed.has(field)) {
        return NextResponse.json(
          { error: `Field "${field}" is not translatable for ${entityType}` },
          { status: 400 }
        )
      }

      const authoritative = await loadAuthoritativeEntityFields(entityType, entityId, {
        isAdmin: true,
        canAccessForum: true,
      })
      if (!authoritative || !authoritative[field]) {
        return NextResponse.json({ error: "Source entity or field not found" }, { status: 404 })
      }

      const sanitized = sanitizeTranslatedValue(entityType, field, translatedText)
      const sourceHash = computeSourceHash(authoritative[field])

      const saved = await prisma.contentTranslation.upsert({
        where: {
          entityType_entityId_field_targetLocale: {
            entityType,
            entityId,
            field,
            targetLocale,
          },
        },
        create: {
          entityType,
          entityId,
          field,
          sourceLocale: DEFAULT_LOCALE,
          targetLocale,
          sourceHash,
          translatedText: sanitized,
          provider: "manual",
          model: null,
          isManualOverride: true,
        },
        update: {
          sourceHash,
          translatedText: sanitized,
          provider: "manual",
          model: null,
          isManualOverride: true,
        },
      })

      return NextResponse.json({ translation: saved })
    }

    // Batch pre-translation action
    const { entityType, entityIds, fields, forceRefresh } = parsed.data
    const normalizedLocales = Array.from(
      new Set(
        parsed.data.targetLocales
          .map((loc) => normalizeLocale(loc))
          .filter((loc): loc is AppLocale => loc !== null)
      )
    )

    if (normalizedLocales.length === 0) {
      return NextResponse.json({ error: "No valid target locales provided" }, { status: 400 })
    }

    const results: Array<{
      entityId: string
      targetLocale: AppLocale
      status: "ok" | "not_found" | "error"
      fromCache?: boolean
      error?: string
    }> = []

    for (const entityId of entityIds) {
      for (const targetLocale of normalizedLocales) {
        try {
          const translated = await resolveAndTranslateEntity({
            entityType: entityType as TranslatableEntityType,
            entityId,
            targetLocale,
            requestedFields: fields,
            forceRefresh: Boolean(forceRefresh),
            viewer: { isAdmin: true, canAccessForum: true },
          })

          if (!translated) {
            results.push({ entityId, targetLocale, status: "not_found" })
          } else {
            results.push({
              entityId,
              targetLocale,
              status: "ok",
              fromCache: translated.fromCache,
            })
          }
        } catch (err) {
          if (err instanceof TranslationProviderUnavailableError) {
            return NextResponse.json(
              { error: err.message, code: err.code },
              { status: 503 }
            )
          }
          results.push({
            entityId,
            targetLocale,
            status: "error",
            error:
              err instanceof TranslationProviderError
                ? err.message
                : "Translation failed",
          })
        }
      }
    }

    return NextResponse.json({ results })
  } catch (error) {
    console.error("[api/admin/translations] POST error:", error)
    return NextResponse.json(
      { error: "Failed to process translation operation" },
      { status: 500 }
    )
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const session = await requireAdmin()
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    await ensureDbSchemaSynced()

    const body = await request.json().catch(() => null)
    const parsed = deleteBodySchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid delete payload" }, { status: 400 })
    }

    const { id, entityType, entityId, targetLocale, includeManual } = parsed.data
    if (!id && !entityType && !entityId && !targetLocale) {
      return NextResponse.json(
        { error: "Provide at least one filter (id, entityType, entityId, or targetLocale)" },
        { status: 400 }
      )
    }

    const where: Record<string, unknown> = {}
    if (id) where.id = id
    if (entityType) where.entityType = entityType
    if (entityId) where.entityId = entityId
    if (targetLocale) {
      const normalized = normalizeLocale(targetLocale)
      if (!normalized) {
        return NextResponse.json({ error: "Unsupported target locale" }, { status: 400 })
      }
      where.targetLocale = normalized
    }
    if (!includeManual && !id) {
      where.isManualOverride = false
    }

    const deleted = await prisma.contentTranslation.deleteMany({ where })
    return NextResponse.json({ deletedCount: deleted.count })
  } catch (error) {
    console.error("[api/admin/translations] DELETE error:", error)
    return NextResponse.json(
      { error: "Failed to clear cached translations" },
      { status: 500 }
    )
  }
}
