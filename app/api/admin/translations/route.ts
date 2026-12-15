import { NextRequest, NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import { getFooterSettings } from "@/lib/get-footer-settings"
import { DEFAULT_LOCALE, normalizeLocale, SUPPORTED_LOCALES, type AppLocale } from "@/lib/i18n/config"
import {
  getAllowedFieldsForEntity,
  getFieldSpec,
  isNavigationEntityType,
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

const bulkOverrideSchema = z.object({
  action: z.literal("bulkOverride"),
  targetLocale: z.string().trim().min(2).max(10),
  entries: z
    .array(
      z.object({
        entityType: z.enum(TRANSLATABLE_ENTITY_TYPES),
        entityId: z.string().trim().min(1).max(128),
        field: z.string().trim().min(1).max(64),
        translatedText: z.string().max(50000),
      })
    )
    .min(1)
    .max(250),
})

const autoTranslateNavigationSchema = z.object({
  action: z.literal("autoTranslateNavigation"),
  targetLocale: z.string().trim().min(2).max(10),
  forceRefresh: z.boolean().optional(),
})

const pretranslateSchema = z.object({
  action: z.literal("pretranslate"),
  entityType: z.enum(TRANSLATABLE_ENTITY_TYPES),
  entityIds: z.array(z.string().trim().min(1).max(128)).min(1).max(10),
  targetLocales: z.array(z.string().trim().min(2).max(10)).min(1).max(8),
  fields: z.array(z.string().trim().min(1).max(64)).max(10).optional(),
  forceRefresh: z.boolean().optional(),
})

const postBodySchema = z.discriminatedUnion("action", [
  overrideSchema,
  bulkOverrideSchema,
  autoTranslateNavigationSchema,
  pretranslateSchema,
])

const deleteBodySchema = z.object({
  id: z.string().trim().min(1).max(128).optional(),
  entityType: z.enum(TRANSLATABLE_ENTITY_TYPES).optional(),
  entityId: z.string().trim().min(1).max(128).optional(),
  targetLocale: z.string().trim().min(2).max(10).optional(),
  includeManual: z.boolean().optional(),
})

interface NavigationFieldEntry {
  key: string
  entityType: TranslatableEntityType
  entityId: string
  field: string
  label: string
  hint?: string
  sourceText: string
  translatedText: string
  format: "plain" | "html"
  isManualOverride: boolean
  provider: string | null
  isStale: boolean
  updatedAt: string | null
}

interface NavigationGroup {
  id: string
  title: string
  description: string
  category: "topbar" | "header" | "footer"
  entries: NavigationFieldEntry[]
}

const MENU_GROUP_META: Record<
  string,
  { title: string; description: string; category: "topbar" | "header" | "footer"; order: number }
> = {
  topbar: {
    title: "Barra superior (Top Bar)",
    description: "Enlaces y textos visibles en la franja superior de la web.",
    category: "topbar",
    order: 1,
  },
  "header-main": {
    title: "Header principal y Megamenús",
    description: "Botones principales de navegación, títulos de megamenús y subenlaces.",
    category: "header",
    order: 2,
  },
  "header-guest": {
    title: "Menú de invitado (Header)",
    description: "Opciones desplegables del icono de usuario para visitantes sin sesión.",
    category: "header",
    order: 3,
  },
  "header-user": {
    title: "Menú de usuario (Header)",
    description: "Opciones configuradas en el menú de usuario registrado.",
    category: "header",
    order: 4,
  },
  "footer-col-1": {
    title: "Footer — Columna 1",
    description: "Título de columna y enlaces configurados en la primera columna del pie de página.",
    category: "footer",
    order: 5,
  },
  "footer-col-2": {
    title: "Footer — Columna 2",
    description: "Título de columna y enlaces configurados en la segunda columna del pie de página.",
    category: "footer",
    order: 6,
  },
  "footer-col-3": {
    title: "Footer — Columna 3",
    description: "Título de columna y enlaces configurados en la tercera columna del pie de página.",
    category: "footer",
    order: 7,
  },
  "footer-col-4": {
    title: "Footer — Columna 4",
    description: "Título de columna y enlaces configurados en la cuarta columna del pie de página.",
    category: "footer",
    order: 8,
  },
}

const FOOTER_SETTING_FIELDS: Array<{
  field: string
  label: string
  hint?: string
  extract: (s: Awaited<ReturnType<typeof getFooterSettings>>) => string
}> = [
  {
    field: "followUsTitle",
    label: "Título 'Síguenos'",
    extract: (s) => s.followUs.title,
  },
  {
    field: "newsletterTitle",
    label: "Título Newsletter",
    extract: (s) => s.newsletter.title,
  },
  {
    field: "newsletterPlaceholder",
    label: "Placeholder email Newsletter",
    extract: (s) => s.newsletter.placeholder,
  },
  {
    field: "newsletterButtonText",
    label: "Botón Newsletter",
    extract: (s) => s.newsletter.buttonText,
  },
  {
    field: "newsletterPrivacyText",
    label: "Texto de privacidad Newsletter",
    extract: (s) => s.newsletter.privacyText,
  },
  {
    field: "newsletterPrivacyLinkText",
    label: "Enlace de política de privacidad",
    extract: (s) => s.newsletter.privacyLinkText,
  },
  {
    field: "copyrightText",
    label: "Texto de Copyright",
    hint: "Mantén {year} para insertar el año automáticamente",
    extract: (s) => s.copyright.text,
  },
  {
    field: "disclaimerText",
    label: "Aviso legal / Disclaimer (admite HTML básico y enlaces)",
    extract: (s) => s.disclaimer.text,
  },
]

async function buildNavigationTranslationGroups(targetLocale: AppLocale): Promise<NavigationGroup[]> {
  const [menus, footerSettings, cachedRows] = await Promise.all([
    prisma.menu.findMany({
      include: {
        items: {
          orderBy: { order: "asc" },
          include: {
            megamenuConfig: true,
          },
        },
      },
    }),
    getFooterSettings(),
    prisma.contentTranslation.findMany({
      where: {
        targetLocale,
        entityType: {
          in: ["MENU", "MENU_ITEM", "MEGAMENU", "MEGAMENU_LINK", "FOOTER_SETTINGS"],
        },
      },
      select: {
        entityType: true,
        entityId: true,
        field: true,
        sourceHash: true,
        translatedText: true,
        provider: true,
        isManualOverride: true,
        updatedAt: true,
      },
    }),
  ])

  const cacheMap = new Map(
    cachedRows.map((r) => [`${r.entityType}:${r.entityId}:${r.field}`, r])
  )

  const makeEntry = (params: {
    entityType: TranslatableEntityType
    entityId: string
    field: string
    label: string
    hint?: string
    sourceText: string
  }): NavigationFieldEntry => {
    const key = `${params.entityType}:${params.entityId}:${params.field}`
    const cached = cacheMap.get(key)
    const expectedHash = computeSourceHash(params.sourceText)
    const isStale = Boolean(
      cached && !cached.isManualOverride && cached.sourceHash !== expectedHash
    )
    const spec = getFieldSpec(params.entityType, params.field)

    return {
      key,
      entityType: params.entityType,
      entityId: params.entityId,
      field: params.field,
      label: params.label,
      hint: params.hint,
      sourceText: params.sourceText,
      translatedText: cached ? cached.translatedText : "",
      format: spec?.format ?? "plain",
      isManualOverride: Boolean(cached?.isManualOverride),
      provider: cached?.provider ?? null,
      isStale,
      updatedAt: cached?.updatedAt.toISOString() ?? null,
    }
  }

  const sortedMenus = [...menus]
    .filter((m) => m.slug !== "footer-social")
    .sort((a, b) => {
      const aOrder = MENU_GROUP_META[a.slug]?.order ?? 99
      const bOrder = MENU_GROUP_META[b.slug]?.order ?? 99
      if (aOrder !== bOrder) return aOrder - bOrder
      return a.name.localeCompare(b.name)
    })

  const groups: NavigationGroup[] = []

  for (const menu of sortedMenus) {
    const meta = MENU_GROUP_META[menu.slug] ?? {
      title: menu.name,
      description: menu.description || `Menú personalizado (${menu.slug})`,
      category: menu.slug.startsWith("footer") ? "footer" : "header",
    }

    const entries: NavigationFieldEntry[] = []

    if (menu.title && menu.title.trim()) {
      entries.push(
        makeEntry({
          entityType: "MENU",
          entityId: menu.id,
          field: "title",
          label: "Título de la sección",
          sourceText: menu.title,
        })
      )
    }

    for (const item of menu.items) {
      if (item.label && item.label.trim()) {
        entries.push(
          makeEntry({
            entityType: "MENU_ITEM",
            entityId: item.id,
            field: "label",
            label: item.isVisible ? `Enlace: ${item.label}` : `Enlace (oculto): ${item.label}`,
            hint: item.url ? item.url : undefined,
            sourceText: item.label,
          })
        )
      }

      if (item.hasMegamenu && item.megamenuConfig) {
        const cfg = item.megamenuConfig
        if (cfg.linksSectionTitle && cfg.linksSectionTitle.trim()) {
          entries.push(
            makeEntry({
              entityType: "MEGAMENU",
              entityId: cfg.id,
              field: "linksSectionTitle",
              label: `Megamenú "${item.label}" · Título columna enlaces`,
              sourceText: cfg.linksSectionTitle,
            })
          )
        }
        if (cfg.secondaryVideoTitle && cfg.secondaryVideoTitle.trim()) {
          entries.push(
            makeEntry({
              entityType: "MEGAMENU",
              entityId: cfg.id,
              field: "secondaryVideoTitle",
              label: `Megamenú "${item.label}" · Título fila secundaria de vídeos`,
              sourceText: cfg.secondaryVideoTitle,
            })
          )
        }
        const rawLinks = Array.isArray(cfg.links)
          ? (cfg.links as Array<{ id?: string; label?: string; url?: string }>)
          : []
        for (const link of rawLinks) {
          if (link?.id && link.label && link.label.trim()) {
            entries.push(
              makeEntry({
                entityType: "MEGAMENU_LINK",
                entityId: `${cfg.id}:${link.id}`,
                field: "label",
                label: `Megamenú "${item.label}" · Enlace: ${link.label}`,
                hint: link.url || undefined,
                sourceText: link.label,
              })
            )
          }
        }
      }
    }

    if (entries.length > 0) {
      groups.push({
        id: `menu:${menu.slug}`,
        title: meta.title,
        description: meta.description,
        category: meta.category,
        entries,
      })
    }
  }

  // Footer settings group (Follow us, Newsletter, Copyright, Disclaimer)
  const footerEntries: NavigationFieldEntry[] = []
  for (const spec of FOOTER_SETTING_FIELDS) {
    const sourceText = spec.extract(footerSettings)
    if (sourceText && sourceText.trim()) {
      footerEntries.push(
        makeEntry({
          entityType: "FOOTER_SETTINGS",
          entityId: "footer_settings",
          field: spec.field,
          label: spec.label,
          hint: spec.hint,
          sourceText,
        })
      )
    }
  }

  if (footerEntries.length > 0) {
    groups.push({
      id: "footer_settings",
      title: "Textos del Footer (Newsletter, Redes y Aviso Legal)",
      description: "Textos configurados en los ajustes globales del pie de página.",
      category: "footer",
      entries: footerEntries,
    })
  }

  return groups
}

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

    // Structured view for translating Header, TopBar, Megamenu & Footer
    if (searchParams.get("view") === "navigation") {
      const targetLocale = normalizeLocale(searchParams.get("targetLocale")) ?? "es"
      const groups = await buildNavigationTranslationGroups(targetLocale)
      const totalFields = groups.reduce((acc, g) => acc + g.entries.length, 0)
      const translatedFields = groups.reduce(
        (acc, g) =>
          acc + g.entries.filter((e) => e.translatedText.trim().length > 0 && !e.isStale).length,
        0
      )

      return NextResponse.json({
        targetLocale,
        provider: getAiTranslationProviderStatus(),
        summary: {
          totalFields,
          translatedFields,
          pendingFields: Math.max(0, totalFields - translatedFields),
        },
        groups,
      })
    }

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
          items = rows.map((r) => ({ id: r.id, label: r.title, secondary: `${r.status} · /p/${r.slug}` }))
          break
        }
        case "MENU": {
          const rows = await prisma.menu.findMany({
            where: {
              title: { not: null },
              ...(catalogQuery
                ? {
                    OR: [
                      { title: { contains: catalogQuery, mode: "insensitive" } },
                      { name: { contains: catalogQuery, mode: "insensitive" } },
                      { slug: { contains: catalogQuery, mode: "insensitive" } },
                    ],
                  }
                : {}),
            },
            orderBy: { slug: "asc" },
            take,
            select: { id: true, name: true, slug: true, title: true },
          })
          items = rows
            .filter((r) => r.title && r.title.trim())
            .map((r) => ({
              id: r.id,
              label: r.title || r.name,
              secondary: `${r.name} · ${r.slug}`,
            }))
          break
        }
        case "MENU_ITEM": {
          const rows = await prisma.menuItem.findMany({
            where: catalogQuery
              ? {
                  OR: [
                    { label: { contains: catalogQuery, mode: "insensitive" } },
                    { menu: { name: { contains: catalogQuery, mode: "insensitive" } } },
                    { menu: { slug: { contains: catalogQuery, mode: "insensitive" } } },
                  ],
                }
              : undefined,
            orderBy: [{ menuId: "asc" }, { order: "asc" }],
            take: 50,
            select: {
              id: true,
              label: true,
              url: true,
              menu: { select: { name: true, slug: true } },
            },
          })
          items = rows.map((r) => ({
            id: r.id,
            label: r.label,
            secondary: `${r.menu.name} (${r.menu.slug})${r.url ? ` · ${r.url}` : ""}`,
          }))
          break
        }
        case "FOOTER_SETTINGS": {
          items = [
            {
              id: "footer_settings",
              label: "Textos globales del Footer",
              secondary: "Síguenos, Newsletter, Copyright y Aviso Legal",
            },
          ]
          break
        }
        case "HOME_SECTION": {
          const rows = await prisma.homeSection.findMany({
            where: catalogQuery
              ? {
                  OR: [{ title: { contains: catalogQuery, mode: "insensitive" } }],
                }
              : undefined,
            orderBy: { order: "asc" },
            take: 50,
            select: { id: true, title: true, type: true, enabled: true, order: true },
          })
          items = rows.map((r) => ({
            id: r.id,
            label: r.title?.trim() || `Sección ${r.type} (#${r.order})`,
            secondary: `${r.enabled ? "ACTIVA" : "OCULTA"} · ${r.type}`,
          }))
          break
        }
        case "SHOP_SECTION": {
          const rows = await prisma.shopSection.findMany({
            where: catalogQuery
              ? {
                  OR: [{ title: { contains: catalogQuery, mode: "insensitive" } }],
                }
              : undefined,
            orderBy: { order: "asc" },
            take: 50,
            select: { id: true, title: true, type: true, enabled: true, order: true },
          })
          items = rows.map((r) => ({
            id: r.id,
            label: r.title?.trim() || `Sección ${r.type} (#${r.order})`,
            secondary: `${r.enabled ? "ACTIVA" : "OCULTA"} · ${r.type}`,
          }))
          break
        }
        case "VIDEO_CATEGORY": {
          const rows = await prisma.videoCategory.findMany({
            where: catalogQuery
              ? {
                  OR: [
                    { name: { contains: catalogQuery, mode: "insensitive" } },
                    { slug: { contains: catalogQuery, mode: "insensitive" } },
                  ],
                }
              : undefined,
            orderBy: { order: "asc" },
            take: 50,
            select: { id: true, name: true, slug: true },
          })
          items = rows.map((r) => ({
            id: r.id,
            label: r.name,
            secondary: `/${r.slug}`,
          }))
          break
        }
        case "SHOP_CATEGORY": {
          const rows = await prisma.shopCategory.findMany({
            where: catalogQuery
              ? {
                  OR: [
                    { name: { contains: catalogQuery, mode: "insensitive" } },
                    { slug: { contains: catalogQuery, mode: "insensitive" } },
                  ],
                }
              : undefined,
            orderBy: { order: "asc" },
            take: 50,
            select: { id: true, name: true, slug: true },
          })
          items = rows.map((r) => ({
            id: r.id,
            label: r.name,
            secondary: `/${r.slug}`,
          }))
          break
        }
        case "BLOG_CATEGORY": {
          const rows = await prisma.blogCategory.findMany({
            where: catalogQuery
              ? {
                  OR: [
                    { name: { contains: catalogQuery, mode: "insensitive" } },
                    { slug: { contains: catalogQuery, mode: "insensitive" } },
                  ],
                }
              : undefined,
            orderBy: { order: "asc" },
            take: 50,
            select: { id: true, name: true, slug: true },
          })
          items = rows.map((r) => ({
            id: r.id,
            label: r.name,
            secondary: `/news?categoria=${r.slug}`,
          }))
          break
        }
        case "FORUM_CATEGORY": {
          const rows = await prisma.forumCategory.findMany({
            where: catalogQuery
              ? {
                  OR: [
                    { name: { contains: catalogQuery, mode: "insensitive" } },
                    { slug: { contains: catalogQuery, mode: "insensitive" } },
                  ],
                }
              : undefined,
            orderBy: { order: "asc" },
            take: 50,
            select: { id: true, name: true, slug: true },
          })
          items = rows.map((r) => ({
            id: r.id,
            label: r.name,
            secondary: `/${r.slug}`,
          }))
          break
        }
        default:
          return NextResponse.json({ error: "Unsupported catalogEntityType" }, { status: 400 })
      }

      const itemIds = items.map((i) => i.id)
      const translationRows =
        itemIds.length > 0
          ? await prisma.contentTranslation.findMany({
              where: {
                entityType: catalogEntityType,
                entityId: { in: itemIds },
                targetLocale: { not: DEFAULT_LOCALE },
              },
              select: {
                entityId: true,
                targetLocale: true,
                field: true,
                isManualOverride: true,
              },
            })
          : []

      const statusByEntity = new Map<
        string,
        {
          locales: Set<AppLocale>
          manualLocales: Set<AppLocale>
          localeFieldCounts: Record<string, number>
        }
      >()

      for (const row of translationRows) {
        const loc = normalizeLocale(row.targetLocale)
        if (!loc || loc === DEFAULT_LOCALE) continue
        let entry = statusByEntity.get(row.entityId)
        if (!entry) {
          entry = {
            locales: new Set<AppLocale>(),
            manualLocales: new Set<AppLocale>(),
            localeFieldCounts: {},
          }
          statusByEntity.set(row.entityId, entry)
        }
        entry.locales.add(loc)
        entry.localeFieldCounts[loc] = (entry.localeFieldCounts[loc] || 0) + 1
        if (row.isManualOverride) {
          entry.manualLocales.add(loc)
        }
      }

      const enrichedItems = items.map((item) => {
        const info = statusByEntity.get(item.id)
        const translatedLocales = info
          ? SUPPORTED_LOCALES.filter((loc) => loc !== DEFAULT_LOCALE && info.locales.has(loc))
          : []
        const manualLocales = info
          ? SUPPORTED_LOCALES.filter((loc) => loc !== DEFAULT_LOCALE && info.manualLocales.has(loc))
          : []
        return {
          ...item,
          translatedLocales,
          manualLocales,
          localeFieldCounts: info?.localeFieldCounts ?? {},
        }
      })

      return NextResponse.json({
        entityType: catalogEntityType,
        allowedFields: getAllowedFieldsForEntity(catalogEntityType as TranslatableEntityType),
        items: enrichedItems,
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

      if (isNavigationEntityType(entityType)) {
        revalidatePath("/", "layout")
      }

      return NextResponse.json({ translation: saved })
    }

    if (parsed.data.action === "bulkOverride") {
      const targetLocale = normalizeLocale(parsed.data.targetLocale)
      if (!targetLocale || targetLocale === DEFAULT_LOCALE) {
        return NextResponse.json(
          { error: "Select a non-default target locale" },
          { status: 400 }
        )
      }

      let savedCount = 0
      let deletedCount = 0
      let shouldRevalidateLayout = false

      // Cache authoritative lookups per entityType+entityId to avoid duplicate queries
      const authoritativeCache = new Map<string, Record<string, string> | null>()

      for (const entry of parsed.data.entries) {
        const { entityType, entityId, field } = entry
        const allowed = new Set(getAllowedFieldsForEntity(entityType))
        if (!allowed.has(field)) continue

        if (isNavigationEntityType(entityType)) {
          shouldRevalidateLayout = true
        }

        const trimmed = entry.translatedText.trim()
        if (!trimmed) {
          const del = await prisma.contentTranslation.deleteMany({
            where: { entityType, entityId, field, targetLocale },
          })
          deletedCount += del.count
          continue
        }

        const authKey = `${entityType}:${entityId}`
        let authoritative = authoritativeCache.get(authKey)
        if (authoritative === undefined) {
          authoritative = await loadAuthoritativeEntityFields(entityType, entityId, {
            isAdmin: true,
            canAccessForum: true,
          })
          authoritativeCache.set(authKey, authoritative)
        }

        if (!authoritative || !authoritative[field]) continue

        const sanitized = sanitizeTranslatedValue(entityType, field, trimmed)
        const sourceHash = computeSourceHash(authoritative[field])

        await prisma.contentTranslation.upsert({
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
        savedCount += 1
      }

      if (shouldRevalidateLayout) {
        revalidatePath("/", "layout")
      }

      return NextResponse.json({ savedCount, deletedCount })
    }

    if (parsed.data.action === "autoTranslateNavigation") {
      const targetLocale = normalizeLocale(parsed.data.targetLocale)
      if (!targetLocale || targetLocale === DEFAULT_LOCALE) {
        return NextResponse.json(
          { error: "Select a non-default target locale" },
          { status: 400 }
        )
      }

      const groups = await buildNavigationTranslationGroups(targetLocale)
      const uniqueTargets = new Map<
        string,
        { entityType: TranslatableEntityType; entityId: string; fields: string[] }
      >()

      for (const group of groups) {
        for (const entry of group.entries) {
          const needsTranslation =
            parsed.data.forceRefresh
              ? !entry.isManualOverride
              : !entry.translatedText.trim() || entry.isStale
          if (!needsTranslation) continue

          const k = `${entry.entityType}:${entry.entityId}`
          const existing = uniqueTargets.get(k)
          if (existing) {
            if (!existing.fields.includes(entry.field)) {
              existing.fields.push(entry.field)
            }
          } else {
            uniqueTargets.set(k, {
              entityType: entry.entityType,
              entityId: entry.entityId,
              fields: [entry.field],
            })
          }
        }
      }

      let translatedCount = 0
      let cachedCount = 0
      let errorCount = 0

      for (const target of uniqueTargets.values()) {
        try {
          const res = await resolveAndTranslateEntity({
            entityType: target.entityType,
            entityId: target.entityId,
            targetLocale,
            requestedFields: target.fields,
            forceRefresh: Boolean(parsed.data.forceRefresh),
            viewer: { isAdmin: true, canAccessForum: true },
          })
          if (res) {
            if (res.fromCache) {
              cachedCount += target.fields.length
            } else {
              translatedCount += target.fields.length
            }
          }
        } catch (err) {
          if (err instanceof TranslationProviderUnavailableError) {
            return NextResponse.json(
              { error: err.message, code: err.code },
              { status: 503 }
            )
          }
          errorCount += 1
        }
      }

      revalidatePath("/", "layout")

      return NextResponse.json({
        targetLocale,
        translatedCount,
        cachedCount,
        errorCount,
      })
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

    if (isNavigationEntityType(entityType)) {
      revalidatePath("/", "layout")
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

    if (!entityType || isNavigationEntityType(entityType)) {
      revalidatePath("/", "layout")
    }

    return NextResponse.json({ deletedCount: deleted.count })
  } catch (error) {
    console.error("[api/admin/translations] DELETE error:", error)
    return NextResponse.json(
      { error: "Failed to clear cached translations" },
      { status: 500 }
    )
  }
}
