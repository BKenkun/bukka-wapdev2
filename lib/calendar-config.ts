export type CalendarOrientation = "vertical" | "horizontal"
export type CalendarTheme = "noir" | "ivory"
export type CalendarMode = "curated" | "performer" | "custom"
export type CalendarWeekStart = "monday" | "sunday"
export type CalendarLanguage = "es" | "en" | "fr" | "de" | "pt" | "it"

export interface CalendarSlotItem {
  /** 0 = Portada, 1..12 = Enero..Diciembre */
  slot: number
  photoId: string
  imageUrl: string
  performerId?: string | null
  performerName?: string | null
  caption?: string | null
}

export interface CalendarOfficialEdition {
  id: string
  slug: string
  title: string
  subtitle: string
  mode: "curated" | "performer"
  performerId?: string | null
  performerName?: string | null
  coverPhotoId?: string | null
  coverImageUrl?: string | null
  slots: CalendarSlotItem[]
  productId?: string | null
  enabled: boolean
  priceOverride?: number | null
}

export interface CalendarCampaignConfig {
  enabled: boolean
  year: number
  campaignTitle: string
  campaignSubtitle: string
  startsAt: string | null
  endsAt: string | null
  showHomeBanner: boolean
  showShopBanner: boolean
  bannerEyebrow: string
  bannerHeadline: string
  bannerCtaLabel: string
  basePrice: number
  customSupplement: number
  allowVertical: boolean
  allowHorizontal: boolean
  defaultOrientation: CalendarOrientation
  defaultTheme: CalendarTheme
  curatedPhotoIds: string[]
  excludedPerformerIds: string[]
  excludedPhotoIds: string[]
  editions: CalendarOfficialEdition[]
  customProductId: string | null
  shopCategorySlug: string
  updatedAt?: string | null
}

export interface CalendarOrderSelection {
  kind: "PDF_CALENDAR"
  year: number
  mode: CalendarMode
  editionId?: string | null
  editionTitle: string
  orientation: CalendarOrientation
  theme: CalendarTheme
  language: CalendarLanguage
  weekStart: CalendarWeekStart
  dedication?: string | null
  slots: CalendarSlotItem[]
  unitPrice: number
  basePrice: number
  customSupplement: number
  pdfR2Key?: string | null
  generatedAt?: string | null
  downloadCount?: number
}

export interface CalendarPhotoCandidate {
  id: string
  imageUrl: string
  caption: string | null
  performerId: string
  performerName: string
  performerSlug: string
  isCurated?: boolean
}

export interface CalendarPerformerPool {
  id: string
  slug: string
  name: string
  profileImage: string | null
  photoCount: number
  photos: CalendarPhotoCandidate[]
}

const VALID_ORIENTATIONS = new Set<CalendarOrientation>(["vertical", "horizontal"])
const VALID_THEMES = new Set<CalendarTheme>(["noir", "ivory"])
const VALID_MODES = new Set<CalendarMode>(["curated", "performer", "custom"])
const VALID_WEEK_STARTS = new Set<CalendarWeekStart>(["monday", "sunday"])
const VALID_LANGUAGES = new Set<CalendarLanguage>(["es", "en", "fr", "de", "pt", "it"])

export function getDefaultCampaignYear(): number {
  const now = new Date()
  // From October onward, default to next year's New Year campaign
  return now.getMonth() >= 9 ? now.getFullYear() + 1 : now.getFullYear()
}

export const DEFAULT_CALENDAR_CAMPAIGN_CONFIG: CalendarCampaignConfig = {
  enabled: false,
  year: getDefaultCampaignYear(),
  campaignTitle: `Calendario Editorial ${getDefaultCampaignYear()}`,
  campaignSubtitle:
    "Edición digital coleccionista en PDF de alta resolución. Portada, 12 láminas mensuales y contraportada listas para pantalla o imprenta.",
  startsAt: null,
  endsAt: null,
  showHomeBanner: true,
  showShopBanner: true,
  bannerEyebrow: "Edición Limitada Digital",
  bannerHeadline: `Calendario Oficial ${getDefaultCampaignYear()} en PDF — Ediciones Oficiales o Personalizado`,
  bannerCtaLabel: "Abrir estudio",
  basePrice: 19.9,
  customSupplement: 9.9,
  allowVertical: true,
  allowHorizontal: true,
  defaultOrientation: "vertical",
  defaultTheme: "noir",
  curatedPhotoIds: [],
  excludedPerformerIds: [],
  excludedPhotoIds: [],
  editions: [],
  customProductId: null,
  shopCategorySlug: "calendarios-digitales",
  updatedAt: null,
}

