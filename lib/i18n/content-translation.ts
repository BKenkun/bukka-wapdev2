import { createHash } from "node:crypto"
import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import { sanitizeForumHtml } from "@/lib/forum-rich-text"
import { DEFAULT_LOCALE, type AppLocale } from "./config"
import {
  getAllowedFieldsForEntity,
  getFieldSpec,
  isUgcEntityType,
  type TranslatableEntityType,
} from "./content-types"
import {
  translateFieldsWithAi,
  type TranslationFieldInput,
} from "./ai-provider"
import { getFooterSettings } from "@/lib/get-footer-settings"
import {
  extractHomeSectionSourceMap,
  extractShopSectionSourceMap,
} from "./section-fields"
import { translateBuiltinContent } from "./builtin-content-translations"

export interface TranslationViewerContext {
  isAdmin?: boolean
  canAccessForum?: boolean
}

export interface CachedEntityTranslationResult {
  fields: Record<string, string>
  cachedFields: string[]
  missingFields: string[]
  provider?: string
}

export interface ResolvedTranslationResponse {
  entityType: TranslatableEntityType
  entityId: string
  targetLocale: AppLocale
  fields: Record<string, string>
  fromCache: boolean
  provider: string
  model: string | null
}

// Coalesce concurrent cold-cache AI translation calls for the same entity + locale + fields
const globalForTranslations = globalThis as unknown as {
  __inflightContentTranslations?: Map<string, Promise<ResolvedTranslationResponse>>
  __contentTranslationTableReady?: Promise<void> | null
}

function getInflightMap(): Map<string, Promise<ResolvedTranslationResponse>> {
  if (!globalForTranslations.__inflightContentTranslations) {
    globalForTranslations.__inflightContentTranslations = new Map()
  }
  return globalForTranslations.__inflightContentTranslations
}

