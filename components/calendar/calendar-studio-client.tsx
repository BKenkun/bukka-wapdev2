"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import {
  ArrowLeftRight,
  Check,
  Loader2,
  Search,
  ShoppingBag,
  Sparkles,
  Wand2,
  X,
} from "lucide-react"
import { useLocale, useTranslations } from "@/components/locale-provider"
import { CalendarSpreadPreview } from "./calendar-spread-preview"
import {
  isDefaultSpanishCampaignSubtitle,
  isDefaultSpanishCampaignTitle,
  type CalendarLanguage,
  type CalendarMode,
  type CalendarOfficialEdition,
  type CalendarOrientation,
  type CalendarPerformerPool,
  type CalendarPhotoCandidate,
  type CalendarSlotItem,
  type CalendarTheme,
  type CalendarWeekStart,
} from "@/lib/calendar-config"
import { getMonthName } from "@/lib/calendar-grid"
import {
  DEFAULT_CALENDAR_SITE_THEME,
  resolveCalendarSheetPalette,
  type CalendarSiteTheme,
} from "@/lib/calendar-theme"

export interface StudioCampaignPayload {
  active: boolean
  campaign: {
    year: number
    campaignTitle: string
    campaignSubtitle: string
    startsAt: string | null
    endsAt: string | null
    basePrice: number
    customSupplement: number
    customPrice: number
    allowVertical: boolean
    allowHorizontal: boolean
    defaultOrientation: CalendarOrientation
    defaultTheme: CalendarTheme
    customProductId: string | null
  }
  vipDiscountPercent: number
  editions: Array<CalendarOfficialEdition & { price: number }>
  curatedPhotos: CalendarPhotoCandidate[]
  performers: CalendarPerformerPool[]
  defaultAllStarsSlots: CalendarSlotItem[]
}

interface CalendarStudioClientProps {
  initialData: StudioCampaignPayload
  initialMode?: CalendarMode
  initialEditionId?: string | null
  initialPerformerId?: string | null
  siteTheme?: CalendarSiteTheme
}

const SUPPORTED_CALENDAR_LANGS = new Set<CalendarLanguage>(["es", "en", "fr", "de", "pt", "it"])

function buildClientPerformerSlots(performer: CalendarPerformerPool): CalendarSlotItem[] {
  if (!performer.photos.length) return []
  return Array.from({ length: 13 }, (_, slot) => {
    const p = performer.photos[slot % performer.photos.length]
    return {
      slot,
      photoId: p.id,
      imageUrl: p.imageUrl,
      performerId: p.performerId,
      performerName: p.performerName,
      caption: p.caption,
    }
  })
}