export function isSafeCalendarImageUrl(value: unknown): value is string {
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

export function isCampaignCurrentlyActive(
  config: CalendarCampaignConfig,
  now: Date = new Date()
): boolean {
  if (!config.enabled) return false
  if (config.startsAt) {
    const start = new Date(config.startsAt)
    if (!Number.isNaN(start.getTime()) && now < start) return false
  }
  if (config.endsAt) {
    const end = new Date(config.endsAt)
    if (!Number.isNaN(end.getTime()) && now > end) return false
  }
  return true
}

export function computeCalendarUnitPrice(
  config: CalendarCampaignConfig,
  mode: CalendarMode,
  edition?: CalendarOfficialEdition | null
): { basePrice: number; customSupplement: number; total: number } {
  const base =
    mode !== "custom" &&
    edition &&
    typeof edition.priceOverride === "number" &&
    Number.isFinite(edition.priceOverride) &&
    edition.priceOverride > 0
      ? Math.round(edition.priceOverride * 100) / 100
      : Math.round(Math.max(1, config.basePrice) * 100) / 100

  const supplement =
    mode === "custom"
      ? Math.round(Math.max(0, config.customSupplement) * 100) / 100
      : 0

  return {
    basePrice: base,
    customSupplement: supplement,
    total: Math.round((base + supplement) * 100) / 100,
  }
}

export function isDigitalProductMetadata(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return false
  const obj = metadata as Record<string, unknown>
  return obj.isDigital === true || obj.digitalType === "PDF_CALENDAR"
}

export function getDigitalCalendarProductMeta(metadata: unknown): {
  isDigital: boolean
  digitalType?: string
  calendarYear?: number
  calendarMode?: CalendarMode
  calendarEditionId?: string | null
  performerId?: string | null
} | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null
  const obj = metadata as Record<string, unknown>
  if (obj.isDigital !== true && obj.digitalType !== "PDF_CALENDAR") return null
  return {
    isDigital: true,
    digitalType: typeof obj.digitalType === "string" ? obj.digitalType : "PDF_CALENDAR",
    calendarYear: typeof obj.calendarYear === "number" ? obj.calendarYear : undefined,
    calendarMode:
      typeof obj.calendarMode === "string" && VALID_MODES.has(obj.calendarMode as CalendarMode)
        ? (obj.calendarMode as CalendarMode)
        : undefined,
    calendarEditionId: typeof obj.calendarEditionId === "string" ? obj.calendarEditionId : null,
    performerId: typeof obj.performerId === "string" ? obj.performerId : null,
  }
}

