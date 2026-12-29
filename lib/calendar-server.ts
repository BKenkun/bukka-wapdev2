import { createHash, createHmac, timingSafeEqual } from "crypto"
import {
  S3Client,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3"
import { getSignedUrl } from "@aws-sdk/s3-request-presigner"
import { prisma } from "@/lib/prisma"
import {
  DEFAULT_CALENDAR_CAMPAIGN_CONFIG,
  computeCalendarUnitPrice,
  isCampaignCurrentlyActive,
  isSafeCalendarImageUrl,
  sanitizeCalendarCampaignConfig,
  type CalendarCampaignConfig,
  type CalendarMode,
  type CalendarOfficialEdition,
  type CalendarOrderSelection,
  type CalendarPerformerPool,
  type CalendarPhotoCandidate,
  type CalendarSlotItem,
} from "./calendar-config"
import {
  DEFAULT_CALENDAR_SITE_THEME,
  isHexLight,
  normalizeHexColor,
  type CalendarSiteTheme,
} from "./calendar-theme"

export const CALENDAR_CAMPAIGN_SETTINGS_KEY = "digital_calendar_campaign"
const CALENDAR_DRAFT_KEY_PREFIX = "calendar_draft:"

function getSigningSecret(): string {
  return (
    process.env.CALENDAR_DOWNLOAD_SECRET ||
    process.env.AUTH_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    "bukkakery-calendar-fallback-secret"
  )
}

let cachedR2: { client: S3Client; bucket: string; endpoint: string } | null = null

function getR2Client(): { client: S3Client; bucket: string } | null {
  const endpoint = process.env.R2_ENDPOINT
  const accessKeyId = process.env.R2_ACCESS_KEY_ID
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY
  if (!endpoint || !accessKeyId || !secretAccessKey) {
    return null
  }
  const bucket = process.env.R2_BUCKET || "bukkakery"
  if (cachedR2 && cachedR2.endpoint === endpoint && cachedR2.bucket === bucket) {
    return cachedR2
  }
  cachedR2 = {
    client: new S3Client({
      region: "auto",
      endpoint,
      credentials: { accessKeyId, secretAccessKey },
    }),
    bucket,
    endpoint,
  }
  return cachedR2
}

export function isR2Configured(): boolean {
  return getR2Client() !== null
}

/**
 * If an image URL belongs to our configured R2 public domain, reads it directly
 * from R2 via the S3 API (faster and avoids extra public CDN roundtrips on EC2).
 */
export async function getR2ObjectBufferByPublicUrl(url: string): Promise<Buffer | null> {
  const r2 = getR2Client()
  const publicBase = (process.env.R2_PUBLIC_URL || "").trim().replace(/\/$/, "")
  if (!r2 || !publicBase || !url.startsWith(publicBase + "/")) {
    return null
  }
  const rawKey = url.slice(publicBase.length + 1).split("?")[0]
  if (!rawKey) return null
  try {
    const key = decodeURIComponent(rawKey)
    const res = await r2.client.send(
      new GetObjectCommand({
        Bucket: r2.bucket,
        Key: key,
      })
    )
    if (!res.Body) return null
    const bytes = await res.Body.transformToByteArray()
    return Buffer.from(bytes)
  } catch {
    return null
  }
}

export async function hasPrivateCalendarPdf(key: string): Promise<boolean> {
  const r2 = getR2Client()
  if (!r2 || !key) return false
  try {
    await r2.client.send(
      new HeadObjectCommand({
        Bucket: r2.bucket,
        Key: key,
      })
    )
    return true
  } catch {
    return false
  }
}

export async function getPrivateCalendarPdf(key: string): Promise<Buffer | null> {
  const r2 = getR2Client()
  if (!r2 || !key) return null
  try {
    const res = await r2.client.send(
      new GetObjectCommand({
        Bucket: r2.bucket,
        Key: key,
      })
    )
    if (!res.Body) return null
    const bytes = await res.Body.transformToByteArray()
    return Buffer.from(bytes)
  } catch {
    return null
  }
}

export async function putPrivateCalendarPdf(key: string, pdfBuffer: Buffer): Promise<boolean> {
  const r2 = getR2Client()
  if (!r2 || !key) return false
  try {
    await r2.client.send(
      new PutObjectCommand({
        Bucket: r2.bucket,
        Key: key,
        Body: pdfBuffer,
        ContentType: "application/pdf",
        CacheControl: "private, max-age=31536000, immutable",
      })
    )
    return true
  } catch (err) {
    console.error("[Calendar] Failed caching PDF to R2:", err)
    return false
  }
}

/**
 * Generates a short-lived signed R2 download URL so cached PDFs stream directly
 * from Cloudflare R2 to the user without consuming Node.js RAM or bandwidth.
 */
export async function getSignedPrivateCalendarPdfUrl(
  key: string,
  filename: string,
  expiresInSeconds = 120
): Promise<string | null> {
  const r2 = getR2Client()
  if (!r2 || !key) return null
  try {
    const safeFilename = filename.replace(/[^a-zA-Z0-9._-]/g, "-")
    const command = new GetObjectCommand({
      Bucket: r2.bucket,
      Key: key,
      ResponseContentType: "application/pdf",
      ResponseContentDisposition: `attachment; filename="${safeFilename}"`,
    })
    return await getSignedUrl(r2.client, command, { expiresIn: expiresInSeconds })
  } catch (err) {
    console.warn("[Calendar] Failed creating signed R2 download URL:", err)
    return null
  }
}

/**
 * Computes the R2 cache key for a calendar order item:
 * - Official/performer editions WITHOUT a personal dedication share a deterministic
 *   content-addressed key across buyers (generated once, instant for every next buyer).
 * - Custom calendars or items with a dedication use a per-order-item key.
 */
export function computeCalendarPdfCacheKey(params: {
  selection: CalendarOrderSelection
  siteTheme: CalendarSiteTheme
  orderId: string
  itemId: string
}): { key: string; isShared: boolean } {
  const { selection, siteTheme, orderId, itemId } = params
  const hasDedication = Boolean(selection.dedication && selection.dedication.trim())
  const isShareable = selection.mode !== "custom" && !hasDedication

  if (isShareable) {
    const fingerprint = JSON.stringify({
      v: 3,
      year: selection.year,
      mode: selection.mode,
      editionId: selection.editionId,
      editionTitle: selection.editionTitle,
      orientation: selection.orientation,
      theme: selection.theme,
      language: selection.language,
      weekStart: selection.weekStart,
      slots: selection.slots.map((s) => [s.slot, s.imageUrl, s.performerName || ""]),
      brandName: siteTheme.brandName,
      brandColor: siteTheme.brandColor,
      backgroundColor: siteTheme.backgroundColor,
      surfaceBg: siteTheme.surfaceBg,
      fontFamily: siteTheme.fontFamily,
    })
    const hash = createHash("sha256").update(fingerprint).digest("hex").slice(0, 28)
    return { key: `private-calendars/v3/shared/${hash}.pdf`, isShared: true }
  }

  return {
    key: `private-calendars/v3/orders/${orderId}/${itemId}.pdf`,
    isShared: false,
  }
}

export function signCalendarDownloadToken(orderId: string, itemId: string): string {
  const payload = `${orderId}:${itemId}`
  return createHmac("sha256", getSigningSecret()).update(payload).digest("hex")
}

export function verifyCalendarDownloadToken(
  token: string | null | undefined,
  orderId: string,
  itemId: string
): boolean {
  if (!token || typeof token !== "string") return false
  const expected = signCalendarDownloadToken(orderId, itemId)
  const a = Buffer.from(token.trim())
  const b = Buffer.from(expected)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

export async function getCalendarCampaignConfig(): Promise<CalendarCampaignConfig> {
  try {
    const setting = await prisma.siteSettings.findUnique({
      where: { key: CALENDAR_CAMPAIGN_SETTINGS_KEY },
    })
    if (!setting?.value) {
      return { ...DEFAULT_CALENDAR_CAMPAIGN_CONFIG }
    }
    return sanitizeCalendarCampaignConfig(setting.value)
  } catch (err) {
    console.error("[Calendar] Error reading campaign config:", err)
    return { ...DEFAULT_CALENDAR_CAMPAIGN_CONFIG }
  }
}

export async function saveCalendarCampaignConfig(
  rawConfig: CalendarCampaignConfig,
  options?: { syncProducts?: boolean }
): Promise<CalendarCampaignConfig> {
  const sanitized = sanitizeCalendarCampaignConfig({
    ...rawConfig,
    updatedAt: new Date().toISOString(),
  })

  let finalConfig = sanitized
  if (options?.syncProducts !== false) {
    finalConfig = await syncCalendarShopProducts(sanitized)
  }

  await prisma.siteSettings.upsert({
    where: { key: CALENDAR_CAMPAIGN_SETTINGS_KEY },
    create: {
      key: CALENDAR_CAMPAIGN_SETTINGS_KEY,
      value: finalConfig as unknown as object,
    },
    update: {
      value: finalConfig as unknown as object,
    },
  })

  return finalConfig
}

export interface CalendarPhotoPoolResult {
  curatedPhotos: CalendarPhotoCandidate[]
  performers: CalendarPerformerPool[]
  allPhotos: CalendarPhotoCandidate[]
  photoMap: Map<string, CalendarPhotoCandidate>
}

export async function getCalendarPhotoPool(
  config: CalendarCampaignConfig,
  options?: { includeExcluded?: boolean }
): Promise<CalendarPhotoPoolResult> {
  const excludedPerformers = new Set(options?.includeExcluded ? [] : config.excludedPerformerIds)
  const excludedPhotos = new Set(options?.includeExcluded ? [] : config.excludedPhotoIds)
  const curatedSet = new Set(config.curatedPhotoIds)

  const performersRaw = await prisma.performer.findMany({
    where: {
      comingSoon: false,
    },
    orderBy: [{ verified: "desc" }, { videoCount: "desc" }, { name: "asc" }],
    select: {
      id: true,
      slug: true,
      name: true,
      profileImage: true,
      coverImage: true,
      galleryImages: true,
      PerformerPhoto: {
        orderBy: [{ order: "asc" }, { createdAt: "desc" }],
        select: {
          id: true,
          imageUrl: true,
          caption: true,
        },
      },
    },
  })

  const performers: CalendarPerformerPool[] = []
  const allPhotos: CalendarPhotoCandidate[] = []
  const photoMap = new Map<string, CalendarPhotoCandidate>()

  for (const performer of performersRaw) {
    if (excludedPerformers.has(performer.id)) continue

    const seenUrls = new Set<string>()
    const photos: CalendarPhotoCandidate[] = []

    const pushPhoto = (id: string, imageUrl: string | null | undefined, caption: string | null) => {
      if (!isSafeCalendarImageUrl(imageUrl)) return
      const cleanUrl = imageUrl.trim()
      if (seenUrls.has(cleanUrl)) return
      if (excludedPhotos.has(id)) return
      seenUrls.add(cleanUrl)
      const candidate: CalendarPhotoCandidate = {
        id,
        imageUrl: cleanUrl,
        caption,
        performerId: performer.id,
        performerName: performer.name,
        performerSlug: performer.slug,
        isCurated: curatedSet.has(id),
      }
      photos.push(candidate)
      allPhotos.push(candidate)
      photoMap.set(id, candidate)
    }

    for (const p of performer.PerformerPhoto) {
      pushPhoto(p.id, p.imageUrl, p.caption)
    }

    // Include performer galleryImages / cover / profile as fallback candidates if not already in PerformerPhoto
    if (Array.isArray(performer.galleryImages)) {
      performer.galleryImages.forEach((url, idx) => {
        pushPhoto(`gal-${performer.id}-${idx}`, url, null)
      })
    }
    if (performer.coverImage) {
      pushPhoto(`cov-${performer.id}`, performer.coverImage, null)
    }
    if (performer.profileImage) {
      pushPhoto(`prf-${performer.id}`, performer.profileImage, null)
    }

    if (photos.length > 0) {
      performers.push({
        id: performer.id,
        slug: performer.slug,
        name: performer.name,
        profileImage: performer.profileImage || photos[0]?.imageUrl || null,
        photoCount: photos.length,
        photos,
      })
    }
  }

  // Preserve admin curated ordering
  const curatedPhotos: CalendarPhotoCandidate[] = []
  for (const id of config.curatedPhotoIds) {
    const found = photoMap.get(id)
    if (found) curatedPhotos.push(found)
  }

  // If admin hasn't curated any photos yet, surface a balanced default curated selection (1–2 photos per performer)
  if (curatedPhotos.length === 0 && performers.length > 0) {
    for (let round = 0; round < 3 && curatedPhotos.length < 36; round++) {
      for (const perf of performers) {
        if (perf.photos[round]) {
          curatedPhotos.push(perf.photos[round])
          if (curatedPhotos.length >= 36) break
        }
      }
    }
  }

  return {
    curatedPhotos,
    performers,
    allPhotos,
    photoMap,
  }
}

/**
 * Generates 13 balanced slots (0 = Cover, 1..12 = Jan..Dec) for an All-Stars multi-performer edition.
 */
export function buildAllStarsSlots(pool: CalendarPhotoPoolResult): CalendarSlotItem[] {
  const candidates: CalendarPhotoCandidate[] = []
  const usedIds = new Set<string>()

  // Pick 1 primary photo from distinct performers first
  for (const perf of pool.performers) {
    if (perf.photos[0] && !usedIds.has(perf.photos[0].id)) {
      candidates.push(perf.photos[0])
      usedIds.add(perf.photos[0].id)
      if (candidates.length >= 13) break
    }
  }

  // Fill remaining slots from curatedPhotos then allPhotos
  for (const source of [pool.curatedPhotos, pool.allPhotos]) {
    for (const photo of source) {
      if (candidates.length >= 13) break
      if (!usedIds.has(photo.id)) {
        candidates.push(photo)
        usedIds.add(photo.id)
      }
    }
  }

  if (candidates.length === 0) return []

  const slots: CalendarSlotItem[] = []
  for (let slot = 0; slot <= 12; slot++) {
    const p = candidates[slot % candidates.length]
    slots.push({
      slot,
      photoId: p.id,
      imageUrl: p.imageUrl,
      performerId: p.performerId,
      performerName: p.performerName,
      caption: p.caption,
    })
  }
  return slots
}

/**
 * Generates 13 slots (0 = Cover, 1..12 = Jan..Dec) featuring one performer.
 */
export function buildPerformerSlots(performer: CalendarPerformerPool): CalendarSlotItem[] {
  if (!performer.photos.length) return []
  const slots: CalendarSlotItem[] = []
  for (let slot = 0; slot <= 12; slot++) {
    const p = performer.photos[slot % performer.photos.length]
    slots.push({
      slot,
      photoId: p.id,
      imageUrl: p.imageUrl,
      performerId: p.performerId,
      performerName: p.performerName,
      caption: p.caption,
    })
  }
  return slots
}

export function resolveEditionSlots(
  edition: CalendarOfficialEdition,
  pool: CalendarPhotoPoolResult
): CalendarSlotItem[] {
  if (edition.slots.length >= 13) {
    return edition.slots.slice(0, 13)
  }
  if (edition.mode === "performer" && edition.performerId) {
    const perf = pool.performers.find((p) => p.id === edition.performerId)
    if (perf) {
      const auto = buildPerformerSlots(perf)
      if (edition.slots.length === 0) return auto
      const overrideMap = new Map(edition.slots.map((s) => [s.slot, s]))
      return auto.map((s) => overrideMap.get(s.slot) || s)
    }
  }
  const autoAll = buildAllStarsSlots(pool)
  if (edition.slots.length === 0) return autoAll
  const overrideMap = new Map(edition.slots.map((s) => [s.slot, s]))
  return autoAll.map((s) => overrideMap.get(s.slot) || s)
}

/**
 * Synchronizes active campaign editions + custom calendar into real Product records in /shop
 * so they appear seamlessly in the store, favorites, search, cart, and checkout.
 */
export async function syncCalendarShopProducts(
  config: CalendarCampaignConfig
): Promise<CalendarCampaignConfig> {
  const active = isCampaignCurrentlyActive(config)
  const pool = await getCalendarPhotoPool(config)
  const fallbackCover =
    pool.curatedPhotos[0]?.imageUrl || pool.allPhotos[0]?.imageUrl || null

  // Ensure digital calendars ShopCategory exists
  const category = await prisma.shopCategory.upsert({
    where: { slug: config.shopCategorySlug || "calendarios-digitales" },
    create: {
      slug: config.shopCategorySlug || "calendarios-digitales",
      name: "Calendarios Digitales",
      description: "Ediciones digitales coleccionistas en PDF de alta resolución",
      imageUrl: fallbackCover,
      order: 0,
    },
    update: {
      ...(fallbackCover ? { imageUrl: fallbackCover } : {}),
    },
  })

  const syncedEditions: CalendarOfficialEdition[] = []

  // Sync each official edition to a real Product
  for (const edition of config.editions) {
    const pricing = computeCalendarUnitPrice(config, edition.mode, edition)
    const resolvedSlots = resolveEditionSlots(edition, pool)
    const images = Array.from(
      new Set(
        [
          edition.coverImageUrl,
          ...resolvedSlots.slice(0, 4).map((s) => s.imageUrl),
          fallbackCover,
        ].filter((u): u is string => Boolean(u && isSafeCalendarImageUrl(u)))
      )
    ).slice(0, 5)

    const productSlug = `calendario-${config.year}-${edition.slug}`.slice(0, 120)
    const targetStatus = active && edition.enabled ? "ACTIVE" : "DRAFT"

    const productData = {
      name: edition.title,
      description:
        edition.subtitle ||
        `Calendario Digital Editorial ${config.year} en PDF de alta resolución (14 páginas). Disponible en A4 Vertical o A4 Apaisado.`,
      price: pricing.total,
      trackInventory: false,
      stock: 999,
      weight: 0,
      images,
      status: targetStatus as "ACTIVE" | "DRAFT",
      metadata: {
        isDigital: true,
        digitalType: "PDF_CALENDAR",
        calendarYear: config.year,
        calendarMode: edition.mode,
        calendarEditionId: edition.id,
        performerId: edition.performerId || null,
        customSectionTitle: "Detalles de la Edición Digital",
        blocks: [
          {
            title: "Entrega instantánea en PDF",
            description:
              "14 páginas editoriales (Portada, Enero a Diciembre y Contraportada índice) optimizadas para pantalla e imprenta.",
          },
          {
            title: "Formato y acabado a medida",
            description:
              "Elige A4 Vertical Editorial o A4 Apaisado y acabado Noir Collector o Galería Marfil en el estudio.",
          },
        ],
      },
    }

    let productId = edition.productId || null
    if (productId) {
      const existingById = await prisma.product.findUnique({
        where: { id: productId },
        select: { id: true },
      })
      if (existingById) {
        await prisma.product.update({
          where: { id: productId },
          data: productData,
        })
      } else {
        productId = null
      }
    }

    if (!productId) {
      const existingBySlug = await prisma.product.findUnique({
        where: { slug: productSlug },
        select: { id: true },
      })
      if (existingBySlug) {
        await prisma.product.update({
          where: { id: existingBySlug.id },
          data: productData,
        })
        productId = existingBySlug.id
      } else {
        const created = await prisma.product.create({
          data: {
            slug: productSlug,
            productType: "SIMPLE",
            riskLevel: "LOW_RISK",
            ...productData,
            ProductToCategory: {
              create: { categoryId: category.id },
            },
          },
          select: { id: true },
        })
        productId = created.id
      }
    } else {
      await prisma.productToCategory
        .upsert({
          where: { productId_categoryId: { productId, categoryId: category.id } },
          create: { productId, categoryId: category.id },
          update: {},
        })
        .catch(() => {})
    }

    syncedEditions.push({
      ...edition,
      productId,
      coverImageUrl: edition.coverImageUrl || images[0] || null,
    })
  }

  // Sync the Custom Calendar product
  const customPricing = computeCalendarUnitPrice(config, "custom", null)
  const customSlug = `calendario-personalizado-${config.year}`
  const customImages = Array.from(
    new Set(
      [...pool.curatedPhotos.slice(0, 4).map((p) => p.imageUrl), fallbackCover].filter(
        (u): u is string => Boolean(u && isSafeCalendarImageUrl(u))
      )
    )
  ).slice(0, 4)

  const customProductData = {
    name: `Calendario Personalizado ${config.year} (PDF)`,
    description:
      config.campaignSubtitle ||
      `Crea tu propio calendario editorial ${config.year} eligiendo portada y tus 12 fotografías favoritas. Descarga digital inmediata en PDF A4 Vertical o Apaisado.`,
    price: customPricing.total,
    trackInventory: false,
    stock: 999,
    weight: 0,
    images: customImages,
    status: (active ? "ACTIVE" : "DRAFT") as "ACTIVE" | "DRAFT",
    metadata: {
      isDigital: true,
      digitalType: "PDF_CALENDAR",
      calendarYear: config.year,
      calendarMode: "custom",
      calendarEditionId: null,
      customSectionTitle: "Tu Edición Exclusiva",
      blocks: [
        {
          title: "13 láminas a tu elección",
          description:
            "Selecciona la portada y cada mes entre nuestra Selección Oficial o el archivo público de actrices.",
        },
        {
          title: "Dedicatoria y estilo editorial",
          description:
            "Añade una dedicatoria en portada, elige A4 Vertical u Horizontal y escoge entre acabado Noir o Galería Marfil.",
        },
      ],
    },
  }

  let customProductId = config.customProductId || null
  if (customProductId) {
    const existing = await prisma.product.findUnique({
      where: { id: customProductId },
      select: { id: true },
    })
    if (existing) {
      await prisma.product.update({
        where: { id: customProductId },
        data: customProductData,
      })
    } else {
      customProductId = null
    }
  }

  if (!customProductId) {
    const existingBySlug = await prisma.product.findUnique({
      where: { slug: customSlug },
      select: { id: true },
    })
    if (existingBySlug) {
      await prisma.product.update({
        where: { id: existingBySlug.id },
        data: customProductData,
      })
      customProductId = existingBySlug.id
    } else {
      const created = await prisma.product.create({
        data: {
          slug: customSlug,
          productType: "SIMPLE",
          riskLevel: "LOW_RISK",
          ...customProductData,
          ProductToCategory: {
            create: { categoryId: category.id },
          },
        },
        select: { id: true },
      })
      customProductId = created.id
    }
  } else {
    await prisma.productToCategory
      .upsert({
        where: { productId_categoryId: { productId: customProductId, categoryId: category.id } },
        create: { productId: customProductId, categoryId: category.id },
        update: {},
      })
      .catch(() => {})
  }

  return {
    ...config,
    editions: syncedEditions,
    customProductId,
  }
}

// ─── Cart Draft Store (keyed per user/session + productId in SiteSettings) ───

function buildDraftKey(ownerKey: string, productId: string): string {
  return `${CALENDAR_DRAFT_KEY_PREFIX}${ownerKey}:${productId}`
}

export async function saveCalendarCartDraft(
  ownerKey: string,
  productId: string,
  selection: CalendarOrderSelection
): Promise<void> {
  const key = buildDraftKey(ownerKey, productId)
  await prisma.siteSettings.upsert({
    where: { key },
    create: { key, value: selection as unknown as object },
    update: { value: selection as unknown as object },
  })
}

export async function getCalendarCartDraft(
  ownerKey: string,
  productId: string
): Promise<CalendarOrderSelection | null> {
  const key = buildDraftKey(ownerKey, productId)
  const record = await prisma.siteSettings.findUnique({ where: { key } })
  if (!record?.value) return null
  return record.value as unknown as CalendarOrderSelection
}

export async function getCalendarCartDraftsForOwner(
  ownerKey: string,
  productIds: string[]
): Promise<Map<string, CalendarOrderSelection>> {
  const map = new Map<string, CalendarOrderSelection>()
  if (!productIds.length) return map
  const keys = productIds.map((pid) => buildDraftKey(ownerKey, pid))
  const rows = await prisma.siteSettings.findMany({
    where: { key: { in: keys } },
  })
  const prefix = `${CALENDAR_DRAFT_KEY_PREFIX}${ownerKey}:`
  for (const row of rows) {
    const productId = row.key.slice(prefix.length)
    if (productId && row.value) {
      map.set(productId, row.value as unknown as CalendarOrderSelection)
    }
  }
  return map
}

export async function clearCalendarCartDraftsForOwner(
  ownerKey: string,
  productIds: string[]
): Promise<void> {
  if (!productIds.length) return
  const keys = productIds.map((pid) => buildDraftKey(ownerKey, pid))
  await prisma.siteSettings.deleteMany({
    where: { key: { in: keys } },
  })
}

/**
 * Ensures a digital calendar product always has a valid, server-verified CalendarOrderSelection
 * even if someone clicks "Add to Cart" directly from /shop without opening /calendar first.
 */
export async function resolveDefaultCalendarSelectionForProduct(
  productMetadata: unknown,
  config: CalendarCampaignConfig
): Promise<CalendarOrderSelection | null> {
  if (!productMetadata || typeof productMetadata !== "object") return null
  const meta = productMetadata as Record<string, unknown>
  if (meta.digitalType !== "PDF_CALENDAR") return null

  const pool = await getCalendarPhotoPool(config)
  const mode: CalendarMode =
    meta.calendarMode === "performer"
      ? "performer"
      : meta.calendarMode === "custom"
      ? "custom"
      : "curated"

  const edition =
    typeof meta.calendarEditionId === "string"
      ? config.editions.find((e) => e.id === meta.calendarEditionId) || null
      : null

  let slots: CalendarSlotItem[] = []
  if (edition) {
    slots = resolveEditionSlots(edition, pool)
  } else if (mode === "performer" && typeof meta.performerId === "string") {
    const perf = pool.performers.find((p) => p.id === meta.performerId)
    if (perf) slots = buildPerformerSlots(perf)
  }
  if (slots.length < 13) {
    slots = buildAllStarsSlots(pool)
  }
  if (slots.length === 0) return null

  const pricing = computeCalendarUnitPrice(config, mode, edition)

  return {
    kind: "PDF_CALENDAR",
    year: config.year,
    mode,
    editionId: edition?.id || null,
    editionTitle: edition?.title || config.campaignTitle,
    orientation: config.defaultOrientation,
    theme: config.defaultTheme,
    language: "es",
    weekStart: "monday",
    dedication: null,
    slots,
    unitPrice: pricing.total,
    basePrice: pricing.basePrice,
    customSupplement: pricing.customSupplement,
  }
}

export function isPdfCalendarProductMetadata(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return false
  const meta = metadata as Record<string, unknown>
  return meta.digitalType === "PDF_CALENDAR"
}

export function buildCalendarStudioUrlFromMeta(metadata: unknown): string | null {
  if (!isPdfCalendarProductMetadata(metadata)) return null
  const meta = metadata as Record<string, unknown>
  const params = new URLSearchParams()
  if (
    meta.calendarMode === "curated" ||
    meta.calendarMode === "performer" ||
    meta.calendarMode === "custom"
  ) {
    params.set("mode", meta.calendarMode)
  }
  if (typeof meta.calendarEditionId === "string" && meta.calendarEditionId.trim()) {
    params.set("edition", meta.calendarEditionId.trim())
  }
  if (typeof meta.performerId === "string" && meta.performerId.trim()) {
    params.set("performer", meta.performerId.trim())
  }
  const qs = params.toString()
  return qs ? `/calendar?${qs}` : "/calendar"
}

export interface ActiveCalendarShopCardData {
  id: string
  slug: string
  name: string
  price: number
  compareAtPrice: null
  images: string[]
  stock: number
  trackInventory: boolean
  productType: "SIMPLE"
  performers: { name: string; slug: string }[]
  category: string
  isNew: boolean
  calendarStudioUrl: string
  calendarBadgeLabel: string
  calendarYear: number
  calendarMode: "curated" | "performer" | "custom" | "campaign"
}

/**
 * Builds a storefront ProductCard item for the active Calendar campaign so /shop
 * always displays a live Calendar product card while the campaign is active
 * (even if synced catalog products haven't been saved or live on a later page).
 */
export async function getActiveCalendarShopCard(
  existingConfig?: CalendarCampaignConfig
): Promise<ActiveCalendarShopCardData | null> {
  const config = existingConfig ?? (await getCalendarCampaignConfig())
  if (!isCampaignCurrentlyActive(config)) return null

  const enabledEditions = config.editions.filter((ed) => ed.enabled)
  const editionPrices = enabledEditions.map(
    (ed) => computeCalendarUnitPrice(config, ed.mode, ed).total
  )
  const minPrice =
    editionPrices.length > 0 ? Math.min(config.basePrice, ...editionPrices) : config.basePrice

  const candidateCovers: string[] = []
  for (const ed of enabledEditions) {
    if (isSafeCalendarImageUrl(ed.coverImageUrl)) {
      candidateCovers.push(ed.coverImageUrl.trim())
    }
    for (const s of ed.slots) {
      if (isSafeCalendarImageUrl(s.imageUrl)) {
        candidateCovers.push(s.imageUrl.trim())
        break
      }
    }
    if (candidateCovers.length >= 2) break
  }

  if (candidateCovers.length === 0) {
    try {
      const pool = await getCalendarPhotoPool(config)
      const fallback =
        pool.curatedPhotos[0]?.imageUrl || pool.allPhotos[0]?.imageUrl || null
      if (fallback && isSafeCalendarImageUrl(fallback)) {
        candidateCovers.push(fallback.trim())
      }
    } catch {
      // ignore fallback pool errors
    }
  }

  return {
    id: config.customProductId || `calendar-campaign-${config.year}`,
    slug: `calendario-${config.year}`,
    name: config.campaignTitle || `Calendario Digital ${config.year}`,
    price: minPrice,
    compareAtPrice: null,
    images: Array.from(new Set(candidateCovers)).slice(0, 2),
    stock: 999,
    trackInventory: false,
    productType: "SIMPLE",
    performers: [],
    category: `PDF ${config.year}`,
    isNew: true,
    calendarStudioUrl: "/calendar",
    calendarBadgeLabel: `PDF ${config.year}`,
    calendarYear: config.year,
    calendarMode: "campaign",
  }
}

/**
 * Loads the live active site design theme & brand name from `SiteSettings`
 * so the Calendar Studio, live preview, and downloaded PDF match the site's current theme.
 */
export async function getCalendarSiteTheme(): Promise<CalendarSiteTheme> {
  try {
    const rows = await prisma.siteSettings.findMany({
      where: {
        key: { in: ["design_theme", "general_settings"] },
      },
      select: { key: true, value: true },
    })

    const map = new Map<string, Record<string, unknown>>()
    for (const row of rows) {
      if (row.value && typeof row.value === "object" && !Array.isArray(row.value)) {
        map.set(row.key, row.value as Record<string, unknown>)
      }
    }

    const design = map.get("design_theme") || {}
    const global =
      design.global && typeof design.global === "object" && !Array.isArray(design.global)
        ? (design.global as Record<string, unknown>)
        : {}
    const sectionHeaders =
      design.sectionHeaders &&
      typeof design.sectionHeaders === "object" &&
      !Array.isArray(design.sectionHeaders)
        ? (design.sectionHeaders as Record<string, unknown>)
        : {}
    const buttons =
      design.buttons && typeof design.buttons === "object" && !Array.isArray(design.buttons)
        ? (design.buttons as Record<string, unknown>)
        : {}
    const primaryBtn =
      buttons.primary && typeof buttons.primary === "object" && !Array.isArray(buttons.primary)
        ? (buttons.primary as Record<string, unknown>)
        : {}

    const general = map.get("general_settings") || {}
    const site =
      general.site && typeof general.site === "object" && !Array.isArray(general.site)
        ? (general.site as Record<string, unknown>)
        : {}

    const rawBrandName =
      typeof site.name === "string" && site.name.trim()
        ? site.name.trim()
        : DEFAULT_CALENDAR_SITE_THEME.brandName

    const backgroundColor = normalizeHexColor(
      global.backgroundColor,
      DEFAULT_CALENDAR_SITE_THEME.backgroundColor
    )
    const radiusParsed = Number.parseInt(String(primaryBtn.borderRadius ?? "0"), 10)

    return {
      brandName: rawBrandName,
      fontFamily:
        typeof global.fontFamily === "string" && global.fontFamily.trim()
          ? global.fontFamily.trim()
          : DEFAULT_CALENDAR_SITE_THEME.fontFamily,
      brandColor: normalizeHexColor(global.brandColor, DEFAULT_CALENDAR_SITE_THEME.brandColor),
      brandColorHover: normalizeHexColor(
        global.brandColorHover,
        DEFAULT_CALENDAR_SITE_THEME.brandColorHover
      ),
      accentColor: normalizeHexColor(global.accentColor, DEFAULT_CALENDAR_SITE_THEME.accentColor),
      backgroundColor,
      surfaceBg: normalizeHexColor(global.surfaceBg, DEFAULT_CALENDAR_SITE_THEME.surfaceBg),
      borderColor: normalizeHexColor(global.borderColor, DEFAULT_CALENDAR_SITE_THEME.borderColor),
      textPrimary: normalizeHexColor(global.textPrimary, DEFAULT_CALENDAR_SITE_THEME.textPrimary),
      textSecondary: normalizeHexColor(
        global.textSecondary,
        DEFAULT_CALENDAR_SITE_THEME.textSecondary
      ),
      textMuted: normalizeHexColor(global.textMuted, DEFAULT_CALENDAR_SITE_THEME.textMuted),
      sectionHeaderLineColor: normalizeHexColor(
        sectionHeaders.lineColor,
        DEFAULT_CALENDAR_SITE_THEME.sectionHeaderLineColor
      ),
      buttonRadiusPx: Number.isFinite(radiusParsed) ? Math.max(0, Math.min(24, radiusParsed)) : 0,
      isLightSiteTheme: isHexLight(backgroundColor),
    }
  } catch {
    return DEFAULT_CALENDAR_SITE_THEME
  }
}