export function CalendarStudioClient({
  initialData,
  initialMode,
  initialEditionId,
  initialPerformerId,
  siteTheme = DEFAULT_CALENDAR_SITE_THEME,
}: CalendarStudioClientProps) {
  const t = useTranslations("calendar")
  const siteLocale = useLocale()
  const router = useRouter()

  const { active, campaign, vipDiscountPercent, editions, curatedPhotos, performers, defaultAllStarsSlots } =
    initialData

  const noirSwatch = React.useMemo(
    () => resolveCalendarSheetPalette("noir", siteTheme),
    [siteTheme]
  )
  const ivorySwatch = React.useMemo(
    () => resolveCalendarSheetPalette("ivory", siteTheme),
    [siteTheme]
  )

  const curatedEditions = React.useMemo(
    () => editions.filter((e) => e.mode === "curated"),
    [editions]
  )
  const performerEditions = React.useMemo(
    () => editions.filter((e) => e.mode === "performer"),
    [editions]
  )

  const [mode, setMode] = React.useState<CalendarMode>(() => {
    if (initialMode) return initialMode
    if (initialEditionId) {
      const found = editions.find((e) => e.id === initialEditionId)
      if (found) return found.mode
    }
    if (initialPerformerId) return "performer"
    return "curated"
  })

  const [selectedEditionId, setSelectedEditionId] = React.useState<string | null>(() => {
    if (initialEditionId && editions.some((e) => e.id === initialEditionId)) {
      return initialEditionId
    }
    return curatedEditions[0]?.id || null
  })

  const [selectedPerformerId, setSelectedPerformerId] = React.useState<string | null>(() => {
    if (initialPerformerId && performers.some((p) => p.id === initialPerformerId)) {
      return initialPerformerId
    }
    if (performerEditions[0]?.performerId) return performerEditions[0].performerId
    return performers[0]?.id || null
  })

  const [orientation, setOrientation] = React.useState<CalendarOrientation>(() => {
    if (campaign.defaultOrientation === "horizontal" && campaign.allowHorizontal) return "horizontal"
    if (campaign.allowVertical) return "vertical"
    return "horizontal"
  })
  const [theme, setTheme] = React.useState<CalendarTheme>(campaign.defaultTheme || "noir")
  const [language, setLanguage] = React.useState<CalendarLanguage>(() =>
    SUPPORTED_CALENDAR_LANGS.has(siteLocale.locale as CalendarLanguage)
      ? (siteLocale.locale as CalendarLanguage)
      : "es"
  )
  const [weekStart, setWeekStart] = React.useState<CalendarWeekStart>("monday")
  const [dedication, setDedication] = React.useState("")
  const deferredDedication = React.useDeferredValue(dedication)
  const [activePage, setActivePage] = React.useState(0)

  // Customizer 13-slot state (initialized with All-Stars so user sees a complete luxury spread immediately and can swap any slot)
  const [customSlots, setCustomSlots] = React.useState<Array<CalendarSlotItem | null>>(() => {
    const arr: Array<CalendarSlotItem | null> = Array.from({ length: 13 }, () => null)
    for (const s of defaultAllStarsSlots) {
      if (s.slot >= 0 && s.slot <= 12) arr[s.slot] = s
    }
    return arr
  })

  // Auto-save & restore draft in localStorage (skipping override when explicit URL params are present)
  const draftStorageKey = `bukkakery_calendar_draft_v1_${campaign.year}`
  const draftHydratedRef = React.useRef(false)
  React.useEffect(() => {
    if (!active || draftHydratedRef.current) return
    draftHydratedRef.current = true
    if (initialMode || initialEditionId || initialPerformerId) return
    try {
      const raw = window.localStorage.getItem(draftStorageKey)
      if (!raw) return
      const saved = JSON.parse(raw) as Record<string, unknown>
      if (saved.mode === "curated" || saved.mode === "performer" || saved.mode === "custom") {
        setMode(saved.mode)
      }
      if (typeof saved.selectedEditionId === "string" && editions.some((e) => e.id === saved.selectedEditionId)) {
        setSelectedEditionId(saved.selectedEditionId)
      }
      if (typeof saved.selectedPerformerId === "string" && performers.some((p) => p.id === saved.selectedPerformerId)) {
        setSelectedPerformerId(saved.selectedPerformerId)
      }
      if (saved.orientation === "vertical" && campaign.allowVertical) setOrientation("vertical")
      if (saved.orientation === "horizontal" && campaign.allowHorizontal) setOrientation("horizontal")
      if (saved.theme === "noir" || saved.theme === "ivory") setTheme(saved.theme)
      if (typeof saved.language === "string" && SUPPORTED_CALENDAR_LANGS.has(saved.language as CalendarLanguage)) {
        setLanguage(saved.language as CalendarLanguage)
      }
      if (saved.weekStart === "monday" || saved.weekStart === "sunday") setWeekStart(saved.weekStart)
      if (typeof saved.dedication === "string") setDedication(saved.dedication.slice(0, 80))
      if (Array.isArray(saved.customSlots) && saved.customSlots.length === 13) {
        const restored = saved.customSlots.map((item, idx) => {
          if (!item || typeof item !== "object") return null
          const s = item as Record<string, unknown>
          if (typeof s.photoId !== "string" || typeof s.imageUrl !== "string") return null
          return {
            slot: idx,
            photoId: s.photoId,
            imageUrl: s.imageUrl,
            performerId: typeof s.performerId === "string" ? s.performerId : null,
            performerName: typeof s.performerName === "string" ? s.performerName : null,
            caption: typeof s.caption === "string" ? s.caption : null,
          } satisfies CalendarSlotItem
        })
        if (restored.some(Boolean)) setCustomSlots(restored)
      }
    } catch {
      // ignore corrupted draft
    }
  }, [active, campaign.allowHorizontal, campaign.allowVertical, draftStorageKey, editions, initialEditionId, initialMode, initialPerformerId, performers])

  React.useEffect(() => {
    if (!active || !draftHydratedRef.current) return
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(
          draftStorageKey,
          JSON.stringify({
            mode,
            selectedEditionId,
            selectedPerformerId,
            orientation,
            theme,
            language,
            weekStart,
            dedication,
            customSlots,
          })
        )
      } catch {
        // ignore quota errors
      }
    }, 350)
    return () => window.clearTimeout(timer)
  }, [active, draftStorageKey, mode, selectedEditionId, selectedPerformerId, orientation, theme, language, weekStart, dedication, customSlots])

  // Photo picker modal state for Custom mode (paginated + on-demand performer gallery cache)
  const [pickerSlot, setPickerSlot] = React.useState<number | null>(null)
  const [pickerTab, setPickerTab] = React.useState<"curated" | "performers">("curated")
  const [pickerPerformerId, setPickerPerformerId] = React.useState<string>(
    performers[0]?.id || ""
  )
  const [pickerSearch, setPickerSearch] = React.useState("")
  const [curatedVisibleCount, setCuratedVisibleCount] = React.useState(24)
  const [performerVisibleCount, setPerformerVisibleCount] = React.useState(24)
  const [loadedPerformerGalleries, setLoadedPerformerGalleries] = React.useState<
    Record<string, CalendarPhotoCandidate[]>
  >({})
  const [loadingPerformerGallery, setLoadingPerformerGallery] = React.useState(false)
  const [swapFromSlot, setSwapFromSlot] = React.useState<number | null>(null)
  const [draggingSlot, setDraggingSlot] = React.useState<number | null>(null)
  const [dragOverSlot, setDragOverSlot] = React.useState<number | null>(null)

  const [submitting, setSubmitting] = React.useState<"cart" | "buy" | null>(null)

  const handleSelectSlotToEdit = React.useCallback((slotIdx: number) => {
    setCuratedVisibleCount(24)
    setPerformerVisibleCount(24)
    setPickerSlot(slotIdx)
  }, [])

  const previewLabels = React.useMemo(
    () => ({
      cover: t("coverLabel"),
      backCover: t("backCoverLabel"),
      singleView: t("singleView"),
      gridView: t("gridView"),
      watermark: t("previewWatermarkNotice"),
      changePhoto: t("changePhoto"),
      emptySlot: t("emptySlot"),
      pageOf: t("pageOf"),
    }),
    [t]
  )

  // Reset pagination when searching or changing performer inside picker
  React.useEffect(() => {
    setCuratedVisibleCount(24)
    setPerformerVisibleCount(24)
  }, [pickerSearch, pickerPerformerId, pickerTab])

  // Load full performer gallery on demand when selecting a performer with > initial 13 photos
  React.useEffect(() => {
    if (pickerSlot === null || pickerTab !== "performers" || !pickerPerformerId) return
    const perf = performers.find((p) => p.id === pickerPerformerId)
    if (!perf || perf.photoCount <= perf.photos.length) return
    if (loadedPerformerGalleries[pickerPerformerId]) return

    let cancelled = false
    setLoadingPerformerGallery(true)
    fetch(`/api/calendar/photos?performerId=${encodeURIComponent(pickerPerformerId)}&offset=0&limit=60`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data && Array.isArray(data.photos)) {
          setLoadedPerformerGalleries((prev) => ({
            ...prev,
            [pickerPerformerId]: data.photos,
          }))
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingPerformerGallery(false)
      })
    return () => {
      cancelled = true
    }
  }, [pickerSlot, pickerTab, pickerPerformerId, performers, loadedPerformerGalleries])

  // Derive active slots, edition title, and pricing for current mode
  const activeEdition = React.useMemo(() => {
    if (mode === "curated") {
      return curatedEditions.find((e) => e.id === selectedEditionId) || curatedEditions[0] || null
    }
    if (mode === "performer") {
      return (
        performerEditions.find((e) => e.performerId === selectedPerformerId) ||
        editions.find((e) => e.id === selectedEditionId && e.mode === "performer") ||
        null
      )
    }
    return null
  }, [mode, curatedEditions, performerEditions, editions, selectedEditionId, selectedPerformerId])

  const selectedPerformer = React.useMemo(
    () => performers.find((p) => p.id === selectedPerformerId) || performers[0] || null,
    [performers, selectedPerformerId]
  )

  const displaySlots = React.useMemo<Array<CalendarSlotItem | null>>(() => {
    if (mode === "custom") return customSlots

    if (mode === "performer") {
      if (activeEdition && activeEdition.slots.length >= 13) {
        return Array.from({ length: 13 }, (_, i) => activeEdition.slots.find((s) => s.slot === i) || null)
      }
      if (selectedPerformer) {
        return buildClientPerformerSlots(selectedPerformer)
      }
    }

    if (activeEdition && activeEdition.slots.length >= 13) {
      return Array.from({ length: 13 }, (_, i) => activeEdition.slots.find((s) => s.slot === i) || null)
    }

    return Array.from({ length: 13 }, (_, i) => defaultAllStarsSlots.find((s) => s.slot === i) || null)
  }, [mode, customSlots, activeEdition, selectedPerformer, defaultAllStarsSlots])

  const displayTitle = React.useMemo(() => {
    if (mode === "custom") return `${t("customEditionTitle")} ${campaign.year}`
    if (mode === "performer") {
      if (activeEdition) return activeEdition.title
      if (selectedPerformer) return `${t("performerEditionPrefix")} ${selectedPerformer.name}`
    }
    return activeEdition?.title || campaign.campaignTitle
  }, [mode, activeEdition, selectedPerformer, campaign, t])

  const pricing = React.useMemo(() => {
    const base =
      mode !== "custom" && activeEdition && typeof activeEdition.price === "number"
        ? activeEdition.price
        : campaign.basePrice
    const supplement = mode === "custom" ? campaign.customSupplement : 0
    const subtotal = Math.round((base + supplement) * 100) / 100
    const vipSaving =
      vipDiscountPercent > 0 ? Math.round(subtotal * (vipDiscountPercent / 100) * 100) / 100 : 0
    const finalPrice = Math.max(0, Math.round((subtotal - vipSaving) * 100) / 100)
    return { base, supplement, subtotal, vipSaving, finalPrice }
  }, [mode, activeEdition, campaign, vipDiscountPercent])

  const filledCustomCount = React.useMemo(
    () => customSlots.filter(Boolean).length,
    [customSlots]
  )

  const handleAssignPhotoToSlot = (slotIdx: number, photo: CalendarPhotoCandidate) => {
    setCustomSlots((prev) => {
      const next = [...prev]
      next[slotIdx] = {
        slot: slotIdx,
        photoId: photo.id,
        imageUrl: photo.imageUrl,
        performerId: photo.performerId,
        performerName: photo.performerName,
        caption: photo.caption,
      }
      return next
    })
    setActivePage(slotIdx)
    setPickerSlot(null)
  }

  const handleAutoFillCustom = () => {
    const pool = curatedPhotos.length > 0 ? curatedPhotos : performers.flatMap((p) => p.photos)
    if (pool.length === 0) return
    const usedIds = new Set(customSlots.filter(Boolean).map((s) => s!.photoId))
    const remaining = pool.filter((p) => !usedIds.has(p.id))
    let cursor = 0
    setCustomSlots((prev) =>
      prev.map((existing, idx) => {
        if (existing) return existing
        const candidate = remaining[cursor] || pool[idx % pool.length]
        cursor++
        return {
          slot: idx,
          photoId: candidate.id,
          imageUrl: candidate.imageUrl,
          performerId: candidate.performerId,
          performerName: candidate.performerName,
          caption: candidate.caption,
        }
      })
    )
    toast.success(t("autoFillDone"))
  }

  const handleSwapSlots = (slotA: number, slotB: number) => {
    if (slotA === slotB) return
    setCustomSlots((prev) => {
      const next = [...prev]
      const a = next[slotA]
      const b = next[slotB]
      next[slotA] = b ? { ...b, slot: slotA } : null
      next[slotB] = a ? { ...a, slot: slotB } : null
      return next
    })
    setSwapFromSlot(null)
    toast.success(t("slotsSwapped"))
  }

  const handleClearCustomSlot = (slotIdx: number) => {
    setCustomSlots((prev) => {
      const next = [...prev]
      next[slotIdx] = null
      return next
    })
  }

  const handleSubmit = async (action: "cart" | "buy") => {
    if (mode === "custom" && filledCustomCount < 13) {
      toast.error(t("completeAllSlotsError"))
      return
    }
    setSubmitting(action)
    try {
      const payload = {
        mode,
        editionId: activeEdition?.id || null,
        performerId: mode === "performer" ? selectedPerformer?.id || null : null,
        orientation,
        theme,
        language,
        weekStart,
        dedication: dedication.trim() || null,
        slots:
          mode === "custom"
            ? customSlots
                .filter((s): s is CalendarSlotItem => Boolean(s))
                .map((s) => ({ slot: s.slot, photoId: s.photoId }))
            : undefined,
      }

      const res = await fetch("/api/calendar/add-to-cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      })

      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data.error || t("addToCartError"))
        return
      }

      try {
        window.localStorage.removeItem(draftStorageKey)
      } catch {
        // ignore
      }
      window.dispatchEvent(new CustomEvent("cart-updated"))
      if (action === "buy") {
        router.push("/checkout")
      } else {
        toast.success(t("addedToCartSuccess"))
      }
    } catch {
      toast.error(t("addToCartError"))
    } finally {
      setSubmitting(null)
    }
  }

  const inputStyle: React.CSSProperties = {
    backgroundColor: "var(--form-input-bg, var(--global-bg, #000000))",
    color: "var(--form-input-text, var(--text-primary, #FFFFFF))",
    borderColor: "var(--form-input-border, var(--border-color, #262626))",
    borderRadius: "var(--form-input-radius, 0px)",
    fontFamily: "var(--global-font)",
  }

  const primaryBtnStyle: React.CSSProperties = {
    backgroundColor: "var(--btn-primary-bg, var(--brand-color, #FA4860))",
    color: "var(--btn-primary-text, #FFFFFF)",
    borderRadius: "var(--btn-primary-radius, 0px)",
    fontFamily: "var(--global-font)",
  }

  const secondaryBtnStyle: React.CSSProperties = {
    backgroundColor: "var(--btn-secondary-bg, transparent)",
    color: "var(--btn-secondary-text, var(--text-primary, #FFFFFF))",
    borderColor: "var(--btn-secondary-border, var(--border-color, #262626))",
    borderRadius: "var(--btn-secondary-radius, 0px)",
    fontFamily: "var(--global-font)",
  }

  // Closed Campaign Screen
  if (!active) {
    return (
      <main
        className="min-h-[70vh] flex items-center justify-center px-4 py-20"
        style={{
          backgroundColor: "var(--global-bg, #000000)",
          color: "var(--text-primary, #FFFFFF)",
          fontFamily: "var(--global-font)",
        }}
      >
        <div
          className="max-w-xl w-full text-center border p-10 sm:p-14"
          style={{
            backgroundColor: "var(--surface-bg, #1A1A1A)",
            borderColor: "var(--border-color, #262626)",
          }}
        >
          <p
            className="text-xs font-bold tracking-[0.2em] uppercase"
            style={{ color: "var(--brand-color, #FA4860)" }}
          >
            {t("closedEyebrow")} · {campaign.year}
          </p>
          <h1
            className="text-3xl sm:text-4xl font-black uppercase tracking-tight mt-4 text-balance"
            style={{ color: "var(--text-primary, #FFFFFF)" }}
          >
            {t("closedTitle")}
          </h1>
          <p
            className="text-sm sm:text-base mt-4 leading-relaxed"
            style={{ color: "var(--text-muted, #999999)" }}
          >
            {t("closedDescription")}
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/shop"
              className="px-6 py-3 text-xs font-extrabold uppercase tracking-wider transition-opacity hover:opacity-90"
              style={primaryBtnStyle}
            >
              {t("visitShop")}
            </Link>
            <Link
              href="/my-account/payment-history"
              className="px-6 py-3 text-xs font-bold uppercase tracking-wider border transition-opacity hover:opacity-80"
              style={secondaryBtnStyle}
            >
              {t("viewMyDownloads")}
            </Link>
          </div>
        </div>
      </main>
    )
  }

  const filteredPerformersForPicker = performers.filter((p) =>
    !pickerSearch.trim()
      ? true
      : p.name.toLowerCase().includes(pickerSearch.trim().toLowerCase())
  )
  const activePickerPerformer =
    performers.find((p) => p.id === pickerPerformerId) || filteredPerformersForPicker[0] || null

  const filteredCuratedPhotos = curatedPhotos.filter((p) =>
    !pickerSearch.trim()
      ? true
      : p.performerName.toLowerCase().includes(pickerSearch.trim().toLowerCase()) ||
        (p.caption || "").toLowerCase().includes(pickerSearch.trim().toLowerCase())
  )

  return (
    <main
      className="min-h-screen"
      style={{
        backgroundColor: "var(--global-bg, #000000)",
        color: "var(--text-primary, #FFFFFF)",
        fontFamily: "var(--global-font)",
      }}
    >
      {/* Editorial Header aligned to live site typography & theme tokens */}
      <section
        className="border-b"
        style={{ borderColor: "var(--border-color, #262626)" }}
      >
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 py-10 sm:py-12">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-2xl">
              <div
                className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider"
                style={{ color: "var(--text-muted, #999999)" }}
              >
                <span style={{ color: "var(--brand-color, #FA4860)" }}>{campaign.year}</span>
                <span aria-hidden="true">·</span>
                <span>{t("specFormat")}</span>
                <span aria-hidden="true">·</span>
                <span>{t("specPages")}</span>
                <span aria-hidden="true">·</span>
                <span>{t("specInstant")}</span>
              </div>
              <h1
                className="text-3xl sm:text-5xl font-black uppercase tracking-tight mt-3 text-balance"
                style={{ color: "var(--text-primary, #FFFFFF)" }}
              >
                {siteLocale.locale !== "es" && isDefaultSpanishCampaignTitle(campaign.campaignTitle)
                  ? t("defaultCampaignTitle", { year: campaign.year })
                  : campaign.campaignTitle}
              </h1>
              <p
                className="text-sm sm:text-base mt-3 leading-relaxed max-w-xl"
                style={{ color: "var(--text-secondary, #E0E0E0)" }}
              >
                {siteLocale.locale !== "es" && isDefaultSpanishCampaignSubtitle(campaign.campaignSubtitle)
                  ? t("defaultCampaignSubtitle")
                  : campaign.campaignSubtitle}
              </p>
            </div>

            <div className="flex items-center gap-6 text-xs shrink-0">
              <div>
                <div
                  className="uppercase tracking-wider font-semibold"
                  style={{ color: "var(--text-muted, #999999)" }}
                >
                  {t("officialFrom")}
                </div>
                <div
                  className="text-xl font-black tabular-nums mt-0.5"
                  style={{ color: "var(--text-primary, #FFFFFF)" }}
                >
                  {campaign.basePrice.toFixed(2)}€
                </div>
              </div>
              <div
                className="h-8 w-px"
                style={{ backgroundColor: "var(--border-color, #262626)" }}
                aria-hidden="true"
              />
              <div>
                <div
                  className="uppercase tracking-wider font-semibold"
                  style={{ color: "var(--text-muted, #999999)" }}
                >
                  {t("customEditionLabel")}
                </div>
                <div
                  className="text-xl font-black tabular-nums mt-0.5"
                  style={{ color: "var(--brand-color, #FA4860)" }}
                >
                  {campaign.customPrice.toFixed(2)}€
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main 2-Column Editorial Studio */}
      <section className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 py-8 lg:py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* LEFT 7 COLS — LIVE PROOFING TABLE */}
          <div
            className="lg:col-span-7 border p-5 sm:p-7"
            style={{
              backgroundColor: "var(--surface-bg, #1A1A1A)",
              borderColor: "var(--border-color, #262626)",
            }}
          >
            <CalendarSpreadPreview
              year={campaign.year}
              editionTitle={displayTitle}
              orientation={orientation}
              theme={theme}
              language={language}
              weekStart={weekStart}
              dedication={deferredDedication}
              slots={displaySlots}
              activePage={activePage}
              onChangePage={setActivePage}
              isCustomMode={mode === "custom"}
              onSelectSlotToEdit={handleSelectSlotToEdit}
              siteTheme={siteTheme}
              labels={previewLabels}
            />
          </div>

          {/* RIGHT 5 COLS — CONTIGUOUS STUDIO & PURCHASE MODULE */}
          <div
            className="lg:col-span-5 lg:sticky lg:top-24 space-y-6 border p-5 sm:p-7"
            style={{
              backgroundColor: "var(--surface-bg, #1A1A1A)",
              borderColor: "var(--border-color, #262626)",
            }}
          >
            {/* Step 1: Modality */}
            <div>
              <div
                className="text-xs font-bold uppercase tracking-wider mb-2.5 flex items-center gap-2"
                style={{ color: "var(--text-muted, #999999)" }}
              >
                <span className="tabular-nums" style={{ color: "var(--brand-color, #FA4860)" }}>
                  01.
                </span>
                <span>{t("stepModality")}</span>
              </div>
              <div
                className="grid grid-cols-3 gap-1 p-1 border"
                style={{
                  backgroundColor: "var(--global-bg, #000000)",
                  borderColor: "var(--border-color, #262626)",
                }}
              >
                {(
                  [
                    { id: "curated", label: t("modeCurated") },
                    { id: "performer", label: t("modePerformer") },
                    { id: "custom", label: t("modeCustom") },
                  ] as const
                ).map((item) => {
                  const isActive = mode === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setMode(item.id)}
                      className="px-2 py-2.5 text-xs font-bold uppercase tracking-wide transition-colors whitespace-nowrap truncate cursor-pointer"
                      style={{
                        backgroundColor: isActive
                          ? "var(--brand-color, #FA4860)"
                          : "transparent",
                        color: isActive
                          ? "var(--btn-primary-text, #FFFFFF)"
                          : "var(--text-muted, #999999)",
                      }}
                    >
                      {item.label}
                    </button>
                  )
                })}
              </div>

              {/* Modality sub-controls */}
              {mode === "curated" && (
                <div className="mt-4 space-y-2">
                  {curatedEditions.length > 0 ? (
                    curatedEditions.map((ed) => {
                      const isSel = activeEdition?.id === ed.id
                      return (
                        <button
                          key={ed.id}
                          type="button"
                          onClick={() => setSelectedEditionId(ed.id)}
                          className="w-full flex items-center gap-3 p-2.5 text-left border transition-colors cursor-pointer"
                          style={{
                            borderColor: isSel
                              ? "var(--brand-color, #FA4860)"
                              : "var(--border-color, #262626)",
                            backgroundColor: isSel
                              ? "var(--global-bg, #000000)"
                              : "transparent",
                          }}
                        >
                          {ed.coverImageUrl && (
                            <img
                              src={ed.coverImageUrl}
                              alt={ed.title}
                              referrerPolicy="no-referrer"
                              className="w-11 h-14 object-cover shrink-0"
                              style={{ backgroundColor: "var(--global-bg, #000000)" }}
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <div
                              className="text-sm font-bold truncate"
                              style={{ color: "var(--text-primary, #FFFFFF)" }}
                            >
                              {ed.title}
                            </div>
                            <div
                              className="text-xs truncate mt-0.5"
                              style={{ color: "var(--text-muted, #999999)" }}
                            >
                              {ed.subtitle || t("allStarsDefaultSubtitle")}
                            </div>
                          </div>
                          <div
                            className="text-sm font-extrabold tabular-nums shrink-0"
                            style={{ color: "var(--text-primary, #FFFFFF)" }}
                          >
                            {ed.price.toFixed(2)}€
                          </div>
                        </button>
                      )
                    })
                  ) : (
                    <div
                      className="p-3 border text-xs"
                      style={{
                        borderColor: "var(--border-color, #262626)",
                        backgroundColor: "var(--global-bg, #000000)",
                        color: "var(--text-secondary, #E0E0E0)",
                      }}
                    >
                      {t("allStarsAutoIncluded")}
                    </div>
                  )}
                </div>
              )}

              {mode === "performer" && (
                <div className="mt-4 space-y-2.5">
                  <label
                    className="block text-xs font-semibold"
                    style={{ color: "var(--text-muted, #999999)" }}
                  >
                    {t("selectPerformerLabel")}
                  </label>
                  <div className="grid grid-cols-2 gap-2 max-h-52 overflow-y-auto pr-1">
                    {performers.map((perf) => {
                      const isSel = selectedPerformer?.id === perf.id
                      return (
                        <button
                          key={perf.id}
                          type="button"
                          onClick={() => setSelectedPerformerId(perf.id)}
                          className="flex items-center gap-2.5 p-2 text-left border transition-colors cursor-pointer"
                          style={{
                            borderColor: isSel
                              ? "var(--brand-color, #FA4860)"
                              : "var(--border-color, #262626)",
                            backgroundColor: isSel
                              ? "var(--global-bg, #000000)"
                              : "transparent",
                          }}
                        >
                          {perf.profileImage ? (
                            <img
                              src={perf.profileImage}
                              alt={perf.name}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 object-cover shrink-0"
                              style={{ backgroundColor: "var(--global-bg, #000000)" }}
                            />
                          ) : (
                            <div
                              className="w-9 h-9 shrink-0"
                              style={{ backgroundColor: "var(--border-color, #262626)" }}
                            />
                          )}
                          <div className="min-w-0">
                            <div
                              className="text-xs font-bold truncate"
                              style={{ color: "var(--text-primary, #FFFFFF)" }}
                            >
                              {perf.name}
                            </div>
                            <div
                              className="text-[11px] tabular-nums"
                              style={{ color: "var(--text-muted, #999999)" }}
                            >
                              {perf.photoCount} {t("photosCount")}
                            </div>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {mode === "custom" && (
                <div
                  className="mt-4 space-y-3 border-t pt-3.5"
                  style={{ borderColor: "var(--border-color, #262626)" }}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span
                      className="font-semibold tabular-nums"
                      style={{ color: "var(--text-secondary, #E0E0E0)" }}
                    >
                      {filledCustomCount} / 13 {t("platesSelected")}
                    </span>
                    <button
                      type="button"
                      onClick={handleAutoFillCustom}
                      className="flex items-center gap-1.5 text-xs font-bold hover:underline cursor-pointer"
                      style={{ color: "var(--brand-color, #FA4860)" }}
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      <span>{t("autoFillMissing")}</span>
                    </button>
                  </div>

                  {/* Compact 13-slot interactive strip with click-to-edit AND drag-and-drop reorder */}
                  <div className="grid grid-cols-5 sm:grid-cols-7 gap-1.5">
                    {Array.from({ length: 13 }, (_, idx) => {
                      const slot = customSlots[idx]
                      const short = idx === 0 ? "POR" : String(idx).padStart(2, "0")
                      const isSwapping = swapFromSlot === idx
                      const isSelected = activePage === idx
                      const isDropTarget = dragOverSlot === idx && draggingSlot !== null && draggingSlot !== idx
                      return (
                        <button
                          key={idx}
                          type="button"
                          draggable
                          onDragStart={(e) => {
                            setDraggingSlot(idx)
                            e.dataTransfer.effectAllowed = "move"
                            e.dataTransfer.setData("text/plain", String(idx))
                          }}
                          onDragOver={(e) => {
                            e.preventDefault()
                            e.dataTransfer.dropEffect = "move"
                            if (dragOverSlot !== idx) setDragOverSlot(idx)
                          }}
                          onDragLeave={() => {
                            if (dragOverSlot === idx) setDragOverSlot(null)
                          }}
                          onDrop={(e) => {
                            e.preventDefault()
                            const from = draggingSlot ?? Number.parseInt(e.dataTransfer.getData("text/plain"), 10)
                            setDraggingSlot(null)
                            setDragOverSlot(null)
                            if (Number.isFinite(from) && from !== idx && from >= 0 && from <= 12) {
                              handleSwapSlots(from, idx)
                            }
                          }}
                          onDragEnd={() => {
                            setDraggingSlot(null)
                            setDragOverSlot(null)
                          }}
                          onClick={() => {
                            if (swapFromSlot !== null && swapFromSlot !== idx) {
                              handleSwapSlots(swapFromSlot, idx)
                            } else {
                              setActivePage(idx)
                              handleSelectSlotToEdit(idx)
                            }
                          }}
                          className={`relative aspect-[3/4] overflow-hidden border transition-all cursor-grab active:cursor-grabbing group ${
                            draggingSlot === idx ? "opacity-50 scale-95" : ""
                          }`}
                          style={{
                            borderColor: isDropTarget
                              ? "var(--brand-color, #FA4860)"
                              : isSwapping
                              ? "#D97706"
                              : isSelected
                              ? "var(--brand-color, #FA4860)"
                              : "var(--border-color, #262626)",
                            boxShadow: isDropTarget
                              ? "0 0 0 2px var(--brand-color, #FA4860)"
                              : isSwapping
                              ? "0 0 0 1px #D97706"
                              : "none",
                          }}
                        >
                          {slot?.imageUrl ? (
                            <img
                              src={slot.imageUrl}
                              alt={short}
                              referrerPolicy="no-referrer"
                              loading="lazy"
                              decoding="async"
                              draggable={false}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div
                              className="w-full h-full"
                              style={{ backgroundColor: "var(--global-bg, #000000)" }}
                            />
                          )}
                          <span className="absolute inset-x-0 bottom-0 bg-black/75 text-[9px] font-bold text-white text-center py-0.5 tabular-nums">
                            {short}
                          </span>
                        </button>
                      )
                    })}
                  </div>

                  <div
                    className="flex items-center justify-between gap-2 text-[11px]"
                    style={{ color: "var(--text-muted, #999999)" }}
                  >
                    <span>
                      {swapFromSlot !== null
                        ? t("swapTargetHint").replace(
                            "{slot}",
                            swapFromSlot === 0
                              ? t("coverLabel")
                              : getMonthName(swapFromSlot - 1, language)
                          )
                        : t("clickSlotToEditHint")}
                    </span>
                    {activePage <= 12 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSwapFromSlot(swapFromSlot === activePage ? null : activePage)
                        }
                        className="flex items-center gap-1 font-semibold hover:opacity-80 shrink-0 cursor-pointer"
                        style={{ color: "var(--text-primary, #FFFFFF)" }}
                      >
                        <ArrowLeftRight className="w-3 h-3" />
                        <span>{swapFromSlot !== null ? t("cancelSwap") : t("swapMonth")}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Step 2: Format & Editorial Finish */}
            <div
              className="pt-5 border-t space-y-4"
              style={{ borderColor: "var(--border-color, #262626)" }}
            >
              <div
                className="text-xs font-bold uppercase tracking-wider flex items-center gap-2"
                style={{ color: "var(--text-muted, #999999)" }}
              >
                <span className="tabular-nums" style={{ color: "var(--brand-color, #FA4860)" }}>
                  02.
                </span>
                <span>{t("stepFormatAndStyle")}</span>
              </div>

              {/* Orientation */}
              {campaign.allowVertical && campaign.allowHorizontal && (
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      {
                        id: "vertical",
                        title: t("formatVertical"),
                        sub: t("formatVerticalSub"),
                      },
                      {
                        id: "horizontal",
                        title: t("formatHorizontal"),
                        sub: t("formatHorizontalSub"),
                      },
                    ] as const
                  ).map((opt) => {
                    const isSel = orientation === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setOrientation(opt.id)}
                        className="p-3 text-left border transition-colors cursor-pointer"
                        style={{
                          borderColor: isSel
                            ? "var(--brand-color, #FA4860)"
                            : "var(--border-color, #262626)",
                          backgroundColor: isSel
                            ? "var(--global-bg, #000000)"
                            : "transparent",
                        }}
                      >
                        <div
                          className="text-xs font-bold"
                          style={{ color: "var(--text-primary, #FFFFFF)" }}
                        >
                          {opt.title}
                        </div>
                        <div
                          className="text-[11px] mt-0.5"
                          style={{ color: "var(--text-muted, #999999)" }}
                        >
                          {opt.sub}
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}

              {/* Theme (Noir Collector vs Galería Marfil) — live palette swatches */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTheme("noir")}
                  className="flex items-center gap-2.5 p-2.5 border text-left transition-colors cursor-pointer"
                  style={{
                    borderColor:
                      theme === "noir"
                        ? "var(--brand-color, #FA4860)"
                        : "var(--border-color, #262626)",
                    backgroundColor:
                      theme === "noir" ? "var(--global-bg, #000000)" : "transparent",
                  }}
                >
                  <span
                    className="w-5 h-5 border shrink-0 relative overflow-hidden"
                    style={{
                      backgroundColor: noirSwatch.bg,
                      borderColor: noirSwatch.hairline,
                    }}
                  >
                    <span
                      className="absolute inset-x-0 top-0 h-1"
                      style={{ backgroundColor: noirSwatch.accent }}
                    />
                  </span>
                  <div className="min-w-0">
                    <div
                      className="text-xs font-bold truncate"
                      style={{ color: "var(--text-primary, #FFFFFF)" }}
                    >
                      Noir Collector
                    </div>
                    <div
                      className="text-[10px] truncate"
                      style={{ color: "var(--text-muted, #999999)" }}
                    >
                      {t("themeNoirSub")}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setTheme("ivory")}
                  className="flex items-center gap-2.5 p-2.5 border text-left transition-colors cursor-pointer"
                  style={{
                    borderColor:
                      theme === "ivory"
                        ? "var(--brand-color, #FA4860)"
                        : "var(--border-color, #262626)",
                    backgroundColor:
                      theme === "ivory" ? "var(--global-bg, #000000)" : "transparent",
                  }}
                >
                  <span
                    className="w-5 h-5 border shrink-0 relative overflow-hidden"
                    style={{
                      backgroundColor: ivorySwatch.bg,
                      borderColor: ivorySwatch.hairline,
                    }}
                  >
                    <span
                      className="absolute inset-x-0 top-0 h-1"
                      style={{ backgroundColor: ivorySwatch.accent }}
                    />
                  </span>
                  <div className="min-w-0">
                    <div
                      className="text-xs font-bold truncate"
                      style={{ color: "var(--text-primary, #FFFFFF)" }}
                    >
                      Galería Marfil
                    </div>
                    <div
                      className="text-[10px] truncate"
                      style={{ color: "var(--text-muted, #999999)" }}
                    >
                      {t("themeIvorySub")}
                    </div>
                  </div>
                </button>
              </div>

              {/* Language & Week Start */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label
                    className="block text-[11px] font-semibold mb-1"
                    style={{ color: "var(--text-muted, #999999)" }}
                  >
                    {t("calendarLanguage")}
                  </label>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as CalendarLanguage)}
                    className="w-full h-9 px-2.5 text-xs border focus:outline-none"
                    style={inputStyle}
                  >
                    <option value="es">Español</option>
                    <option value="en">English</option>
                    <option value="fr">Français</option>
                    <option value="de">Deutsch</option>
                    <option value="pt">Português</option>
                    <option value="it">Italiano</option>
                  </select>
                </div>
                <div>
                  <label
                    className="block text-[11px] font-semibold mb-1"
                    style={{ color: "var(--text-muted, #999999)" }}
                  >
                    {t("weekStartLabel")}
                  </label>
                  <select
                    value={weekStart}
                    onChange={(e) => setWeekStart(e.target.value as CalendarWeekStart)}
                    className="w-full h-9 px-2.5 text-xs border focus:outline-none"
                    style={inputStyle}
                  >
                    <option value="monday">{t("weekMonday")}</option>
                    <option value="sunday">{t("weekSunday")}</option>
                  </select>
                </div>
              </div>

              {/* Cover Dedication */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    className="text-[11px] font-semibold"
                    style={{ color: "var(--text-muted, #999999)" }}
                  >
                    {t("dedicationLabel")}
                  </label>
                  <span
                    className="text-[10px] tabular-nums"
                    style={{ color: "var(--text-muted, #999999)" }}
                  >
                    {dedication.length}/80
                  </span>
                </div>
                <input
                  type="text"
                  maxLength={80}
                  value={dedication}
                  onChange={(e) => {
                    setDedication(e.target.value)
                    if (activePage !== 0 && e.target.value.length === 1) {
                      setActivePage(0)
                    }
                  }}
                  placeholder={t("dedicationPlaceholder")}
                  className="w-full h-9 px-3 text-xs border focus:outline-none"
                  style={inputStyle}
                />
              </div>
            </div>

            {/* Step 3: Pricing & Contiguous Purchase CTA */}
            <div
              className="pt-5 border-t space-y-4"
              style={{ borderColor: "var(--border-color, #262626)" }}
            >
              <div className="space-y-1.5 text-xs">
                <div
                  className="flex items-center justify-between"
                  style={{ color: "var(--text-secondary, #E0E0E0)" }}
                >
                  <span>{t("baseEditionPrice")}</span>
                  <span className="tabular-nums font-medium">{pricing.base.toFixed(2)}€</span>
                </div>
                {mode === "custom" && pricing.supplement > 0 && (
                  <div
                    className="flex items-center justify-between"
                    style={{ color: "var(--text-secondary, #E0E0E0)" }}
                  >
                    <span>{t("customSupplementLabel")}</span>
                    <span className="tabular-nums font-medium">
                      +{pricing.supplement.toFixed(2)}€
                    </span>
                  </div>
                )}
                {pricing.vipSaving > 0 && (
                  <div className="flex items-center justify-between text-emerald-500 font-semibold">
                    <span>
                      {t("vipDiscountApplied")} (-{vipDiscountPercent}%)
                    </span>
                    <span className="tabular-nums">-{pricing.vipSaving.toFixed(2)}€</span>
                  </div>
                )}
                <div
                  className="flex items-center justify-between"
                  style={{ color: "var(--text-muted, #999999)" }}
                >
                  <span>{t("shippingLabel")}</span>
                  <span>{t("instantDigitalFree")}</span>
                </div>
                <div
                  className="flex items-baseline justify-between pt-2.5 border-t"
                  style={{ borderColor: "var(--border-color, #262626)" }}
                >
                  <span
                    className="text-sm font-bold uppercase tracking-wide"
                    style={{ color: "var(--text-primary, #FFFFFF)" }}
                  >
                    {t("totalLabel")}
                  </span>
                  <span
                    className="text-2xl font-black tabular-nums"
                    style={{ color: "var(--text-primary, #FFFFFF)" }}
                  >
                    {pricing.finalPrice.toFixed(2)}€
                  </span>
                </div>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={submitting !== null || (mode === "custom" && filledCustomCount < 13)}
                  onClick={() => handleSubmit("buy")}
                  className="w-full h-12 flex items-center justify-center gap-2 text-xs sm:text-sm font-extrabold uppercase tracking-wider disabled:opacity-50 transition-opacity hover:opacity-90 cursor-pointer"
                  style={primaryBtnStyle}
                >
                  {submitting === "buy" ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>{t("buyNowDigital")}</span>
                </button>
                <button
                  type="button"
                  disabled={submitting !== null || (mode === "custom" && filledCustomCount < 13)}
                  onClick={() => handleSubmit("cart")}
                  className="w-full h-11 flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-wider border disabled:opacity-50 transition-opacity hover:opacity-80 cursor-pointer"
                  style={secondaryBtnStyle}
                >
                  {submitting === "cart" ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ShoppingBag className="w-4 h-4" />
                  )}
                  <span>{t("addToCartLabel")}</span>
                </button>
              </div>

              <p
                className="text-[11px] leading-relaxed"
                style={{ color: "var(--text-muted, #999999)" }}
              >
                {t("deliveryGuarantee")}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Photo Picker Modal for Customizer */}
      {pickerSlot !== null && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-4xl max-h-[86vh] border flex flex-col overflow-hidden"
            style={{
              backgroundColor: "var(--surface-bg, #1A1A1A)",
              borderColor: "var(--border-color, #262626)",
              color: "var(--text-primary, #FFFFFF)",
            }}
          >
            {/* Modal Header */}
            <div
              className="flex items-center justify-between gap-4 px-5 py-4 border-b"
              style={{ borderColor: "var(--border-color, #262626)" }}
            >
              <div>
                <h2
                  className="text-base font-extrabold uppercase tracking-tight"
                  style={{ color: "var(--text-primary, #FFFFFF)" }}
                >
                  {t("choosePhotoFor")}{" "}
                  <span style={{ color: "var(--brand-color, #FA4860)" }}>
                    {pickerSlot === 0
                      ? t("coverLabel")
                      : `${String(pickerSlot).padStart(2, "0")} · ${getMonthName(
                          pickerSlot - 1,
                          language
                        )}`}
                  </span>
                </h2>
                <p
                  className="text-xs mt-0.5"
                  style={{ color: "var(--text-muted, #999999)" }}
                >
                  {t("photoPickerHint")}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {customSlots[pickerSlot] && (
                  <button
                    type="button"
                    onClick={() => {
                      handleClearCustomSlot(pickerSlot)
                      setPickerSlot(null)
                    }}
                    className="px-3 py-1.5 text-xs font-semibold border transition-opacity hover:opacity-80 cursor-pointer"
                    style={{
                      borderColor: "var(--border-color, #262626)",
                      color: "var(--text-secondary, #E0E0E0)",
                    }}
                  >
                    {t("clearSlot")}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPickerSlot(null)}
                  aria-label="Cerrar"
                  className="w-9 h-9 flex items-center justify-center border transition-opacity hover:opacity-80 cursor-pointer"
                  style={{
                    borderColor: "var(--border-color, #262626)",
                    color: "var(--text-primary, #FFFFFF)",
                  }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Tabs & Search */}
            <div
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b"
              style={{
                backgroundColor: "var(--global-bg, #000000)",
                borderColor: "var(--border-color, #262626)",
              }}
            >
              <div
                className="flex items-center gap-1 p-0.5 border"
                style={{
                  backgroundColor: "var(--surface-bg, #1A1A1A)",
                  borderColor: "var(--border-color, #262626)",
                }}
              >
                <button
                  type="button"
                  onClick={() => setPickerTab("curated")}
                  className="px-3.5 py-1.5 text-xs font-bold uppercase tracking-wide transition-colors cursor-pointer"
                  style={{
                    backgroundColor:
                      pickerTab === "curated" ? "var(--brand-color, #FA4860)" : "transparent",
                    color:
                      pickerTab === "curated"
                        ? "var(--btn-primary-text, #FFFFFF)"
                        : "var(--text-muted, #999999)",
                  }}
                >
                  {t("tabOfficialSelection")} ({curatedPhotos.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPickerTab("performers")}
                  className="px-3.5 py-1.5 text-xs font-bold uppercase tracking-wide transition-colors cursor-pointer"
                  style={{
                    backgroundColor:
                      pickerTab === "performers" ? "var(--brand-color, #FA4860)" : "transparent",
                    color:
                      pickerTab === "performers"
                        ? "var(--btn-primary-text, #FFFFFF)"
                        : "var(--text-muted, #999999)",
                  }}
                >
                  {t("tabBrowsePerformers")} ({performers.length})
                </button>
              </div>

              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search
                  className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2"
                  style={{ color: "var(--text-muted, #999999)" }}
                />
                <input
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder={t("searchPerformerPlaceholder")}
                  className="w-full h-9 pl-8 pr-3 text-xs border focus:outline-none"
                  style={inputStyle}
                />
              </div>
            </div>

            {/* Modal Content (paginated 24 at a time + lazy image decoding) */}
            <div className="flex-1 overflow-y-auto p-5">
              {pickerTab === "curated" ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {filteredCuratedPhotos.slice(0, curatedVisibleCount).map((photo) => {
                      const isCurrent = customSlots[pickerSlot]?.photoId === photo.id
                      return (
                        <button
                          key={photo.id}
                          type="button"
                          onClick={() => handleAssignPhotoToSlot(pickerSlot, photo)}
                          className="group relative aspect-[3/4] overflow-hidden border text-left cursor-pointer"
                          style={{
                            borderColor: isCurrent
                              ? "var(--brand-color, #FA4860)"
                              : "var(--border-color, #262626)",
                            boxShadow: isCurrent ? "0 0 0 1px var(--brand-color, #FA4860)" : "none",
                          }}
                        >
                          <img
                            src={photo.imageUrl}
                            alt={photo.performerName}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                          />
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-2.5 pt-8">
                            <div className="text-xs font-bold text-white truncate">
                              {photo.performerName}
                            </div>
                          </div>
                          {isCurrent && (
                            <span
                              className="absolute top-2 right-2 w-6 h-6 flex items-center justify-center"
                              style={{
                                backgroundColor: "var(--brand-color, #FA4860)",
                                color: "var(--btn-primary-text, #FFFFFF)",
                              }}
                            >
                              <Check className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                  {filteredCuratedPhotos.length > curatedVisibleCount && (
                    <div className="mt-5 flex justify-center">
                      <button
                        type="button"
                        onClick={() => setCuratedVisibleCount((c) => c + 24)}
                        className="px-5 py-2.5 text-xs font-bold uppercase tracking-wider border transition-opacity hover:opacity-80 cursor-pointer"
                        style={secondaryBtnStyle}
                      >
                        {t("loadMorePhotos")} ({filteredCuratedPhotos.length - curatedVisibleCount})
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
                  <div className="md:col-span-4 space-y-1.5 max-h-[54vh] overflow-y-auto pr-1">
                    {filteredPerformersForPicker.map((perf) => {
                      const activePerf = activePickerPerformer?.id === perf.id
                      return (
                        <button
                          key={perf.id}
                          type="button"
                          onClick={() => setPickerPerformerId(perf.id)}
                          className="w-full flex items-center gap-2.5 p-2 text-left border transition-colors cursor-pointer"
                          style={{
                            borderColor: activePerf
                              ? "var(--brand-color, #FA4860)"
                              : "var(--border-color, #262626)",
                            backgroundColor: activePerf
                              ? "var(--global-bg, #000000)"
                              : "transparent",
                          }}
                        >
                          {perf.profileImage ? (
                            <img
                              src={perf.profileImage}
                              alt={perf.name}
                              referrerPolicy="no-referrer"
                              loading="lazy"
                              decoding="async"
                              className="w-9 h-9 object-cover shrink-0"
                              style={{ backgroundColor: "var(--global-bg, #000000)" }}
                            />
                          ) : (
                            <div
                              className="w-9 h-9 shrink-0"
                              style={{ backgroundColor: "var(--border-color, #262626)" }}
                            />
                          )}
                          <div className="min-w-0">
                            <div
                              className="text-xs font-bold truncate"
                              style={{ color: "var(--text-primary, #FFFFFF)" }}
                            >
                              {perf.name}
                            </div>
                            <div
                              className="text-[11px] tabular-nums"
                              style={{ color: "var(--text-muted, #999999)" }}
                            >
                              {perf.photoCount} {t("photosCount")}
                            </div>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                  <div className="md:col-span-8">
                    {(() => {
                      const activePerfId = activePickerPerformer?.id || ""
                      const activePhotos =
                        (activePerfId && loadedPerformerGalleries[activePerfId]) ||
                        activePickerPerformer?.photos ||
                        []
                      return (
                        <>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 content-start">
                            {activePhotos.slice(0, performerVisibleCount).map((photo) => {
                              const isCurrent = customSlots[pickerSlot]?.photoId === photo.id
                              return (
                                <button
                                  key={photo.id}
                                  type="button"
                                  onClick={() => handleAssignPhotoToSlot(pickerSlot, photo)}
                                  className="group relative aspect-[3/4] overflow-hidden border cursor-pointer"
                                  style={{
                                    borderColor: isCurrent
                                      ? "var(--brand-color, #FA4860)"
                                      : "var(--border-color, #262626)",
                                    boxShadow: isCurrent ? "0 0 0 1px var(--brand-color, #FA4860)" : "none",
                                  }}
                                >
                                  <img
                                    src={photo.imageUrl}
                                    alt={photo.performerName}
                                    referrerPolicy="no-referrer"
                                    loading="lazy"
                                    decoding="async"
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                  />
                                  {isCurrent && (
                                    <span
                                      className="absolute top-2 right-2 w-6 h-6 flex items-center justify-center"
                                      style={{
                                        backgroundColor: "var(--brand-color, #FA4860)",
                                        color: "var(--btn-primary-text, #FFFFFF)",
                                      }}
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                    </span>
                                  )}
                                </button>
                              )
                            })}
                          </div>
                          {loadingPerformerGallery && (
                            <div
                              className="mt-4 flex items-center justify-center gap-2 text-xs"
                              style={{ color: "var(--text-muted, #999999)" }}
                            >
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            </div>
                          )}
                          {activePhotos.length > performerVisibleCount && (
                            <div className="mt-5 flex justify-center">
                              <button
                                type="button"
                                onClick={() => setPerformerVisibleCount((c) => c + 24)}
                                className="px-5 py-2.5 text-xs font-bold uppercase tracking-wider border transition-opacity hover:opacity-80 cursor-pointer"
                                style={secondaryBtnStyle}
                              >
                                {t("loadMorePhotos")} ({activePhotos.length - performerVisibleCount})
                              </button>
                            </div>
                          )}
                        </>
                      )
                    })()}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