export function extractCalendarOrderConfig(
  variantSnapshot: unknown
): CalendarOrderSelection | null {
  if (!variantSnapshot || typeof variantSnapshot !== "object" || Array.isArray(variantSnapshot)) {
    return null
  }
  const snap = variantSnapshot as Record<string, unknown>
  const raw =
    snap.calendarConfig && typeof snap.calendarConfig === "object"
      ? (snap.calendarConfig as Record<string, unknown>)
      : snap.kind === "PDF_CALENDAR"
      ? snap
      : null

  if (!raw || raw.kind !== "PDF_CALENDAR") return null
  const slots = sanitizeSlots(raw.slots)
  if (slots.length === 0) return null

  return {
    kind: "PDF_CALENDAR",
    year:
      typeof raw.year === "number" && raw.year >= 2024 && raw.year <= 2040
        ? Math.round(raw.year)
        : getDefaultCampaignYear(),
    mode: VALID_MODES.has(raw.mode as CalendarMode) ? (raw.mode as CalendarMode) : "curated",
    editionId: typeof raw.editionId === "string" ? raw.editionId : null,
    editionTitle:
      typeof raw.editionTitle === "string" && raw.editionTitle.trim()
        ? raw.editionTitle.trim().slice(0, 140)
        : "Calendario Editorial",
    orientation: VALID_ORIENTATIONS.has(raw.orientation as CalendarOrientation)
      ? (raw.orientation as CalendarOrientation)
      : "vertical",
    theme: VALID_THEMES.has(raw.theme as CalendarTheme) ? (raw.theme as CalendarTheme) : "noir",
    language: VALID_LANGUAGES.has(raw.language as CalendarLanguage)
      ? (raw.language as CalendarLanguage)
      : "es",
    weekStart: VALID_WEEK_STARTS.has(raw.weekStart as CalendarWeekStart)
      ? (raw.weekStart as CalendarWeekStart)
      : "monday",
    dedication:
      typeof raw.dedication === "string" && raw.dedication.trim()
        ? raw.dedication.trim().slice(0, 80)
        : null,
    slots,
    unitPrice: typeof raw.unitPrice === "number" && Number.isFinite(raw.unitPrice) ? raw.unitPrice : 0,
    basePrice: typeof raw.basePrice === "number" && Number.isFinite(raw.basePrice) ? raw.basePrice : 0,
    customSupplement:
      typeof raw.customSupplement === "number" && Number.isFinite(raw.customSupplement)
        ? raw.customSupplement
        : 0,
    pdfR2Key: typeof raw.pdfR2Key === "string" && raw.pdfR2Key.trim() ? raw.pdfR2Key.trim() : null,
    generatedAt: typeof raw.generatedAt === "string" ? raw.generatedAt : null,
    downloadCount: typeof raw.downloadCount === "number" ? raw.downloadCount : 0,
  }
}

export function sanitizeSlots(raw: unknown): CalendarSlotItem[] {
  if (!Array.isArray(raw)) return []
  const bySlot = new Map<number, CalendarSlotItem>()
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue
    const item = entry as Record<string, unknown>
    const slot = typeof item.slot === "number" ? Math.round(item.slot) : -1
    if (slot < 0 || slot > 12) continue
    if (typeof item.photoId !== "string" || !item.photoId.trim()) continue
    if (!isSafeCalendarImageUrl(item.imageUrl)) continue
    bySlot.set(slot, {
      slot,
      photoId: item.photoId.trim().slice(0, 128),
      imageUrl: item.imageUrl.trim(),
      performerId:
        typeof item.performerId === "string" && item.performerId.trim()
          ? item.performerId.trim().slice(0, 128)
          : null,
      performerName:
        typeof item.performerName === "string" && item.performerName.trim()
          ? item.performerName.trim().slice(0, 120)
          : null,
      caption:
        typeof item.caption === "string" && item.caption.trim()
          ? item.caption.trim().slice(0, 160)
          : null,
    })
  }
  return Array.from(bySlot.values()).sort((a, b) => a.slot - b.slot)
}

function sanitizeIsoDate(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null
  const d = new Date(value.trim())
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

function sanitizeStringList(raw: unknown, maxItems = 300): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const v of raw) {
    if (typeof v !== "string") continue
    const clean = v.trim()
    if (!clean || seen.has(clean)) continue
    seen.add(clean)
    out.push(clean.slice(0, 128))
    if (out.length >= maxItems) break
  }
  return out
}

