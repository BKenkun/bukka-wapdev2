import type {
  MegamenuPerformer,
  MegamenuPerformerFreshnessRule,
  MegamenuPerformerMixBuckets,
  MegamenuPerformerSource,
  MegamenuProductSource,
  MegamenuSecondaryVideoSource,
  MegamenuVideo,
} from "@/types/megamenu"

export const MEGAMENU_PERFORMER_SOURCES = [
  "MANUAL",
  "AUTO_RECENT_OR_RANDOM",
  "AUTO_PERFORMERS_MIX",
] as const satisfies readonly MegamenuPerformerSource[]

export const MEGAMENU_PRODUCT_SOURCES = [
  "MANUAL",
  "AUTO_IN_STOCK_RANDOM",
] as const satisfies readonly MegamenuProductSource[]

export const MEGAMENU_SECONDARY_VIDEO_SOURCES = [
  "NONE",
  "RANDOM",
  "POPULAR",
  "LATEST",
  "CATEGORY",
  "MANUAL",
] as const satisfies readonly MegamenuSecondaryVideoSource[]

export const MEGAMENU_FRESHNESS_RULES = [
  "DAYS_3",
  "DAYS_7",
  "DAYS_14",
  "UNTIL_NEXT_SCHEDULED",
  "LATEST_VIDEO_3D",
  "ALWAYS_RANDOM",
] as const satisfies readonly MegamenuPerformerFreshnessRule[]

export interface FreshnessRuleOption {
  value: MegamenuPerformerFreshnessRule
  label: string
  description: string
}

export const FRESHNESS_RULE_OPTIONS: FreshnessRuleOption[] = [
  {
    value: "DAYS_3",
    label: "3 días desde su lanzamiento (Recomendado)",
    description:
      "Fija la última actriz publicada durante 3 días. Pasado ese tiempo, muestra una actriz publicada diferente al azar cada vez que se abre el menú.",
  },
  {
    value: "DAYS_7",
    label: "7 días (igual que la etiqueta NEW)",
    description:
      "Sincronizado con la duración de la etiqueta NEW. Mantiene destacada a la última actriz lanzada durante 7 días antes de pasar a rotación aleatoria.",
  },
  {
    value: "DAYS_14",
    label: "14 días desde su lanzamiento",
    description:
      "Da dos semanas completas de visibilidad a la última actriz publicada y luego activa la rotación aleatoria.",
  },
  {
    value: "UNTIL_NEXT_SCHEDULED",
    label: "Hasta la siguiente actriz programada",
    description:
      "Fija la última actriz publicada mientras haya un próximo estreno Coming Soon en calendario. Si no hay ninguno programado, usa un respaldo de 7 días.",
  },
  {
    value: "LATEST_VIDEO_3D",
    label: "Novedad de actriz o último vídeo (3 días)",
    description:
      "Prioriza la última actriz lanzada en los últimos 3 días; si no hubo debut, fija la protagonista del último vídeo estrenado en los últimos 3 días; si no, rota al azar.",
  },
  {
    value: "ALWAYS_RANDOM",
    label: "Siempre aleatoria",
    description:
      "No fija ninguna novedad por fecha: muestra una actriz publicada distinta al azar cada vez que se abre el menú de Videos.",
  },
]

const DAY_MS = 24 * 60 * 60 * 1000
const SCHEDULED_FALLBACK_DAYS = 7