async function ensureContentTranslationTable(): Promise<void> {
  if (!process.env.DATABASE_URL) return
  if (!globalForTranslations.__contentTranslationTableReady) {
    globalForTranslations.__contentTranslationTableReady = (async () => {
      await ensureDbSchemaSynced()
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS "ContentTranslation" (
          "id" TEXT NOT NULL,
          "entityType" TEXT NOT NULL,
          "entityId" TEXT NOT NULL,
          "field" TEXT NOT NULL,
          "sourceLocale" TEXT NOT NULL DEFAULT 'en',
          "targetLocale" TEXT NOT NULL,
          "sourceHash" TEXT NOT NULL,
          "translatedText" TEXT NOT NULL,
          "provider" TEXT NOT NULL,
          "model" TEXT,
          "isManualOverride" BOOLEAN NOT NULL DEFAULT false,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "ContentTranslation_pkey" PRIMARY KEY ("id")
        )
      `)
      await prisma.$executeRawUnsafe(`
        CREATE UNIQUE INDEX IF NOT EXISTS "ContentTranslation_entityType_entityId_field_targetLocale_key"
          ON "ContentTranslation"("entityType", "entityId", "field", "targetLocale")
      `)
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "ContentTranslation_entityType_entityId_targetLocale_idx"
          ON "ContentTranslation"("entityType", "entityId", "targetLocale")
      `)
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS "ContentTranslation_targetLocale_updatedAt_idx"
          ON "ContentTranslation"("targetLocale", "updatedAt")
      `)
    })().catch((err) => {
      console.error("[i18n-cache] Failed to ensure ContentTranslation table:", err)
      globalForTranslations.__contentTranslationTableReady = null
      throw err
    })
  }
  return globalForTranslations.__contentTranslationTableReady
}

/**
 * Deterministic SHA-256 hash of normalized source text.
 * Used to detect when an editorial text or comment was edited so stale cached translations refresh automatically.
 */
export function computeSourceHash(sourceText: string): string {
  return createHash("sha256").update(sourceText.trim(), "utf8").digest("hex").slice(0, 32)
}

/**
 * Preserves original `<a href="...">` URLs from source HTML when AI translates rich text,
 * preventing models from translating internal URL slugs (e.g. `/p/terms-of-service` -> `/p/terminos-...`).
 */
function preserveSourceHrefs(sourceHtml: string, translatedHtml: string): string {
  const hrefRegex = /(<a\b[^>]*?\bhref\s*=\s*)(["'])([^"']*)\2/gi
  const sourceHrefs: string[] = []
  let m: RegExpExecArray | null
  while ((m = hrefRegex.exec(sourceHtml)) !== null) {
    sourceHrefs.push(m[3])
  }
  if (sourceHrefs.length === 0) return translatedHtml

  const translatedMatches = translatedHtml.match(hrefRegex)
  if (!translatedMatches || translatedMatches.length !== sourceHrefs.length) {
    return translatedHtml
  }

  let idx = 0
  return translatedHtml.replace(hrefRegex, (_full, prefix: string, quote: string) => {
    const originalHref = sourceHrefs[idx++]
    return `${prefix}${quote}${originalHref}${quote}`
  })
}

/**
 * Sanitizes translated output based on field format so AI output can never introduce XSS.
 */
export function sanitizeTranslatedValue(
  entityType: TranslatableEntityType,
  field: string,
  rawTranslated: string,
  sourceText?: string
): string {
  const spec = getFieldSpec(entityType, field)
  const trimmed = rawTranslated.trim()
  if (!spec) return trimmed

  if (spec.format === "html") {
    const withPreservedLinks = sourceText
      ? preserveSourceHrefs(sourceText, trimmed)
      : trimmed
    const sanitized = sanitizeForumHtml(withPreservedLinks)
    return sanitized || trimmed
  }

  return trimmed
}

/**
 * Fast, read-only PostgreSQL cache lookup for SSR Server Components.
 * Never blocks SSR on AI latency: returns cached translations immediately and lists missing fields.
 */
export async function getCachedTranslations(
  entityType: TranslatableEntityType,
  entityId: string,
  targetLocale: AppLocale,
  sourceFields: Record<string, string | null | undefined>
): Promise<CachedEntityTranslationResult> {
  const nonEmptyEntries = Object.entries(sourceFields).filter(
    ([, val]) => typeof val === "string" && val.trim().length > 0
  ) as Array<[string, string]>

  // For editorial content in the default source locale ("en"), return originals immediately
  if (
    nonEmptyEntries.length === 0 ||
    (!isUgcEntityType(entityType) && targetLocale === DEFAULT_LOCALE)
  ) {
    const fields: Record<string, string> = {}
    for (const [k, v] of nonEmptyEntries) {
      fields[k] = v
    }
    return {
      fields,
      cachedFields: [],
      missingFields: [],
    }
  }

  try {
    await ensureContentTranslationTable()
    const fieldNames = nonEmptyEntries.map(([k]) => k)
    const rows = await prisma.contentTranslation.findMany({
      where: {
        entityType,
        entityId,
        targetLocale,
        field: { in: fieldNames },
      },
      select: {
        field: true,
        sourceHash: true,
        translatedText: true,
        provider: true,
        isManualOverride: true,
      },
    })

    const rowMap = new Map(rows.map((r) => [r.field, r]))
    const fields: Record<string, string> = {}
    const cachedFields: string[] = []
    const missingFields: string[] = []
    let provider: string | undefined

    for (const [key, sourceText] of nonEmptyEntries) {
      const row = rowMap.get(key)
      const expectedHash = computeSourceHash(sourceText)
      if (row && (row.isManualOverride || row.sourceHash === expectedHash)) {
        fields[key] = row.translatedText
        cachedFields.push(key)
        provider = provider || row.provider
      } else {
        const builtinFallback =
          !isUgcEntityType(entityType) && targetLocale !== DEFAULT_LOCALE
            ? translateBuiltinContent(sourceText, targetLocale)
            : sourceText
        fields[key] = builtinFallback
        if (builtinFallback !== sourceText) {
          cachedFields.push(key)
        } else {
          missingFields.push(key)
        }
      }
    }

    return { fields, cachedFields, missingFields, provider }
  } catch (error) {
    console.warn("[i18n-cache] Failed to read cached translations:", error)
    const fields: Record<string, string> = {}
    for (const [k, v] of nonEmptyEntries) {
      fields[k] =
        !isUgcEntityType(entityType) && targetLocale !== DEFAULT_LOCALE
          ? translateBuiltinContent(v, targetLocale)
          : v
    }
    return {
      fields,
      cachedFields: [],
      missingFields: nonEmptyEntries.map(([k]) => k),
    }
  }
}

const BATCH_LOCALE_SYMBOL = Symbol("batchTargetLocale")

type BatchCacheMapInternal = Map<
  string,
  Record<string, { text: string; sourceHash: string; isManualOverride: boolean }>
> & {
  [BATCH_LOCALE_SYMBOL]?: AppLocale
}

/**
 * Batch read-only cache lookup for lists of entities (e.g. related videos, catalog cards, comments)
 * in a single PostgreSQL query.
 */
export async function getCachedTranslationsBatch(
  entityType: TranslatableEntityType,
  entityIds: string[],
  targetLocale: AppLocale,
  fields: string[]
): Promise<Map<string, Record<string, { text: string; sourceHash: string; isManualOverride: boolean }>>> {
  const result: BatchCacheMapInternal = new Map<
    string,
    Record<string, { text: string; sourceHash: string; isManualOverride: boolean }>
  >()
  result[BATCH_LOCALE_SYMBOL] = targetLocale

  if (
    entityIds.length === 0 ||
    fields.length === 0 ||
    (!isUgcEntityType(entityType) && targetLocale === DEFAULT_LOCALE)
  ) {
    return result
  }

  try {
    await ensureContentTranslationTable()
    const rows = await prisma.contentTranslation.findMany({
      where: {
        entityType,
        entityId: { in: entityIds },
        targetLocale,
        field: { in: fields },
      },
      select: {
        entityId: true,
        field: true,
        translatedText: true,
        sourceHash: true,
        isManualOverride: true,
      },
    })

    for (const row of rows) {
      const existing = result.get(row.entityId) ?? {}
      existing[row.field] = {
        text: row.translatedText,
        sourceHash: row.sourceHash,
        isManualOverride: row.isManualOverride,
      }
      result.set(row.entityId, existing)
    }
  } catch (error) {
    console.warn("[i18n-cache] Failed batch cache lookup:", error)
  }

  return result
}

export type CachedTranslationBatchMap = Map<
  string,
  Record<string, { text: string; sourceHash: string; isManualOverride: boolean }>
>

/**
 * Picks a validated cached translation for a single entity field from a batch map.
 * Priority: PostgreSQL ContentTranslation -> built-in dictionary fallback -> original source text.
 */
export function pickBatchTranslation(
  cacheMap: CachedTranslationBatchMap,
  entityId: string,
  field: string,
  sourceText: string,
  localeOverride?: AppLocale
): string
export function pickBatchTranslation(
  cacheMap: CachedTranslationBatchMap,
  entityId: string,
  field: string,
  sourceText: string | null | undefined,
  localeOverride?: AppLocale
): string | null
export function pickBatchTranslation(
  cacheMap: CachedTranslationBatchMap,
  entityId: string,
  field: string,
  sourceText: string | null | undefined,
  localeOverride?: AppLocale
): string | null {
  if (!sourceText || !sourceText.trim()) return sourceText ?? null
  const entry = cacheMap.get(entityId)?.[field]
  if (entry && (entry.isManualOverride || entry.sourceHash === computeSourceHash(sourceText))) {
    return entry.text
  }
  const locale = localeOverride ?? (cacheMap as BatchCacheMapInternal)[BATCH_LOCALE_SYMBOL]
  if (locale && locale !== DEFAULT_LOCALE) {
    return translateBuiltinContent(sourceText, locale)
  }
  return sourceText
}

/**
 * Loads authoritative source text directly from PostgreSQL with strict visibility / access guards.
 * Returns null if the entity does not exist or is not accessible to the caller.
 */
export async function loadAuthoritativeEntityFields(
  entityType: TranslatableEntityType,
  entityId: string,
  viewer: TranslationViewerContext = {}
): Promise<Record<string, string> | null> {
  const isAdmin = Boolean(viewer.isAdmin)

  switch (entityType) {
    case "VIDEO": {
      const row = await prisma.video.findUnique({
        where: { id: entityId },
        select: { title: true, description: true, status: true },
      })
      if (!row) return null
      if (!isAdmin && row.status !== "PUBLISHED" && row.status !== "SCHEDULED") {
        return null
      }
      return pickNonEmpty({ title: row.title, description: row.description })
    }
    case "PERFORMER": {
      const row = await prisma.performer.findUnique({
        where: { id: entityId },
        select: { bio: true },
      })
      if (!row) return null
      return pickNonEmpty({ bio: row.bio })
    }
    case "BLOG_POST": {
      const row = await prisma.blogPost.findUnique({
        where: { id: entityId },
        select: { title: true, excerpt: true, content: true, status: true },
      })
      if (!row) return null
      if (!isAdmin && row.status !== "PUBLISHED") return null
      return pickNonEmpty({
        title: row.title,
        excerpt: row.excerpt,
        content: row.content,
      })
    }
    case "PRODUCT": {
      const row = await prisma.product.findUnique({
        where: { id: entityId },
        select: { name: true, description: true, status: true },
      })
      if (!row) return null
      if (!isAdmin && row.status !== "ACTIVE") return null
      return pickNonEmpty({ name: row.name, description: row.description })
    }
    case "PAGE": {
      const row = await prisma.page.findUnique({
        where: { id: entityId },
        select: { title: true, excerpt: true, content: true, status: true },
      })
      if (!row) return null
      if (!isAdmin && row.status !== "PUBLISHED") return null
      return pickNonEmpty({
        title: row.title,
        excerpt: row.excerpt,
        content: row.content,
      })
    }
    case "VIDEO_CATEGORY": {
      const row = await prisma.videoCategory.findUnique({
        where: { id: entityId },
        select: { name: true, description: true },
      })
      if (!row) return null
      return pickNonEmpty({ name: row.name, description: row.description })
    }
    case "SHOP_CATEGORY": {
      const row = await prisma.shopCategory.findUnique({
        where: { id: entityId },
        select: { name: true, description: true },
      })
      if (!row) return null
      return pickNonEmpty({ name: row.name, description: row.description })
    }
    case "BLOG_CATEGORY": {
      const row = await prisma.blogCategory.findUnique({
        where: { id: entityId },
        select: { name: true, description: true },
      })
      if (!row) return null
      return pickNonEmpty({ name: row.name, description: row.description })
    }
    case "FORUM_CATEGORY": {
      if (!isAdmin && !viewer.canAccessForum) return null
      const row = await prisma.forumCategory.findUnique({
        where: { id: entityId },
        select: { name: true, description: true },
      })
      if (!row) return null
      return pickNonEmpty({ name: row.name, description: row.description })
    }
    case "COMMENT": {
      const row = await prisma.comment.findUnique({
        where: { id: entityId },
        select: {
          content: true,
          video: { select: { status: true } },
        },
      })
      if (!row) return null
      if (!isAdmin && row.video.status !== "PUBLISHED" && row.video.status !== "SCHEDULED") {
        return null
      }
      return pickNonEmpty({ content: row.content })
    }
    case "PHOTO_COMMENT": {
      const row = await prisma.photoComment.findUnique({
        where: { id: entityId },
        select: { content: true },
      })
      if (!row) return null
      return pickNonEmpty({ content: row.content })
    }
    case "FORUM_POST": {
      if (!isAdmin && !viewer.canAccessForum) return null
      const row = await prisma.forumPost.findUnique({
        where: { id: entityId },
        select: { title: true, content: true },
      })
      if (!row) return null
      return pickNonEmpty({ title: row.title, content: row.content })
    }
    case "MENU": {
      const row = await prisma.menu.findUnique({
        where: { id: entityId },
        select: { title: true },
      })
      if (!row) return null
      return pickNonEmpty({ title: row.title })
    }
    case "MENU_ITEM": {
      const row = await prisma.menuItem.findUnique({
        where: { id: entityId },
        select: { label: true, isVisible: true },
      })
      if (!row) return null
      if (!isAdmin && !row.isVisible) return null
      return pickNonEmpty({ label: row.label })
    }
    case "MEGAMENU": {
      const row = await prisma.megamenuConfig.findUnique({
        where: { id: entityId },
        select: { linksSectionTitle: true, secondaryVideoTitle: true },
      })
      if (!row) return null
      return pickNonEmpty({
        linksSectionTitle: row.linksSectionTitle,
        secondaryVideoTitle: row.secondaryVideoTitle,
      })
    }
    case "MEGAMENU_LINK": {
      const sepIdx = entityId.indexOf(":")
      if (sepIdx <= 0) return null
      const configId = entityId.slice(0, sepIdx)
      const linkId = entityId.slice(sepIdx + 1)
      if (!linkId) return null
      const row = await prisma.megamenuConfig.findUnique({
        where: { id: configId },
        select: { links: true },
      })
      if (!row || !Array.isArray(row.links)) return null
      const matched = (row.links as Array<{ id?: string; label?: string }>).find(
        (l) => l && typeof l === "object" && l.id === linkId
      )
      if (!matched) return null
      return pickNonEmpty({ label: matched.label })
    }
    case "FOOTER_SETTINGS": {
      if (entityId !== "footer_settings") return null
      const settings = await getFooterSettings()
      return pickNonEmpty({
        followUsTitle: settings.followUs.title,
        newsletterTitle: settings.newsletter.title,
        newsletterPlaceholder: settings.newsletter.placeholder,
        newsletterButtonText: settings.newsletter.buttonText,
        newsletterPrivacyText: settings.newsletter.privacyText,
        newsletterPrivacyLinkText: settings.newsletter.privacyLinkText,
        copyrightText: settings.copyright.text,
        disclaimerText: settings.disclaimer.text,
      })
    }
    case "HOME_SECTION": {
      const row = await prisma.homeSection.findUnique({
        where: { id: entityId },
        select: { type: true, title: true, config: true, enabled: true },
      })
      if (!row || (!isAdmin && !row.enabled)) return null
      return pickNonEmpty(extractHomeSectionSourceMap(row))
    }
    case "SHOP_SECTION": {
      const row = await prisma.shopSection.findUnique({
        where: { id: entityId },
        select: { type: true, title: true, config: true, enabled: true },
      })
      if (!row || (!isAdmin && !row.enabled)) return null
      return pickNonEmpty(extractShopSectionSourceMap(row))
    }
    case "FORUM_REPLY": {
      if (!isAdmin && !viewer.canAccessForum) return null
      const row = await prisma.forumReply.findUnique({
        where: { id: entityId },
        select: { content: true },
      })
      if (!row) return null
      return pickNonEmpty({ content: row.content })
    }
  }
}

function pickNonEmpty(record: Record<string, string | null | undefined>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(record)) {
    if (typeof v === "string" && v.trim().length > 0) {
      out[k] = v
    }
  }
  return out
}

/**
 * Resolves translations for an entity:
 * 1. Loads authoritative text from PostgreSQL (enforcing visibility & forum permissions)
 * 2. Checks persistent PostgreSQL cache (returns immediately with 0 AI tokens spent on hit!)
 * 3. Deduplicates concurrent requests for the same entity+locale
 * 4. Calls the configured AI provider ONLY for missing or stale fields
 * 5. Sanitizes and persists the generated translations into PostgreSQL permanently
 */
export async function resolveAndTranslateEntity(params: {
  entityType: TranslatableEntityType
  entityId: string
  targetLocale: AppLocale
  requestedFields?: string[]
  forceRefresh?: boolean
  viewer?: TranslationViewerContext
}): Promise<ResolvedTranslationResponse | null> {
  const {
    entityType,
    entityId,
    targetLocale,
    requestedFields,
    forceRefresh = false,
    viewer = {},
  } = params

  await ensureContentTranslationTable()

  const authoritative = await loadAuthoritativeEntityFields(entityType, entityId, viewer)
  if (!authoritative) {
    return null
  }

  const allowed = new Set(getAllowedFieldsForEntity(entityType))
  const targetFieldNames = (
    requestedFields && requestedFields.length > 0
      ? requestedFields.filter((f) => allowed.has(f))
      : Object.keys(authoritative)
  ).filter((f) => typeof authoritative[f] === "string" && authoritative[f].trim().length > 0)

  if (targetFieldNames.length === 0) {
    return {
      entityType,
      entityId,
      targetLocale,
      fields: {},
      fromCache: true,
      provider: "none",
      model: null,
    }
  }

  // Editorial content is authored in DEFAULT_LOCALE ("en") — never spend AI tokens translating EN -> EN
  if (!isUgcEntityType(entityType) && targetLocale === DEFAULT_LOCALE) {
    const passthrough: Record<string, string> = {}
    for (const f of targetFieldNames) {
      passthrough[f] = authoritative[f]
    }
    return {
      entityType,
      entityId,
      targetLocale,
      fields: passthrough,
      fromCache: true,
      provider: "source",
      model: null,
    }
  }

  // 1. Check PostgreSQL cache
  const existingRows = await prisma.contentTranslation.findMany({
    where: {
      entityType,
      entityId,
      targetLocale,
      field: { in: targetFieldNames },
    },
  })

  const rowMap = new Map(existingRows.map((r) => [r.field, r]))
  const resolvedFields: Record<string, string> = {}
  const fieldsToTranslate: TranslationFieldInput[] = []
  let cachedProvider = "cache"
  let cachedModel: string | null = null

  for (const fieldName of targetFieldNames) {
    const sourceText = authoritative[fieldName]
    const expectedHash = computeSourceHash(sourceText)
    const existing = rowMap.get(fieldName)

    const cacheValid =
      existing &&
      (existing.isManualOverride || (!forceRefresh && existing.sourceHash === expectedHash))

    if (cacheValid && existing) {
      resolvedFields[fieldName] = existing.translatedText
      cachedProvider = existing.provider
      cachedModel = existing.model
    } else {
      const spec = getFieldSpec(entityType, fieldName)
      const truncated = spec ? sourceText.slice(0, spec.maxLength) : sourceText
      fieldsToTranslate.push({
        key: fieldName,
        text: truncated,
        format: spec?.format ?? "plain",
      })
    }
  }

  // Pure cache hit — zero AI calls, zero tokens spent
  if (fieldsToTranslate.length === 0) {
    return {
      entityType,
      entityId,
      targetLocale,
      fields: resolvedFields,
      fromCache: true,
      provider: cachedProvider,
      model: cachedModel,
    }
  }

  // 2. Coalesce concurrent identical AI translation requests in-flight
  const inflightKey = `${entityType}:${entityId}:${targetLocale}:${fieldsToTranslate
    .map((f) => `${f.key}:${computeSourceHash(f.text)}`)
    .sort()
    .join("|")}`

  const inflightMap = getInflightMap()
  const existingPromise = inflightMap.get(inflightKey)
  if (existingPromise) {
    return existingPromise
  }

  const runPromise = (async (): Promise<ResolvedTranslationResponse> => {
    const aiResult = await translateFieldsWithAi({
      fields: fieldsToTranslate,
      targetLocale,
      isUgc: isUgcEntityType(entityType),
    })

    const finalFields = { ...resolvedFields }
    const upserts: Promise<unknown>[] = []

    for (const fieldInput of fieldsToTranslate) {
      const rawTranslated = aiResult.translations[fieldInput.key]
      const sanitized = sanitizeTranslatedValue(
        entityType,
        fieldInput.key,
        rawTranslated,
        authoritative[fieldInput.key]
      )
      const sourceHash = computeSourceHash(authoritative[fieldInput.key])
      finalFields[fieldInput.key] = sanitized

      upserts.push(
        prisma.contentTranslation.upsert({
          where: {
            entityType_entityId_field_targetLocale: {
              entityType,
              entityId,
              field: fieldInput.key,
              targetLocale,
            },
          },
          create: {
            entityType,
            entityId,
            field: fieldInput.key,
            sourceLocale: isUgcEntityType(entityType) ? "auto" : DEFAULT_LOCALE,
            targetLocale,
            sourceHash,
            translatedText: sanitized,
            provider: aiResult.provider,
            model: aiResult.model,
            isManualOverride: false,
          },
          update: {
            sourceHash,
            translatedText: sanitized,
            provider: aiResult.provider,
            model: aiResult.model,
            isManualOverride: false,
          },
        })
      )
    }

    await Promise.all(upserts)

    return {
      entityType,
      entityId,
      targetLocale,
      fields: finalFields,
      fromCache: false,
      provider: aiResult.provider,
      model: aiResult.model,
    }
  })()

  inflightMap.set(inflightKey, runPromise)
  try {
    return await runPromise
  } finally {
    inflightMap.delete(inflightKey)
  }
}