export function sanitizeCalendarCampaignConfig(raw: unknown): CalendarCampaignConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_CALENDAR_CAMPAIGN_CONFIG }
  }
  const obj = raw as Record<string, unknown>

  const yearRaw = typeof obj.year === "number" ? Math.round(obj.year) : Number(obj.year)
  const year =
    Number.isFinite(yearRaw) && yearRaw >= 2024 && yearRaw <= 2040
      ? yearRaw
      : DEFAULT_CALENDAR_CAMPAIGN_CONFIG.year

  const basePriceRaw = typeof obj.basePrice === "number" ? obj.basePrice : Number(obj.basePrice)
  const basePrice =
    Number.isFinite(basePriceRaw) && basePriceRaw >= 1 && basePriceRaw <= 999
      ? Math.round(basePriceRaw * 100) / 100
      : DEFAULT_CALENDAR_CAMPAIGN_CONFIG.basePrice

  const customSupRaw =
    typeof obj.customSupplement === "number" ? obj.customSupplement : Number(obj.customSupplement)
  const customSupplement =
    Number.isFinite(customSupRaw) && customSupRaw >= 0 && customSupRaw <= 999
      ? Math.round(customSupRaw * 100) / 100
      : DEFAULT_CALENDAR_CAMPAIGN_CONFIG.customSupplement

  const allowVertical = typeof obj.allowVertical === "boolean" ? obj.allowVertical : true
  const allowHorizontal = typeof obj.allowHorizontal === "boolean" ? obj.allowHorizontal : true
  const safeAllowVertical = allowVertical || !allowHorizontal ? allowVertical : true

  const editionsRaw = Array.isArray(obj.editions) ? obj.editions : []
  const editions: CalendarOfficialEdition[] = []
  const seenEditionIds = new Set<string>()

  for (const entry of editionsRaw.slice(0, 30)) {
    if (!entry || typeof entry !== "object") continue
    const ed = entry as Record<string, unknown>
    const id =
      typeof ed.id === "string" && ed.id.trim()
        ? ed.id.trim().slice(0, 64)
        : `ed-${editions.length + 1}`
    if (seenEditionIds.has(id)) continue
    seenEditionIds.add(id)

    const title =
      typeof ed.title === "string" && ed.title.trim()
        ? ed.title.trim().slice(0, 120)
        : `Edición ${year}`
    const rawSlug =
      typeof ed.slug === "string" && ed.slug.trim()
        ? ed.slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "")
        : title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    const mode = ed.mode === "performer" ? "performer" : "curated"
    const priceOverrideRaw =
      ed.priceOverride === null || ed.priceOverride === undefined || ed.priceOverride === ""
        ? null
        : Number(ed.priceOverride)

    editions.push({
      id,
      slug: (rawSlug || id).slice(0, 80),
      title,
      subtitle:
        typeof ed.subtitle === "string" ? ed.subtitle.trim().slice(0, 220) : "",
      mode,
      performerId:
        typeof ed.performerId === "string" && ed.performerId.trim()
          ? ed.performerId.trim().slice(0, 64)
          : null,
      performerName:
        typeof ed.performerName === "string" && ed.performerName.trim()
          ? ed.performerName.trim().slice(0, 100)
          : null,
      coverPhotoId:
        typeof ed.coverPhotoId === "string" && ed.coverPhotoId.trim()
          ? ed.coverPhotoId.trim().slice(0, 128)
          : null,
      coverImageUrl: isSafeCalendarImageUrl(ed.coverImageUrl) ? ed.coverImageUrl.trim() : null,
      slots: sanitizeSlots(ed.slots),
      productId:
        typeof ed.productId === "string" && ed.productId.trim()
          ? ed.productId.trim().slice(0, 64)
          : null,
      enabled: typeof ed.enabled === "boolean" ? ed.enabled : true,
      priceOverride:
        priceOverrideRaw !== null && Number.isFinite(priceOverrideRaw) && priceOverrideRaw > 0
          ? Math.round(priceOverrideRaw * 100) / 100
          : null,
    })
  }

  return {
    enabled: typeof obj.enabled === "boolean" ? obj.enabled : false,
    year,
    campaignTitle:
      typeof obj.campaignTitle === "string" && obj.campaignTitle.trim()
        ? obj.campaignTitle.trim().slice(0, 120)
        : `Calendario Editorial ${year}`,
    campaignSubtitle:
      typeof obj.campaignSubtitle === "string" && obj.campaignSubtitle.trim()
        ? obj.campaignSubtitle.trim().slice(0, 320)
        : DEFAULT_CALENDAR_CAMPAIGN_CONFIG.campaignSubtitle,
    startsAt: sanitizeIsoDate(obj.startsAt),
    endsAt: sanitizeIsoDate(obj.endsAt),
    showHomeBanner: typeof obj.showHomeBanner === "boolean" ? obj.showHomeBanner : true,
    showShopBanner: typeof obj.showShopBanner === "boolean" ? obj.showShopBanner : true,
    bannerEyebrow:
      typeof obj.bannerEyebrow === "string" && obj.bannerEyebrow.trim()
        ? obj.bannerEyebrow.trim().slice(0, 60)
        : DEFAULT_CALENDAR_CAMPAIGN_CONFIG.bannerEyebrow,
    bannerHeadline:
      typeof obj.bannerHeadline === "string" && obj.bannerHeadline.trim()
        ? obj.bannerHeadline.trim().slice(0, 160)
        : `Calendario Oficial ${year} en PDF — Ediciones Oficiales o Personalizado`,
    bannerCtaLabel:
      typeof obj.bannerCtaLabel === "string" && obj.bannerCtaLabel.trim()
        ? obj.bannerCtaLabel.trim().slice(0, 40)
        : DEFAULT_CALENDAR_CAMPAIGN_CONFIG.bannerCtaLabel,
    basePrice,
    customSupplement,
    allowVertical: safeAllowVertical,
    allowHorizontal,
    defaultOrientation: VALID_ORIENTATIONS.has(obj.defaultOrientation as CalendarOrientation)
      ? (obj.defaultOrientation as CalendarOrientation)
      : "vertical",
    defaultTheme: VALID_THEMES.has(obj.defaultTheme as CalendarTheme)
      ? (obj.defaultTheme as CalendarTheme)
      : "noir",
    curatedPhotoIds: sanitizeStringList(obj.curatedPhotoIds, 200),
    excludedPerformerIds: sanitizeStringList(obj.excludedPerformerIds, 200),
    excludedPhotoIds: sanitizeStringList(obj.excludedPhotoIds, 300),
    editions,
    customProductId:
      typeof obj.customProductId === "string" && obj.customProductId.trim()
        ? obj.customProductId.trim().slice(0, 64)
        : null,
    shopCategorySlug:
      typeof obj.shopCategorySlug === "string" && obj.shopCategorySlug.trim()
        ? obj.shopCategorySlug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-")
        : "calendarios-digitales",
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : null,
  }
}

