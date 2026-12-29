export const UPCOMING_PRODUCT_PREVIEW_DAYS_DEFAULT = 10
export const NEW_PRODUCT_WINDOW_DAYS = 14
export const NEW_PRODUCT_WINDOW_MS = NEW_PRODUCT_WINDOW_DAYS * 24 * 60 * 60 * 1000

export type EffectiveProductStatus = "DRAFT" | "SCHEDULED" | "ACTIVE" | "ARCHIVED"

export interface ProductReleaseSchedule {
  scheduled: boolean
  releaseDate: string | null
  publishedAt?: string | null
  previewWindowDays?: number
}

export interface ProductScheduleFields {
  status?: string | null
  metadata?: unknown
  createdAt?: string | Date | null
}

function toMs(value?: string | Date | null): number | null {
  if (!value) return null
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime()
  return Number.isNaN(ms) ? null : ms
}

export function getProductReleaseSchedule(
  metadata: unknown
): ProductReleaseSchedule | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return null
  }
  const meta = metadata as Record<string, unknown>
  const raw = meta.releaseSchedule
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null
  }
  const obj = raw as Record<string, unknown>
  const releaseDate =
    typeof obj.releaseDate === "string" && obj.releaseDate.trim()
      ? obj.releaseDate.trim()
      : null
  const publishedAt =
    typeof obj.publishedAt === "string" && obj.publishedAt.trim()
      ? obj.publishedAt.trim()
      : null
  const rawDays = Number(obj.previewWindowDays)
  const previewWindowDays =
    Number.isFinite(rawDays) && rawDays >= 0 && rawDays <= 365
      ? Math.round(rawDays)
      : UPCOMING_PRODUCT_PREVIEW_DAYS_DEFAULT

  return {
    scheduled: Boolean(obj.scheduled) && Boolean(releaseDate),
    releaseDate,
    publishedAt,
    previewWindowDays,
  }
}

export function sanitizeProductReleaseSchedule(
  raw: unknown
): ProductReleaseSchedule | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null
  const obj = raw as Record<string, unknown>

  const parseIso = (val: unknown): string | null => {
    if (typeof val !== "string" || !val.trim()) return null
    const d = new Date(val.trim())
    return Number.isNaN(d.getTime()) ? null : d.toISOString()
  }

  const releaseDate = parseIso(obj.releaseDate)
  const publishedAt = parseIso(obj.publishedAt)
  const rawDays = Number(obj.previewWindowDays)
  const previewWindowDays =
    Number.isFinite(rawDays) && rawDays >= 0 && rawDays <= 365
      ? Math.round(rawDays)
      : UPCOMING_PRODUCT_PREVIEW_DAYS_DEFAULT

  const scheduled = Boolean(obj.scheduled) && Boolean(releaseDate)

  if (!scheduled && !releaseDate && !publishedAt) {
    return null
  }

  return {
    scheduled,
    releaseDate,
    ...(publishedAt ? { publishedAt } : {}),
    previewWindowDays,
  }
}

/**
 * Returns true when a product is scheduled (locked) for a future release date.
 */
export function isProductScheduled(
  product: ProductScheduleFields,
  nowMs: number = Date.now()
): boolean {
  if (product.status === "ARCHIVED" || product.status === "ACTIVE") return false
  const schedule = getProductReleaseSchedule(product.metadata)
  if (!schedule || !schedule.scheduled) return false
  const targetMs = toMs(schedule.releaseDate)
  if (targetMs === null) return false
  return targetMs > nowMs
}

/**
 * Returns true when a scheduled product is past its release date and ready to be auto-activated.
 */
export function isProductDueForRelease(
  product: ProductScheduleFields,
  nowMs: number = Date.now()
): boolean {
  if (product.status !== "DRAFT") return false
  const schedule = getProductReleaseSchedule(product.metadata)
  if (!schedule || !schedule.scheduled) return false
  const targetMs = toMs(schedule.releaseDate)
  if (targetMs === null) return false
  return targetMs <= nowMs
}

/**
 * Returns true when a scheduled product falls inside its public preview countdown window
 * (default: 10 days before releaseDate, matching VideoGrid behavior; 0 = always visible as upcoming).
 */
export function isProductInUpcomingPool(
  product: ProductScheduleFields,
  nowMs: number = Date.now()
): boolean {
  if (!isProductScheduled(product, nowMs)) return false
  const schedule = getProductReleaseSchedule(product.metadata)
  if (!schedule || !schedule.releaseDate) return false
  const targetMs = toMs(schedule.releaseDate)
  if (targetMs === null) return false
  const windowDays = schedule.previewWindowDays ?? UPCOMING_PRODUCT_PREVIEW_DAYS_DEFAULT
  if (windowDays <= 0) return true
  const windowMs = windowDays * 24 * 60 * 60 * 1000
  return targetMs > nowMs && targetMs <= nowMs + windowMs
}

/**
 * Effective user-facing status for admin tables and editors.
 */
export function getEffectiveProductStatus(
  product: ProductScheduleFields,
  nowMs: number = Date.now()
): EffectiveProductStatus {
  if (product.status === "ARCHIVED") return "ARCHIVED"
  if (product.status === "ACTIVE") return "ACTIVE"
  if (isProductScheduled(product, nowMs)) return "SCHEDULED"
  return "DRAFT"
}

/**
 * Returns true when a product is ACTIVE and recently published/created.
 */
export function isProductNew(
  product: ProductScheduleFields,
  nowMs: number = Date.now()
): boolean {
  if (product.status && product.status !== "ACTIVE") return false
  if (isProductScheduled(product, nowMs)) return false

  const schedule = getProductReleaseSchedule(product.metadata)
  const referenceMs =
    toMs(schedule?.publishedAt) ??
    toMs(schedule?.releaseDate) ??
    toMs(product.createdAt)
  if (referenceMs === null) return false

  const elapsed = nowMs - referenceMs
  return elapsed >= 0 && elapsed <= NEW_PRODUCT_WINDOW_MS
}

export function getProductReleaseDateIso(product: ProductScheduleFields): string | null {
  const schedule = getProductReleaseSchedule(product.metadata)
  return schedule?.releaseDate ?? null
}
