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
import { useTranslations } from "@/components/locale-provider"
import { CalendarSpreadPreview } from "./calendar-spread-preview"
import {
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
  serifClassName: string
}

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
  serifClassName,
}: CalendarStudioClientProps) {
  const t = useTranslations("calendar")
  const router = useRouter()

  const { active, campaign, vipDiscountPercent, editions, curatedPhotos, performers, defaultAllStarsSlots } =
    initialData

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
  const [language, setLanguage] = React.useState<CalendarLanguage>("es")
  const [weekStart, setWeekStart] = React.useState<CalendarWeekStart>("monday")
  const [dedication, setDedication] = React.useState("")
  const [activePage, setActivePage] = React.useState(0)

  // Customizer 13-slot state (initialized with All-Stars so user sees a complete luxury spread immediately and can swap any slot)
  const [customSlots, setCustomSlots] = React.useState<Array<CalendarSlotItem | null>>(() => {
    const arr: Array<CalendarSlotItem | null> = Array.from({ length: 13 }, () => null)
    for (const s of defaultAllStarsSlots) {
      if (s.slot >= 0 && s.slot <= 12) arr[s.slot] = s
    }
    return arr
  })

  // Photo picker modal state for Custom mode
  const [pickerSlot, setPickerSlot] = React.useState<number | null>(null)
  const [pickerTab, setPickerTab] = React.useState<"curated" | "performers">("curated")
  const [pickerPerformerId, setPickerPerformerId] = React.useState<string>(
    performers[0]?.id || ""
  )
  const [pickerSearch, setPickerSearch] = React.useState("")
  const [swapFromSlot, setSwapFromSlot] = React.useState<number | null>(null)

  const [submitting, setSubmitting] = React.useState<"cart" | "buy" | null>(null)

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

  // Closed Campaign Screen
  if (!active) {
    return (
      <main className="min-h-[70vh] bg-[#0E0E10] text-[#F5F3EF] flex items-center justify-center px-4 py-20">
        <div className="max-w-xl w-full text-center border border-white/10 p-10 sm:p-14 bg-[#141416]">
          <p className="text-xs tracking-[0.2em] uppercase text-neutral-400">
            {t("closedEyebrow")} · {campaign.year}
          </p>
          <h1
            className={`${serifClassName} text-3xl sm:text-5xl font-semibold mt-4 text-balance`}
          >
            {t("closedTitle")}
          </h1>
          <p className="text-sm sm:text-base text-neutral-400 mt-4 leading-relaxed">
            {t("closedDescription")}
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/shop"
              className="px-6 py-3 text-sm font-medium bg-[#FA4860] text-white hover:bg-[#e03d54] transition-colors"
            >
              {t("visitShop")}
            </Link>
            <Link
              href="/my-account/payment-history"
              className="px-6 py-3 text-sm font-medium border border-white/20 text-white hover:border-white/50 transition-colors"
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
    <main className="min-h-screen bg-[#0E0E10] text-[#F5F3EF]">
      {/* Editorial Header */}
      <section className="border-b border-white/10">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 py-10 sm:py-12">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-400 tracking-wide">
                <span>{campaign.year}</span>
                <span aria-hidden="true">·</span>
                <span>{t("specFormat")}</span>
                <span aria-hidden="true">·</span>
                <span>{t("specPages")}</span>
                <span aria-hidden="true">·</span>
                <span>{t("specInstant")}</span>
              </div>
              <h1
                className={`${serifClassName} text-3xl sm:text-5xl font-semibold tracking-tight mt-3 text-balance text-white`}
              >
                {campaign.campaignTitle}
              </h1>
              <p className="text-sm sm:text-base text-neutral-400 mt-3 leading-relaxed max-w-xl">
                {campaign.campaignSubtitle}
              </p>
            </div>

            <div className="flex items-center gap-6 text-xs text-neutral-400 shrink-0">
              <div>
                <div className="text-neutral-500">{t("officialFrom")}</div>
                <div className="text-lg font-semibold text-white tabular-nums mt-0.5">
                  {campaign.basePrice.toFixed(2)}€
                </div>
              </div>
              <div className="h-8 w-px bg-white/10" aria-hidden="true" />
              <div>
                <div className="text-neutral-500">{t("customEditionLabel")}</div>
                <div className="text-lg font-semibold text-white tabular-nums mt-0.5">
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
          <div className="lg:col-span-7 bg-[#141416] border border-white/10 p-5 sm:p-7">
            <CalendarSpreadPreview
              year={campaign.year}
              editionTitle={displayTitle}
              orientation={orientation}
              theme={theme}
              language={language}
              weekStart={weekStart}
              dedication={dedication}
              slots={displaySlots}
              activePage={activePage}
              onChangePage={setActivePage}
              isCustomMode={mode === "custom"}
              onSelectSlotToEdit={(slotIdx) => setPickerSlot(slotIdx)}
              serifClassName={serifClassName}
              labels={{
                cover: t("coverLabel"),
                backCover: t("backCoverLabel"),
                singleView: t("singleView"),
                gridView: t("gridView"),
                watermark: t("previewWatermarkNotice"),
                changePhoto: t("changePhoto"),
                emptySlot: t("emptySlot"),
                pageOf: t("pageOf"),
              }}
            />
          </div>

          {/* RIGHT 5 COLS — CONTIGUOUS STUDIO & PURCHASE MODULE */}
          <div className="lg:col-span-5 lg:sticky lg:top-24 space-y-6 bg-[#141416] border border-white/10 p-5 sm:p-7">
            {/* Step 1: Modality */}
            <div>
              <div className="text-xs font-medium text-neutral-400 tracking-wide mb-2.5">
                01. {t("stepModality")}
              </div>
              <div className="grid grid-cols-3 gap-1 p-1 bg-white/[0.04] border border-white/10">
                {(
                  [
                    { id: "curated", label: t("modeCurated") },
                    { id: "performer", label: t("modePerformer") },
                    { id: "custom", label: t("modeCustom") },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setMode(item.id)}
                    className={`px-2 py-2.5 text-xs font-medium transition-colors whitespace-nowrap truncate cursor-pointer ${
                      mode === item.id
                        ? "bg-white text-neutral-950"
                        : "text-neutral-400 hover:text-white"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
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
                          className={`w-full flex items-center gap-3 p-2.5 text-left border transition-colors cursor-pointer ${
                            isSel
                              ? "border-[#FA4860] bg-white/[0.05]"
                              : "border-white/10 hover:border-white/30"
                          }`}
                        >
                          {ed.coverImageUrl && (
                            <img
                              src={ed.coverImageUrl}
                              alt={ed.title}
                              referrerPolicy="no-referrer"
                              className="w-11 h-14 object-cover shrink-0 bg-neutral-900"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-medium text-white truncate">
                              {ed.title}
                            </div>
                            <div className="text-xs text-neutral-400 truncate mt-0.5">
                              {ed.subtitle || t("allStarsDefaultSubtitle")}
                            </div>
                          </div>
                          <div className="text-sm font-semibold text-white tabular-nums shrink-0">
                            {ed.price.toFixed(2)}€
                          </div>
                        </button>
                      )
                    })
                  ) : (
                    <div className="p-3 border border-white/10 bg-white/[0.02] text-xs text-neutral-300">
                      {t("allStarsAutoIncluded")}
                    </div>
                  )}
                </div>
              )}

              {mode === "performer" && (
                <div className="mt-4 space-y-2.5">
                  <label className="block text-xs text-neutral-400">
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
                          className={`flex items-center gap-2.5 p-2 text-left border transition-colors cursor-pointer ${
                            isSel
                              ? "border-[#FA4860] bg-white/[0.06]"
                              : "border-white/10 hover:border-white/30"
                          }`}
                        >
                          {perf.profileImage ? (
                            <img
                              src={perf.profileImage}
                              alt={perf.name}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 object-cover shrink-0 bg-neutral-900"
                            />
                          ) : (
                            <div className="w-9 h-9 bg-neutral-800 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-white truncate">
                              {perf.name}
                            </div>
                            <div className="text-[11px] text-neutral-400 tabular-nums">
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
                <div className="mt-4 space-y-3 border-t border-white/10 pt-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-neutral-300 tabular-nums">
                      {filledCustomCount} / 13 {t("platesSelected")}
                    </span>
                    <button
                      type="button"
                      onClick={handleAutoFillCustom}
                      className="flex items-center gap-1.5 text-xs font-medium text-[#FA4860] hover:underline cursor-pointer"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      <span>{t("autoFillMissing")}</span>
                    </button>
                  </div>

                  {/* Compact 13-slot interactive strip to edit or swap months */}
                  <div className="grid grid-cols-5 sm:grid-cols-7 gap-1.5">
                    {Array.from({ length: 13 }, (_, idx) => {
                      const slot = customSlots[idx]
                      const short = idx === 0 ? "POR" : String(idx).padStart(2, "0")
                      const isSwapping = swapFromSlot === idx
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            if (swapFromSlot !== null && swapFromSlot !== idx) {
                              handleSwapSlots(swapFromSlot, idx)
                            } else {
                              setActivePage(idx)
                              setPickerSlot(idx)
                            }
                          }}
                          className={`relative aspect-[3/4] overflow-hidden border transition-colors cursor-pointer group ${
                            isSwapping
                              ? "border-amber-400 ring-1 ring-amber-400"
                              : activePage === idx
                              ? "border-[#FA4860]"
                              : "border-white/15 hover:border-white/40"
                          }`}
                        >
                          {slot?.imageUrl ? (
                            <img
                              src={slot.imageUrl}
                              alt={short}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full bg-neutral-900" />
                          )}
                          <span className="absolute inset-x-0 bottom-0 bg-black/75 text-[9px] font-semibold text-white text-center py-0.5 tabular-nums">
                            {short}
                          </span>
                        </button>
                      )
                    })}
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-400">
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
                        className="flex items-center gap-1 text-neutral-300 hover:text-white shrink-0 cursor-pointer"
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
            <div className="pt-5 border-t border-white/10 space-y-4">
              <div className="text-xs font-medium text-neutral-400 tracking-wide">
                02. {t("stepFormatAndStyle")}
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
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setOrientation(opt.id)}
                      className={`p-3 text-left border transition-colors cursor-pointer ${
                        orientation === opt.id
                          ? "border-[#FA4860] bg-white/[0.06]"
                          : "border-white/10 hover:border-white/30"
                      }`}
                    >
                      <div className="text-xs font-semibold text-white">{opt.title}</div>
                      <div className="text-[11px] text-neutral-400 mt-0.5">{opt.sub}</div>
                    </button>
                  ))}
                </div>
              )}

              {/* Theme (Noir Collector vs Galería Marfil) */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTheme("noir")}
                  className={`flex items-center gap-2.5 p-2.5 border text-left transition-colors cursor-pointer ${
                    theme === "noir"
                      ? "border-[#FA4860] bg-white/[0.06]"
                      : "border-white/10 hover:border-white/30"
                  }`}
                >
                  <span className="w-5 h-5 bg-[#111113] border border-white/30 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-white truncate">Noir Collector</div>
                    <div className="text-[10px] text-neutral-400 truncate">{t("themeNoirSub")}</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setTheme("ivory")}
                  className={`flex items-center gap-2.5 p-2.5 border text-left transition-colors cursor-pointer ${
                    theme === "ivory"
                      ? "border-[#FA4860] bg-white/[0.06]"
                      : "border-white/10 hover:border-white/30"
                  }`}
                >
                  <span className="w-5 h-5 bg-[#FAF8F4] border border-neutral-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-white truncate">Galería Marfil</div>
                    <div className="text-[10px] text-neutral-400 truncate">
                      {t("themeIvorySub")}
                    </div>
                  </div>
                </button>
              </div>

              {/* Language & Week Start */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-neutral-400 mb-1">
                    {t("calendarLanguage")}
                  </label>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as CalendarLanguage)}
                    className="w-full h-9 px-2.5 text-xs bg-[#0E0E10] text-white border border-white/15 focus:outline-none focus:border-[#FA4860]"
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
                  <label className="block text-[11px] text-neutral-400 mb-1">
                    {t("weekStartLabel")}
                  </label>
                  <select
                    value={weekStart}
                    onChange={(e) => setWeekStart(e.target.value as CalendarWeekStart)}
                    className="w-full h-9 px-2.5 text-xs bg-[#0E0E10] text-white border border-white/15 focus:outline-none focus:border-[#FA4860]"
                  >
                    <option value="monday">{t("weekMonday")}</option>
                    <option value="sunday">{t("weekSunday")}</option>
                  </select>
                </div>
              </div>

              {/* Cover Dedication */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] text-neutral-400">{t("dedicationLabel")}</label>
                  <span className="text-[10px] text-neutral-500 tabular-nums">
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
                  className="w-full h-9 px-3 text-xs bg-[#0E0E10] text-white placeholder:text-neutral-600 border border-white/15 focus:outline-none focus:border-[#FA4860]"
                />
              </div>
            </div>

            {/* Step 3: Pricing & Contiguous Purchase CTA */}
            <div className="pt-5 border-t border-white/10 space-y-4">
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-neutral-300">
                  <span>{t("baseEditionPrice")}</span>
                  <span className="tabular-nums">{pricing.base.toFixed(2)}€</span>
                </div>
                {mode === "custom" && pricing.supplement > 0 && (
                  <div className="flex items-center justify-between text-neutral-300">
                    <span>{t("customSupplementLabel")}</span>
                    <span className="tabular-nums">+{pricing.supplement.toFixed(2)}€</span>
                  </div>
                )}
                {pricing.vipSaving > 0 && (
                  <div className="flex items-center justify-between text-emerald-400">
                    <span>
                      {t("vipDiscountApplied")} (-{vipDiscountPercent}%)
                    </span>
                    <span className="tabular-nums">-{pricing.vipSaving.toFixed(2)}€</span>
                  </div>
                )}
                <div className="flex items-center justify-between text-neutral-400">
                  <span>{t("shippingLabel")}</span>
                  <span>{t("instantDigitalFree")}</span>
                </div>
                <div className="flex items-baseline justify-between pt-2.5 border-t border-white/10">
                  <span className="text-sm font-semibold text-white">{t("totalLabel")}</span>
                  <span className="text-2xl font-bold text-white tabular-nums">
                    {pricing.finalPrice.toFixed(2)}€
                  </span>
                </div>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={submitting !== null || (mode === "custom" && filledCustomCount < 13)}
                  onClick={() => handleSubmit("buy")}
                  className="w-full h-12 flex items-center justify-center gap-2 text-sm font-semibold bg-[#FA4860] text-white hover:bg-[#e03d54] disabled:opacity-50 transition-colors cursor-pointer"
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
                  className="w-full h-11 flex items-center justify-center gap-2 text-xs font-medium border border-white/20 text-white hover:border-white/50 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {submitting === "cart" ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ShoppingBag className="w-4 h-4" />
                  )}
                  <span>{t("addToCartLabel")}</span>
                </button>
              </div>

              <p className="text-[11px] text-neutral-500 leading-relaxed">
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
          <div className="w-full max-w-4xl max-h-[86vh] bg-[#141416] border border-white/15 flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/10">
              <div>
                <h2 className="text-base font-semibold text-white">
                  {t("choosePhotoFor")}{" "}
                  <span className="text-[#FA4860]">
                    {pickerSlot === 0
                      ? t("coverLabel")
                      : `${String(pickerSlot).padStart(2, "0")} · ${getMonthName(
                          pickerSlot - 1,
                          language
                        )}`}
                  </span>
                </h2>
                <p className="text-xs text-neutral-400 mt-0.5">{t("photoPickerHint")}</p>
              </div>
              <div className="flex items-center gap-2">
                {customSlots[pickerSlot] && (
                  <button
                    type="button"
                    onClick={() => {
                      handleClearCustomSlot(pickerSlot)
                      setPickerSlot(null)
                    }}
                    className="px-3 py-1.5 text-xs text-neutral-400 hover:text-white border border-white/10 cursor-pointer"
                  >
                    {t("clearSlot")}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPickerSlot(null)}
                  aria-label="Cerrar"
                  className="w-9 h-9 flex items-center justify-center border border-white/15 text-neutral-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Tabs & Search */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-white/10 bg-[#0E0E10]">
              <div className="flex items-center gap-1 p-0.5 bg-white/5 border border-white/10">
                <button
                  type="button"
                  onClick={() => setPickerTab("curated")}
                  className={`px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    pickerTab === "curated"
                      ? "bg-white text-neutral-950"
                      : "text-neutral-400 hover:text-white"
                  }`}
                >
                  {t("tabOfficialSelection")} ({curatedPhotos.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPickerTab("performers")}
                  className={`px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    pickerTab === "performers"
                      ? "bg-white text-neutral-950"
                      : "text-neutral-400 hover:text-white"
                  }`}
                >
                  {t("tabBrowsePerformers")} ({performers.length})
                </button>
              </div>

              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder={t("searchPerformerPlaceholder")}
                  className="w-full h-9 pl-8 pr-3 text-xs bg-[#141416] text-white placeholder:text-neutral-500 border border-white/15 focus:outline-none focus:border-[#FA4860]"
                />
              </div>
            </div>

            {/* Modal Content */}
            <div className="flex-1 overflow-y-auto p-5">
              {pickerTab === "curated" ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {filteredCuratedPhotos.map((photo) => {
                    const isCurrent = customSlots[pickerSlot]?.photoId === photo.id
                    return (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() => handleAssignPhotoToSlot(pickerSlot, photo)}
                        className={`group relative aspect-[3/4] overflow-hidden border text-left cursor-pointer ${
                          isCurrent
                            ? "border-[#FA4860] ring-1 ring-[#FA4860]"
                            : "border-white/10 hover:border-white/40"
                        }`}
                      >
                        <img
                          src={photo.imageUrl}
                          alt={photo.performerName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                        />
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-2.5 pt-8">
                          <div className="text-xs font-medium text-white truncate">
                            {photo.performerName}
                          </div>
                        </div>
                        {isCurrent && (
                          <span className="absolute top-2 right-2 w-6 h-6 bg-[#FA4860] text-white flex items-center justify-center">
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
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
                          className={`w-full flex items-center gap-2.5 p-2 text-left border transition-colors cursor-pointer ${
                            activePerf
                              ? "border-[#FA4860] bg-white/[0.06]"
                              : "border-white/10 hover:border-white/30"
                          }`}
                        >
                          {perf.profileImage ? (
                            <img
                              src={perf.profileImage}
                              alt={perf.name}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 object-cover shrink-0 bg-neutral-900"
                            />
                          ) : (
                            <div className="w-9 h-9 bg-neutral-800 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-white truncate">
                              {perf.name}
                            </div>
                            <div className="text-[11px] text-neutral-400 tabular-nums">
                              {perf.photoCount} {t("photosCount")}
                            </div>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                  <div className="md:col-span-8 grid grid-cols-2 sm:grid-cols-3 gap-3 content-start">
                    {(activePickerPerformer?.photos || []).map((photo) => {
                      const isCurrent = customSlots[pickerSlot]?.photoId === photo.id
                      return (
                        <button
                          key={photo.id}
                          type="button"
                          onClick={() => handleAssignPhotoToSlot(pickerSlot, photo)}
                          className={`group relative aspect-[3/4] overflow-hidden border cursor-pointer ${
                            isCurrent
                              ? "border-[#FA4860] ring-1 ring-[#FA4860]"
                              : "border-white/10 hover:border-white/40"
                          }`}
                        >
                          <img
                            src={photo.imageUrl}
                            alt={photo.performerName}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                          />
                          {isCurrent && (
                            <span className="absolute top-2 right-2 w-6 h-6 bg-[#FA4860] text-white flex items-center justify-center">
                              <Check className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </button>
                      )
                    })}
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