function normalizeCalendarCopy(value: string | null | undefined): string {
  return (value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
}

export function isDefaultSpanishBannerEyebrow(value: string | null | undefined): boolean {
  const n = normalizeCalendarCopy(value)
  return !n || n === "edicion limitada digital"
}

export function isDefaultSpanishBannerHeadline(
  value: string | null | undefined,
  year: number
): boolean {
  const n = normalizeCalendarCopy(value)
  if (!n) return true
  return (
    n === `calendario oficial ${year} en pdf — ediciones oficiales o personalizado` ||
    n === `calendario oficial ${year} en pdf - ediciones oficiales o personalizado` ||
    /^calendario oficial \d{4} en pdf\s*[—-]\s*ediciones oficiales o personalizado$/.test(n)
  )
}

export function isDefaultSpanishBannerCta(value: string | null | undefined): boolean {
  const n = normalizeCalendarCopy(value)
  return !n || n === "abrir estudio"
}

export function isDefaultSpanishCampaignTitle(value: string | null | undefined): boolean {
  const n = normalizeCalendarCopy(value)
  return (
    !n ||
    /^calendario (editorial|digital|oficial) \d{4}(\s*\(pdf\))?$/.test(n) ||
    /^calendario personalizado \d{4}(\s*\(pdf\))?$/.test(n)
  )
}

export function isDefaultSpanishCampaignSubtitle(value: string | null | undefined): boolean {
  const n = normalizeCalendarCopy(value)
  return (
    !n ||
    n.startsWith("edicion digital coleccionista en pdf de alta resolucion")
  )
}

export interface CalendarCardMeta {
  year: number
  mode: "curated" | "performer" | "custom" | "campaign"
}

export function extractCalendarCardMetaFromProductMeta(
  metadata: unknown,
  fallbackYear: number
): CalendarCardMeta | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null
  const meta = metadata as Record<string, unknown>
  if (meta.digitalType !== "PDF_CALENDAR") return null
  const rawYear = Number(meta.calendarYear)
  const year =
    Number.isInteger(rawYear) && rawYear >= 2025 && rawYear <= 2099
      ? rawYear
      : fallbackYear
  const mode =
    meta.calendarMode === "curated" ||
    meta.calendarMode === "performer" ||
    meta.calendarMode === "custom"
      ? meta.calendarMode
      : "campaign"
  return { year, mode }
}

