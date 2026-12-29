export type ProductVideoOrientation = "vertical" | "horizontal" | "square" | "auto"

export interface ProductGalleryImageItem {
  id: string
  type: "image"
  url: string
}

export interface ProductGalleryVideoItem {
  id: string
  type: "video"
  source: "mux" | "url"
  muxPlaybackId?: string | null
  muxAssetId?: string | null
  muxUploadId?: string | null
  videoUrl?: string | null
  posterUrl?: string | null
  linkedVideoId?: string | null
  linkedVideoSlug?: string | null
  title?: string | null
  orientation: ProductVideoOrientation
  aspectRatio?: string | null
  duration?: number | null
}

export type ProductGalleryItem = ProductGalleryImageItem | ProductGalleryVideoItem

export interface ProductMetadataBlock {
  title: string
  description: string
}

export interface ProductMetadataShape {
  customSectionTitle?: string
  blocks?: ProductMetadataBlock[]
  galleryMedia?: ProductGalleryItem[]
  [key: string]: unknown
}

const VALID_ORIENTATIONS: ReadonlySet<string> = new Set([
  "vertical",
  "horizontal",
  "square",
  "auto",
])

const SAFE_MUX_ID_REGEX = /^[A-Za-z0-9_-]{6,128}$/

export function isSafeMediaUrl(value: unknown): value is string {
  if (typeof value !== "string") return false
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > 2048) return false
  if (trimmed.startsWith("/")) return !trimmed.startsWith("//")
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === "https:" || parsed.protocol === "http:"
  } catch {
    return false
  }
}

export function isSafeMuxId(value: unknown): value is string {
  return typeof value === "string" && SAFE_MUX_ID_REGEX.test(value.trim())
}

/**
 * Infers vertical / horizontal / square orientation from a Mux aspect ratio string (e.g. "9:16", "16:9", "4:5").
 */
export function detectOrientationFromAspectRatio(
  aspectRatio?: string | null
): ProductVideoOrientation {
  if (!aspectRatio || typeof aspectRatio !== "string") return "auto"
  const parts = aspectRatio.split(":").map((part) => Number(part.trim()))
  if (parts.length !== 2 || !Number.isFinite(parts[0]) || !Number.isFinite(parts[1]) || parts[0] <= 0 || parts[1] <= 0) {
    return "auto"
  }
  const ratio = parts[0] / parts[1]
  if (ratio < 0.9) return "vertical"
  if (ratio > 1.1) return "horizontal"
  return "square"
}

export function formatVideoDuration(seconds?: number | null): string | null {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds <= 0) {
    return null
  }
  const total = Math.round(seconds)
  const mins = Math.floor(total / 60)
  const secs = total % 60
  return `${mins}:${secs.toString().padStart(2, "0")}`
}

function makeItemId(prefix: string, index: number): string {
  return `${prefix}-${index}-${Math.random().toString(36).slice(2, 8)}`
}

export function sanitizeGalleryMedia(raw: unknown): ProductGalleryItem[] {
  if (!Array.isArray(raw)) return []

  const result: ProductGalleryItem[] = []
  const seenImageUrls = new Set<string>()

  raw.slice(0, 30).forEach((entry, index) => {
    if (!entry || typeof entry !== "object") return
    const item = entry as Record<string, unknown>

    if (item.type === "image") {
      if (!isSafeMediaUrl(item.url)) return
      const cleanUrl = item.url.trim()
      if (seenImageUrls.has(cleanUrl)) return
      seenImageUrls.add(cleanUrl)
      result.push({
        id: typeof item.id === "string" && item.id.trim() ? item.id.trim().slice(0, 80) : `img-${index}`,
        type: "image",
        url: cleanUrl,
      })
      return
    }

    if (item.type === "video") {
      const muxPlaybackId = isSafeMuxId(item.muxPlaybackId) ? item.muxPlaybackId.trim() : null
      const muxAssetId = isSafeMuxId(item.muxAssetId) ? item.muxAssetId.trim() : null
      const muxUploadId = isSafeMuxId(item.muxUploadId) ? item.muxUploadId.trim() : null
      const videoUrl = isSafeMediaUrl(item.videoUrl) ? item.videoUrl.trim() : null
      const posterUrl = isSafeMediaUrl(item.posterUrl) ? item.posterUrl.trim() : null

      const source: "mux" | "url" =
        item.source === "url"
          ? "url"
          : item.source === "mux"
          ? "mux"
          : !muxPlaybackId && !muxAssetId && !muxUploadId && videoUrl
          ? "url"
          : "mux"

      if (source === "mux" && !muxPlaybackId && !muxAssetId && !muxUploadId) return
      if (source === "url" && !videoUrl) return

      const rawOrientation = typeof item.orientation === "string" ? item.orientation : ""
      const aspectRatio =
        typeof item.aspectRatio === "string" && /^\d{1,4}:\d{1,4}$/.test(item.aspectRatio.trim())
          ? item.aspectRatio.trim()
          : null

      const orientation: ProductVideoOrientation =
        VALID_ORIENTATIONS.has(rawOrientation) && rawOrientation !== "auto"
          ? (rawOrientation as ProductVideoOrientation)
          : detectOrientationFromAspectRatio(aspectRatio)

      const duration =
        typeof item.duration === "number" && Number.isFinite(item.duration) && item.duration > 0
          ? Math.round(item.duration)
          : null

      result.push({
        id: typeof item.id === "string" && item.id.trim() ? item.id.trim().slice(0, 80) : `vid-${index}`,
        type: "video",
        source,
        muxPlaybackId,
        muxAssetId,
        muxUploadId,
        videoUrl,
        posterUrl,
        linkedVideoId:
          typeof item.linkedVideoId === "string" && item.linkedVideoId.trim()
            ? item.linkedVideoId.trim().slice(0, 64)
            : null,
        linkedVideoSlug:
          typeof item.linkedVideoSlug === "string" && item.linkedVideoSlug.trim()
            ? item.linkedVideoSlug.trim().slice(0, 128)
            : null,
        title:
          typeof item.title === "string" && item.title.trim()
            ? item.title.trim().slice(0, 160)
            : null,
        orientation,
        aspectRatio,
        duration,
      })
    }
  })

  return result
}