function normalizeLabel(label?: string | null): string {
  return (label || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
}

export function normalizePerformerSource(value?: string | null): MegamenuPerformerSource {
  if (value === "AUTO_RECENT_OR_RANDOM") return "AUTO_RECENT_OR_RANDOM"
  if (value === "AUTO_PERFORMERS_MIX") return "AUTO_PERFORMERS_MIX"
  return "MANUAL"
}

export const MAX_INFINITE_CAROUSEL_ITEMS = 60

/**
 * Normalizes the carousel item count for Performers auto-mix.
 * `0` means full catalog (infinite carousel across all eligible performers).
 */
export function normalizePerformerMixCount(value?: number | null): number {
  if (value === 0) return 0
  if (typeof value !== "number" || !Number.isFinite(value)) return 0
  return Math.min(12, Math.max(3, Math.round(value)))
}

export function normalizeProductSource(value?: string | null): MegamenuProductSource {
  if (value === "AUTO_IN_STOCK_RANDOM") return "AUTO_IN_STOCK_RANDOM"
  return "MANUAL"
}

/**
 * Normalizes the carousel item count for Shop auto-rotation.
 * `0` means full in-stock catalog (infinite carousel across all available products).
 */
export function normalizeProductAutoCount(value?: number | null): number {
  if (value === 0) return 0
  if (typeof value !== "number" || !Number.isFinite(value)) return 0
  return Math.min(12, Math.max(3, Math.round(value)))
}

export function normalizeSecondaryVideoSource(
  value?: string | null
): MegamenuSecondaryVideoSource {
  if (
    value === "RANDOM" ||
    value === "POPULAR" ||
    value === "LATEST" ||
    value === "CATEGORY" ||
    value === "MANUAL"
  ) {
    return value
  }
  return "NONE"
}

export function getDefaultPrimaryVideoTitle(
  videoSource: string,
  categoryName?: string | null
): string {
  switch (videoSource) {
    case "LATEST":
      return "Latest Videos"
    case "POPULAR":
      return "Most Popular"
    case "CATEGORY":
      return categoryName?.trim() || "Featured Videos"
    default:
      return "Featured Videos"
  }
}

export function getDefaultSecondaryVideoTitle(
  secondarySource: MegamenuSecondaryVideoSource,
  categoryName?: string | null
): string {
  switch (secondarySource) {
    case "RANDOM":
      return "Discover More"
    case "POPULAR":
      return "Most Popular"
    case "LATEST":
      return "Latest Videos"
    case "CATEGORY":
      return categoryName?.trim() || "More Videos"
    case "MANUAL":
      return "More Videos"
    default:
      return ""
  }
}

/**
 * Deduplicates secondary-row video candidates against the primary row:
 * - Strictly excludes the first 3 immediately visible primary videos (so no card appears twice at once).
 * - Prioritizes videos that are not in the primary row at all, then fills from non-top-3 primary videos only if needed.
 */
export function dedupeSecondaryVideos(
  primaryVideos: MegamenuVideo[],
  candidates: MegamenuVideo[],
  maxCount: number
): MegamenuVideo[] {
  const topVisibleIds = new Set(primaryVideos.slice(0, 3).map((v) => v.id))
  const allPrimaryIds = new Set(primaryVideos.map((v) => v.id))

  const seen = new Set<string>()
  const uniqueFresh: MegamenuVideo[] = []
  const uniqueOverflow: MegamenuVideo[] = []

  for (const video of candidates) {
    if (seen.has(video.id)) continue
    seen.add(video.id)
    if (topVisibleIds.has(video.id)) continue
    if (!allPrimaryIds.has(video.id)) {
      uniqueFresh.push(video)
    } else {
      uniqueOverflow.push(video)
    }
  }

  return [...uniqueFresh, ...uniqueOverflow].slice(0, maxCount)
}

export function normalizeFreshnessRule(value?: string | null): MegamenuPerformerFreshnessRule {
  if (
    value === "DAYS_3" ||
    value === "DAYS_7" ||
    value === "DAYS_14" ||
    value === "UNTIL_NEXT_SCHEDULED" ||
    value === "LATEST_VIDEO_3D" ||
    value === "ALWAYS_RANDOM"
  ) {
    return value
  }
  return "DAYS_3"
}

/**
 * Identifies whether a header navigation item corresponds specifically to the Videos megamenu.
 * Matches by label so sibling items that also link to /videos (such as "CATEGORIES") are excluded.
 */
export function isVideosMegamenuItem(item: { label?: string | null; url?: string | null }): boolean {
  const label = normalizeLabel(item.label)
  return label === "video" || label === "videos"
}

/**
 * Identifies whether a header navigation item corresponds to the Performers / Models megamenu.
 */
export function isPerformersMegamenuItem(item: { label?: string | null; url?: string | null }): boolean {
  const label = normalizeLabel(item.label)
  if (
    label === "performer" ||
    label === "performers" ||
    label === "model" ||
    label === "models" ||
    label === "modelo" ||
    label === "modelos" ||
    label === "actriz" ||
    label === "actrices"
  ) {
    return true
  }
  const normalizedUrl = (item.url || "").trim().toLowerCase()
  return (
    normalizedUrl === "/performers" ||
    normalizedUrl === "/modelos" ||
    normalizedUrl === "/actrices"
  )
}

/**
 * Identifies whether a header navigation item corresponds to the Shop / Store megamenu.
 */
export function isShopMegamenuItem(item: { label?: string | null; url?: string | null }): boolean {
  const label = normalizeLabel(item.label)
  if (
    label === "shop" ||
    label === "shop live" ||
    label === "tienda" ||
    label === "store" ||
    label === "merch"
  ) {
    return true
  }
  const normalizedUrl = (item.url || "").trim().toLowerCase()
  return normalizedUrl === "/shop" || normalizedUrl === "/tienda"
}

/**
 * Determines whether a shop product is currently active and purchasable with stock available.
 * - Must have status === "ACTIVE"
 * - For VARIABLE products: requires at least one active variant, and if inventory is tracked,
 *   at least one active variant with stock > 0.
 * - For SIMPLE products: if inventory is tracked, requires stock > 0.
 */
export function isProductAvailableInStock(product: {
  status?: string | null
  productType?: string | null
  trackInventory?: boolean | null
  stock?: number | null
  variants?: Array<{ isActive?: boolean | null; stock: number }> | null
}): boolean {
  if (product.status && product.status !== "ACTIVE") {
    return false
  }

  const tracksInventory = product.trackInventory !== false

  if (product.productType === "VARIABLE") {
    const activeVariants = (product.variants ?? []).filter((v) => v.isActive !== false)
    if (activeVariants.length === 0) return false
    if (!tracksInventory) return true
    return activeVariants.some((v) => v.stock > 0)
  }

  if (!tracksInventory) return true
  return (product.stock ?? 0) > 0
}

/**
 * Builds an ordered list of up to `totalCount` unique performers combining:
 * - When scheduled (Coming Soon) performers exist: scheduled + published (including NEW when available)
 * - When no scheduled performers exist: NEW-badged performers + regular published performers
 * - When neither exist: published performers
 *
 * Works identically for deterministic SSR initial render and shuffled client-side queues.
 */
export function composePerformerMix(
  buckets: MegamenuPerformerMixBuckets,
  takeFrom: {
    scheduled: () => MegamenuPerformer | undefined
    newPublished: () => MegamenuPerformer | undefined
    published: () => MegamenuPerformer | undefined
  }
): MegamenuPerformer[] {
  const configuredCount = normalizePerformerMixCount(buckets.totalCount)
  const totalAvailable =
    buckets.scheduled.length + buckets.newPublished.length + buckets.published.length
  const targetCount =
    configuredCount === 0
      ? Math.min(totalAvailable, MAX_INFINITE_CAROUSEL_ITEMS)
      : configuredCount
  const maxItems = Math.min(targetCount, totalAvailable)
  if (maxItems === 0) return []

  const result: MegamenuPerformer[] = []
  const usedIds = new Set<string>()
  const remaining: Record<"scheduled" | "newPublished" | "published", number> = {
    scheduled: buckets.scheduled.length,
    newPublished: buckets.newPublished.length,
    published: buckets.published.length,
  }

  const tryPick = (bucket: "scheduled" | "newPublished" | "published"): boolean => {
    if (remaining[bucket] <= 0) return false
    const bucketSize = buckets[bucket].length
    for (let attempts = 0; attempts < bucketSize; attempts++) {
      const candidate = takeFrom[bucket]()
      if (!candidate) return false
      if (!usedIds.has(candidate.id)) {
        usedIds.add(candidate.id)
        remaining[bucket] -= 1
        result.push(candidate)
        return true
      }
    }
    remaining[bucket] = 0
    return false
  }

  const pickWithFallback = (
    order: Array<"scheduled" | "newPublished" | "published">
  ): boolean => {
    for (const bucket of order) {
      if (tryPick(bucket)) return true
    }
    return false
  }

  const hasScheduled = buckets.scheduled.length > 0
  const hasNew = buckets.newPublished.length > 0

  // Compose in 3-card pages (visible slider window = 3) so every visible page has a balanced mix
  const pages = Math.ceil(maxItems / 3)
  for (let page = 0; page < pages && result.length < maxItems; page++) {
    if (hasScheduled) {
      // Slot 1: Scheduled (Coming Soon)
      pickWithFallback(["scheduled", "newPublished", "published"])
      if (result.length >= maxItems) break

      // Slot 2: NEW published (if any) or published catalog
      pickWithFallback(["newPublished", "published", "scheduled"])
      if (result.length >= maxItems) break

      // Slot 3: Published catalog (or remaining NEW/scheduled)
      pickWithFallback(["published", "newPublished", "scheduled"])
    } else if (hasNew) {
      // Slot 1: NEW-badged published performer
      pickWithFallback(["newPublished", "published"])
      if (result.length >= maxItems) break

      // Slot 2 & 3: Published catalog
      pickWithFallback(["published", "newPublished"])
      if (result.length >= maxItems) break

      pickWithFallback(["published", "newPublished"])
    } else {
      for (let slot = 0; slot < 3 && result.length < maxItems; slot++) {
        pickWithFallback(["published"])
      }
    }
  }

  return result
}

export function buildDeterministicPerformerMix(
  buckets: MegamenuPerformerMixBuckets
): MegamenuPerformer[] {
  let sIdx = 0
  let nIdx = 0
  let pIdx = 0
  return composePerformerMix(buckets, {
    scheduled: () => buckets.scheduled[sIdx++],
    newPublished: () => buckets.newPublished[nIdx++],
    published: () => buckets.published[pIdx++],
  })
}

function parseMs(value?: string | Date | null): number | null {
  if (!value) return null
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime()
  return Number.isNaN(ms) ? null : ms
}

export interface AutoPerformerResolutionInput {
  publishedPerformers: MegamenuPerformer[]
  hasUpcomingScheduledPerformer: boolean
  latestRecentVideoPerformerId?: string | null
  rule: MegamenuPerformerFreshnessRule
  nowMs?: number
}

export interface AutoPerformerResolutionResult {
  mode: "pinned" | "random"
  pinnedPerformer: MegamenuPerformer | null
  pinnedUntilMs: number | null
  reason: "recent_performer" | "until_next_scheduled" | "recent_video" | "random_pool"
  pool: MegamenuPerformer[]
}

/**
 * Pure resolver used by both SSR header hydration and Admin live preview.
 * Only considers published performers (never Coming Soon) and never treats
 * legacy performers with `releasedAt = null` as "recently launched".
 */
export function resolveAutoMegamenuPerformer({
  publishedPerformers,
  hasUpcomingScheduledPerformer,
  latestRecentVideoPerformerId,
  rule,
  nowMs = Date.now(),
}: AutoPerformerResolutionInput): AutoPerformerResolutionResult {
  const eligible = publishedPerformers.filter((p) => !p.comingSoon)

  if (eligible.length === 0) {
    return {
      mode: "random",
      pinnedPerformer: null,
      pinnedUntilMs: null,
      reason: "random_pool",
      pool: [],
    }
  }

  if (rule === "ALWAYS_RANDOM") {
    return {
      mode: "random",
      pinnedPerformer: null,
      pinnedUntilMs: null,
      reason: "random_pool",
      pool: eligible,
    }
  }

  // Find the most recently released published performer with an explicit releasedAt in the past
  let latestReleased: { performer: MegamenuPerformer; releasedMs: number } | null = null
  for (const performer of eligible) {
    const releasedMs = parseMs(performer.releasedAt)
    if (releasedMs === null || releasedMs > nowMs) continue
    if (!latestReleased || releasedMs > latestReleased.releasedMs) {
      latestReleased = { performer, releasedMs }
    }
  }

  if (rule === "DAYS_3" || rule === "DAYS_7" || rule === "DAYS_14") {
    const days = rule === "DAYS_3" ? 3 : rule === "DAYS_7" ? 7 : 14
    const windowMs = days * DAY_MS

    if (latestReleased && nowMs - latestReleased.releasedMs <= windowMs) {
      return {
        mode: "pinned",
        pinnedPerformer: latestReleased.performer,
        pinnedUntilMs: latestReleased.releasedMs + windowMs,
        reason: "recent_performer",
        pool: [],
      }
    }

    return {
      mode: "random",
      pinnedPerformer: null,
      pinnedUntilMs: null,
      reason: "random_pool",
      pool: eligible,
    }
  }

  if (rule === "UNTIL_NEXT_SCHEDULED") {
    if (latestReleased) {
      if (hasUpcomingScheduledPerformer) {
        return {
          mode: "pinned",
          pinnedPerformer: latestReleased.performer,
          pinnedUntilMs: null,
          reason: "until_next_scheduled",
          pool: [],
        }
      }

      const fallbackWindowMs = SCHEDULED_FALLBACK_DAYS * DAY_MS
      if (nowMs - latestReleased.releasedMs <= fallbackWindowMs) {
        return {
          mode: "pinned",
          pinnedPerformer: latestReleased.performer,
          pinnedUntilMs: latestReleased.releasedMs + fallbackWindowMs,
          reason: "recent_performer",
          pool: [],
        }
      }
    }

    return {
      mode: "random",
      pinnedPerformer: null,
      pinnedUntilMs: null,
      reason: "random_pool",
      pool: eligible,
    }
  }

  // rule === "LATEST_VIDEO_3D"
  const videoWindowMs = 3 * DAY_MS
  if (latestReleased && nowMs - latestReleased.releasedMs <= videoWindowMs) {
    return {
      mode: "pinned",
      pinnedPerformer: latestReleased.performer,
      pinnedUntilMs: latestReleased.releasedMs + videoWindowMs,
      reason: "recent_performer",
      pool: [],
    }
  }

  if (latestRecentVideoPerformerId) {
    const videoStar = eligible.find((p) => p.id === latestRecentVideoPerformerId)
    if (videoStar) {
      return {
        mode: "pinned",
        pinnedPerformer: videoStar,
        pinnedUntilMs: null,
        reason: "recent_video",
        pool: [],
      }
    }
  }

  return {
    mode: "random",
    pinnedPerformer: null,
    pinnedUntilMs: null,
    reason: "random_pool",
    pool: eligible,
  }
}