/**
 * Resolves the unified product gallery (images + videos) from Product.images and Product.metadata.
 * Backward compatible with products that only have Product.images.
 */
export function resolveProductGallery(
  images: string[] | null | undefined,
  metadata: unknown
): ProductGalleryItem[] {
  const safeImages = Array.isArray(images)
    ? images.filter((img): img is string => isSafeMediaUrl(img)).map((img) => img.trim())
    : []

  const metaObj =
    metadata && typeof metadata === "object" && !Array.isArray(metadata)
      ? (metadata as ProductMetadataShape)
      : null

  const savedGallery = sanitizeGalleryMedia(metaObj?.galleryMedia)

  if (savedGallery.length === 0) {
    return safeImages.map((url, idx) => ({
      id: `img-${idx}`,
      type: "image" as const,
      url,
    }))
  }

  // Ensure any image in Product.images not represented in savedGallery is preserved
  const existingImageUrls = new Set(
    savedGallery
      .filter((item): item is ProductGalleryImageItem => item.type === "image")
      .map((item) => item.url)
  )

  const missingImages: ProductGalleryImageItem[] = safeImages
    .filter((url) => !existingImageUrls.has(url))
    .map((url, idx) => ({
      id: makeItemId("img-sync", idx),
      type: "image" as const,
      url,
    }))

  return [...savedGallery, ...missingImages]
}

export function extractProductImages(gallery: ProductGalleryItem[]): string[] {
  return gallery
    .filter((item): item is ProductGalleryImageItem => item.type === "image")
    .map((item) => item.url)
}

export function hasProductGalleryVideos(gallery: ProductGalleryItem[]): boolean {
  return gallery.some((item) => item.type === "video")
}

/**
 * Sanitizes incoming Product.metadata on the server while preserving custom content blocks and galleryMedia.
 */
export function sanitizeProductMetadata(raw: unknown): ProductMetadataShape | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null
  }
  const obj = raw as Record<string, unknown>
  const out: ProductMetadataShape = {}

  if (typeof obj.customSectionTitle === "string" && obj.customSectionTitle.trim()) {
    out.customSectionTitle = obj.customSectionTitle.trim().slice(0, 200)
  }

  if (Array.isArray(obj.blocks)) {
    const cleanBlocks = obj.blocks
      .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === "object"))
      .map((b) => ({
        title: typeof b.title === "string" ? b.title.trim().slice(0, 200) : "",
        description: typeof b.description === "string" ? b.description.trim().slice(0, 4000) : "",
      }))
      .filter((b) => b.title.length > 0 || b.description.length > 0)

    if (cleanBlocks.length > 0) {
      out.blocks = cleanBlocks
    }
  }

  if (Array.isArray(obj.galleryMedia)) {
    const cleanGallery = sanitizeGalleryMedia(obj.galleryMedia)
    if (cleanGallery.length > 0) {
      out.galleryMedia = cleanGallery
    }
  }

  if (obj.releaseSchedule && typeof obj.releaseSchedule === "object" && !Array.isArray(obj.releaseSchedule)) {
    const rs = obj.releaseSchedule as Record<string, unknown>
    const parseIso = (val: unknown): string | null => {
      if (typeof val !== "string" || !val.trim()) return null
      const d = new Date(val.trim())
      return Number.isNaN(d.getTime()) ? null : d.toISOString()
    }
    const releaseDate = parseIso(rs.releaseDate)
    const publishedAt = parseIso(rs.publishedAt)
    const rawDays = Number(rs.previewWindowDays)
    const previewWindowDays =
      Number.isFinite(rawDays) && rawDays >= 0 && rawDays <= 365
        ? Math.round(rawDays)
        : 10
    const scheduled = Boolean(rs.scheduled) && Boolean(releaseDate)
    if (scheduled || releaseDate || publishedAt) {
      out.releaseSchedule = {
        scheduled,
        releaseDate,
        ...(publishedAt ? { publishedAt } : {}),
        previewWindowDays,
      }
    }
  }

  // Preserve digital calendar metadata fields if present
  for (const key of [
    "isDigital",
    "digitalType",
    "calendarCampaignYear",
    "calendarEditionId",
    "calendarMode",
    "calendarPerformerId",
  ]) {
    if (obj[key] !== undefined) {
      out[key] = obj[key]
    }
  }

  return Object.keys(out).length > 0 ? out : null
}
