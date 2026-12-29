"use client"

import * as React from "react"
import { ChevronLeft, ChevronRight, Grid3X3, BookOpen, ImagePlus } from "lucide-react"
import type {
  CalendarLanguage,
  CalendarOrientation,
  CalendarSlotItem,
  CalendarTheme,
  CalendarWeekStart,
} from "@/lib/calendar-config"
import { CALENDAR_EDITORIAL_COPY, buildMonthGrid, getMonthName } from "@/lib/calendar-grid"

interface CalendarSpreadPreviewProps {
  year: number
  editionTitle: string
  orientation: CalendarOrientation
  theme: CalendarTheme
  language: CalendarLanguage
  weekStart: CalendarWeekStart
  dedication: string
  slots: Array<CalendarSlotItem | null> // length 13 (0=cover, 1..12=months)
  activePage: number // 0=cover, 1..12=months, 13=back cover
  onChangePage: (page: number) => void
  isCustomMode: boolean
  onSelectSlotToEdit?: (slotIndex: number) => void
  serifClassName?: string
  labels: {
    cover: string
    backCover: string
    singleView: string
    gridView: string
    watermark: string
    changePhoto: string
    emptySlot: string
    pageOf: string
  }
}

export function CalendarSpreadPreview({
  year,
  editionTitle,
  orientation,
  theme,
  language,
  weekStart,
  dedication,
  slots,
  activePage,
  onChangePage,
  isCustomMode,
  onSelectSlotToEdit,
  serifClassName = "font-serif",
  labels,
}: CalendarSpreadPreviewProps) {
  const [viewMode, setViewMode] = React.useState<"single" | "grid">("single")

  const isHorizontal = orientation === "horizontal"
  const isIvory = theme === "ivory"
  const copy = CALENDAR_EDITORIAL_COPY[language] || CALENDAR_EDITORIAL_COPY.es

  const paperBg = isIvory ? "#FAF8F4" : "#111113"
  const panelBg = isIvory ? "#EFECE5" : "#1A1A1E"
  const ink = isIvory ? "#141416" : "#F5F3EF"
  const muted = isIvory ? "#6B6760" : "#A6A39E"
  const subtle = isIvory ? "#918C84" : "#73706C"
  const hairline = isIvory ? "#D6D1C7" : "#2D2D33"

  const getSlot = (idx: number): CalendarSlotItem | null => slots[idx] || null

  const pageLabel =
    activePage === 0
      ? labels.cover
      : activePage === 13
      ? labels.backCover
      : `${String(activePage).padStart(2, "0")} · ${getMonthName(activePage - 1, language)}`

  const goPrev = () => onChangePage(activePage > 0 ? activePage - 1 : 13)
  const goNext = () => onChangePage(activePage < 13 ? activePage + 1 : 0)

  const renderPhotoBox = (slot: CalendarSlotItem | null, slotIndex: number, className: string) => (
    <div
      className={`relative overflow-hidden select-none group ${className}`}
      style={{ backgroundColor: panelBg, border: `1px solid ${hairline}` }}
    >
      {slot?.imageUrl ? (
        <img
          src={slot.imageUrl}
          alt={slot.performerName || `Lámina ${slotIndex}`}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-4 text-center">
          <ImagePlus className="w-6 h-6" style={{ color: subtle }} />
          <span className="text-[11px] tracking-wide" style={{ color: muted }}>
            {labels.emptySlot}
          </span>
        </div>
      )}

      {/* Discreet preview protection watermark */}
      <div
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
        aria-hidden="true"
      >
        <span
          className="text-[10px] sm:text-xs font-medium tracking-[0.28em] uppercase -rotate-12 opacity-20 select-none px-3 py-1"
          style={{ color: isIvory ? "#000000" : "#FFFFFF" }}
        >
          BUKKAKERY · {year}
        </span>
      </div>

      {isCustomMode && onSelectSlotToEdit && (
        <button
          type="button"
          onClick={() => onSelectSlotToEdit(slotIndex)}
          className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium tracking-wide bg-black/80 text-white border border-white/20 hover:bg-[#FA4860] hover:border-[#FA4860] transition-colors cursor-pointer"
        >
          <ImagePlus className="w-3.5 h-3.5" />
          <span>{labels.changePhoto}</span>
        </button>
      )}
    </div>
  )

  const renderMonthGridHtml = (monthIdx0: number, compact = false) => {
    const grid = buildMonthGrid(year, monthIdx0, language, weekStart)
    return (
      <div className="w-full">
        <div
          className="grid grid-cols-7 pb-1.5 mb-1.5"
          style={{ borderBottom: `1px solid ${hairline}` }}
        >
          {grid.weekdays.map((wd, idx) => {
            const isSun =
              (weekStart === "monday" && idx === 6) || (weekStart === "sunday" && idx === 0)
            return (
              <div
                key={`${wd}-${idx}`}
                className="text-center font-semibold tracking-wider tabular-nums"
                style={{
                  fontSize: compact ? "8px" : "9.5px",
                  color: isSun ? "#FA4860" : subtle,
                }}
              >
                {wd}
              </div>
            )
          })}
        </div>
        <div className={`grid ${compact ? "gap-y-1" : "gap-y-1.5"}`}>
          {grid.weeks.map((week, wIdx) => (
            <div key={wIdx} className="grid grid-cols-7">
              {week.map((cell, cIdx) => (
                <div
                  key={cIdx}
                  className="text-center tabular-nums leading-tight"
                  style={{
                    fontSize: compact ? "10px" : "12px",
                    fontWeight: cell.isSunday ? 700 : 400,
                    color: cell.day === null ? "transparent" : cell.isSunday ? "#FA4860" : ink,
                  }}
                >
                  {cell.day ?? "·"}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    )
  }

  const renderSinglePage = () => {
    // PAGE 0 — COVER
    if (activePage === 0) {
      const coverSlot = getSlot(0)
      if (!isHorizontal) {
        return (
          <div className="w-full h-full flex flex-col justify-between p-5 sm:p-7">
            <div>
              <div
                className="flex items-center justify-between pb-2.5 mb-4"
                style={{ borderBottom: `1px solid ${hairline}` }}
              >
                <span className="text-[10px] font-bold tracking-[0.22em]" style={{ color: ink }}>
                  BUKKAKERY
                </span>
                <span className="text-[8.5px] tracking-[0.16em]" style={{ color: muted }}>
                  {copy.collectorEdition}
                </span>
              </div>
              {renderPhotoBox(coverSlot, 0, "w-full aspect-[4/4.35]")}
            </div>

            <div className="pt-4">
              <div
                className={`${serifClassName} text-5xl sm:text-6xl font-semibold leading-none tracking-tight tabular-nums`}
                style={{ color: ink }}
              >
                {year}
              </div>
              <div
                className={`${serifClassName} text-lg sm:text-xl mt-1.5 leading-snug truncate`}
                style={{ color: ink }}
              >
                {editionTitle}
              </div>
              {dedication.trim() ? (
                <p
                  className={`${serifClassName} italic text-xs sm:text-sm mt-1 truncate`}
                  style={{ color: "#FA4860" }}
                >
                  “{dedication.trim()}”
                </p>
              ) : coverSlot?.performerName ? (
                <p
                  className="text-[10px] tracking-[0.16em] uppercase mt-1.5"
                  style={{ color: muted }}
                >
                  {copy.featuring} {coverSlot.performerName}
                </p>
              ) : null}

              <div
                className="flex items-center justify-between pt-2.5 mt-4 text-[8.5px] tracking-[0.14em]"
                style={{ borderTop: `1px solid ${hairline}`, color: subtle }}
              >
                <span>{copy.twelvePlates}</span>
                <span>A4 VERTICAL</span>
              </div>
            </div>
          </div>
        )
      }

      // Horizontal Cover
      return (
        <div className="w-full h-full grid grid-cols-12 gap-5 p-5 sm:p-7">
          <div className="col-span-7 h-full">
            {renderPhotoBox(coverSlot, 0, "w-full h-full")}
          </div>
          <div className="col-span-5 flex flex-col justify-between py-1">
            <div className="pb-3" style={{ borderBottom: `1px solid ${hairline}` }}>
              <div className="text-[11px] font-bold tracking-[0.22em]" style={{ color: ink }}>
                BUKKAKERY
              </div>
              <div className="text-[8.5px] tracking-[0.16em] mt-1" style={{ color: muted }}>
                {copy.collectorEdition}
              </div>
            </div>

            <div>
              <div
                className={`${serifClassName} text-6xl sm:text-7xl font-semibold leading-none tracking-tight tabular-nums`}
                style={{ color: ink }}
              >
                {year}
              </div>
              <div
                className={`${serifClassName} text-lg sm:text-xl mt-2 leading-snug`}
                style={{ color: ink }}
              >
                {editionTitle}
              </div>
              {dedication.trim() && (
                <p
                  className={`${serifClassName} italic text-xs sm:text-sm mt-2`}
                  style={{ color: "#FA4860" }}
                >
                  “{dedication.trim()}”
                </p>
              )}
            </div>

            <div
              className="pt-2.5 flex items-center justify-between text-[8px] tracking-[0.14em]"
              style={{ borderTop: `1px solid ${hairline}`, color: subtle }}
            >
              <span>{copy.twelvePlates}</span>
              <span>A4</span>
            </div>
          </div>
        </div>
      )
    }

    // PAGE 13 — BACK COVER / CONTACT SHEET INDEX
    if (activePage === 13) {
      return (
        <div className="w-full h-full flex flex-col justify-between p-5 sm:p-7">
          <div className="text-center pb-3" style={{ borderBottom: `1px solid ${hairline}` }}>
            <div
              className={`${serifClassName} text-xl sm:text-2xl font-semibold`}
              style={{ color: ink }}
            >
              {copy.indexTitle} · {year}
            </div>
            <div className="text-[9px] tracking-[0.14em] uppercase mt-1" style={{ color: muted }}>
              {editionTitle}
            </div>
          </div>

          <div
            className={`grid ${
              isHorizontal ? "grid-cols-4 gap-2.5" : "grid-cols-3 gap-2.5"
            } my-3 flex-1 items-center`}
          >
            {Array.from({ length: 12 }, (_, idx) => {
              const slot = getSlot(idx + 1)
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onChangePage(idx + 1)}
                  className="text-left group cursor-pointer"
                >
                  <div
                    className="w-full aspect-square overflow-hidden mb-1"
                    style={{ backgroundColor: panelBg, border: `1px solid ${hairline}` }}
                  >
                    {slot?.imageUrl && (
                      <img
                        src={slot.imageUrl}
                        alt={getMonthName(idx, language)}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                    )}
                  </div>
                  <div className="flex items-baseline gap-1 text-[9px] leading-tight truncate">
                    <span className="font-bold tabular-nums" style={{ color: "#FA4860" }}>
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <span className={`${serifClassName} font-semibold truncate`} style={{ color: ink }}>
                      {getMonthName(idx, language)}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>

          <div
            className="flex items-center justify-between pt-2.5 text-[8.5px] tracking-[0.14em]"
            style={{ borderTop: `1px solid ${hairline}`, color: subtle }}
          >
            <span>BUKKAKERY.COM</span>
            <span>{copy.collectorEdition}</span>
          </div>
        </div>
      )
    }

    // PAGES 1..12 — MONTHLY SPREAD
    const monthIdx0 = activePage - 1
    const monthNumStr = String(activePage).padStart(2, "0")
    const monthName = getMonthName(monthIdx0, language)
    const slot = getSlot(activePage)

    if (!isHorizontal) {
      // A4 Vertical Monthly Plate
      return (
        <div className="w-full h-full flex flex-col justify-between p-5 sm:p-7">
          {renderPhotoBox(slot, activePage, "w-full aspect-[4/4.35]")}

          <div className="mt-4 flex-1 flex flex-col justify-between">
            <div>
              <div
                className="flex items-end justify-between pb-2 mb-3"
                style={{ borderBottom: `1px solid ${hairline}` }}
              >
                <div className="flex items-baseline gap-2">
                  <span className="text-xs font-bold tabular-nums" style={{ color: "#FA4860" }}>
                    {monthNumStr}
                  </span>
                  <span
                    className={`${serifClassName} text-2xl sm:text-3xl font-semibold leading-none`}
                    style={{ color: ink }}
                  >
                    {monthName}
                  </span>
                </div>
                <div className="text-right">
                  {slot?.performerName && (
                    <div
                      className="text-[8.5px] tracking-[0.14em] uppercase"
                      style={{ color: muted }}
                    >
                      {copy.featuring} {slot.performerName}
                    </div>
                  )}
                  <div className="text-[10px] font-semibold tabular-nums" style={{ color: subtle }}>
                    {year}
                  </div>
                </div>
              </div>
              {renderMonthGridHtml(monthIdx0)}
            </div>

            <div
              className="flex items-center justify-between pt-2 mt-2 text-[8px] tracking-[0.14em]"
              style={{ color: subtle }}
            >
              <span className="truncate">BUKKAKERY · {editionTitle}</span>
              <span className="tabular-nums shrink-0">{monthNumStr} / 12</span>
            </div>
          </div>
        </div>
      )
    }

    // A4 Horizontal Monthly Plate (60% photo left / 40% calendar right)
    return (
      <div className="w-full h-full grid grid-cols-12 gap-5 p-4 sm:p-6">
        <div className="col-span-7 h-full">
          {renderPhotoBox(slot, activePage, "w-full h-full")}
        </div>
        <div className="col-span-5 flex flex-col justify-between py-1">
          <div>
            <div className="flex items-start justify-between">
              <span
                className={`${serifClassName} text-4xl sm:text-5xl font-semibold leading-none tabular-nums`}
                style={{ color: "#FA4860" }}
              >
                {monthNumStr}
              </span>
              <span className="text-[10px] font-semibold tabular-nums pt-1" style={{ color: subtle }}>
                {year}
              </span>
            </div>
            <div
              className={`${serifClassName} text-xl sm:text-2xl font-semibold mt-1.5 leading-tight`}
              style={{ color: ink }}
            >
              {monthName}
            </div>
            {slot?.performerName && (
              <div
                className="text-[8.5px] tracking-[0.14em] uppercase mt-1 pb-3 mb-3"
                style={{ color: muted, borderBottom: `1px solid ${hairline}` }}
              >
                {copy.featuring} {slot.performerName}
              </div>
            )}
            {!slot?.performerName && (
              <div className="mt-2.5 mb-3" style={{ borderBottom: `1px solid ${hairline}` }} />
            )}
            {renderMonthGridHtml(monthIdx0, true)}
          </div>

          <div
            className="flex items-center justify-between pt-2 text-[8px] tracking-[0.14em]"
            style={{ borderTop: `1px solid ${hairline}`, color: subtle }}
          >
            <span>BUKKAKERY</span>
            <span className="tabular-nums">{monthNumStr} / 12</span>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full">
      {/* Proofing Table Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={goPrev}
            aria-label="Anterior"
            className="w-9 h-9 flex items-center justify-center border border-white/15 text-neutral-300 hover:text-white hover:border-white/40 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="px-2 min-w-[140px] text-center">
            <div className="text-xs font-medium text-white tracking-wide">{pageLabel}</div>
            <div className="text-[11px] text-neutral-400 tabular-nums">
              {labels.pageOf
                .replace("{current}", String(activePage + 1))
                .replace("{total}", "14")}
            </div>
          </div>
          <button
            type="button"
            onClick={goNext}
            aria-label="Siguiente"
            className="w-9 h-9 flex items-center justify-center border border-white/15 text-neutral-300 hover:text-white hover:border-white/40 transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* View Mode Switcher */}
        <div className="flex items-center p-0.5 bg-white/5 border border-white/10">
          <button
            type="button"
            onClick={() => setViewMode("single")}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === "single"
                ? "bg-white text-neutral-950"
                : "text-neutral-400 hover:text-white"
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>{labels.singleView}</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("grid")}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === "grid"
                ? "bg-white text-neutral-950"
                : "text-neutral-400 hover:text-white"
            }`}
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            <span>{labels.gridView}</span>
          </button>
        </div>
      </div>

      {/* Main Proofing Canvas */}
      {viewMode === "single" ? (
        <div className="flex-1 flex flex-col items-center justify-center py-6 sm:py-8">
          <div
            className="w-full shadow-2xl transition-all duration-200 overflow-hidden"
            style={{
              backgroundColor: paperBg,
              maxWidth: isHorizontal ? "680px" : "460px",
              aspectRatio: isHorizontal ? "1.414 / 1" : "1 / 1.414",
              border: `1px solid ${hairline}`,
            }}
          >
            {renderSinglePage()}
          </div>

          <p className="mt-4 text-[11px] text-neutral-500 tracking-wide text-center">
            {labels.watermark}
          </p>

          {/* Compact 14-page filmstrip selector */}
          <div className="mt-5 w-full overflow-x-auto pb-1">
            <div className="flex items-center justify-start sm:justify-center gap-1.5 min-w-max mx-auto">
              {[
                { page: 0, short: "POR" },
                ...Array.from({ length: 12 }, (_, i) => ({
                  page: i + 1,
                  short: String(i + 1).padStart(2, "0"),
                })),
                { page: 13, short: "IND" },
              ].map((item) => {
                const isSelected = activePage === item.page
                const slot = item.page <= 12 ? getSlot(item.page) : null
                const isMissing = isCustomMode && item.page <= 12 && !slot
                return (
                  <button
                    key={item.page}
                    type="button"
                    onClick={() => onChangePage(item.page)}
                    className={`px-2 py-1.5 text-[11px] font-medium tabular-nums transition-colors border cursor-pointer ${
                      isSelected
                        ? "bg-[#FA4860] text-white border-[#FA4860]"
                        : isMissing
                        ? "bg-transparent text-amber-400 border-amber-400/40 hover:border-amber-400"
                        : "bg-white/[0.03] text-neutral-400 border-white/10 hover:text-white hover:border-white/30"
                    }`}
                  >
                    {item.short}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      ) : (
        /* 13-Slot Contact Sheet Overview */
        <div className="py-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {Array.from({ length: 13 }, (_, idx) => {
            const slot = getSlot(idx)
            const label =
              idx === 0
                ? labels.cover
                : `${String(idx).padStart(2, "0")} · ${getMonthName(idx - 1, language)}`
            return (
              <div
                key={idx}
                className={`group border transition-colors ${
                  activePage === idx
                    ? "border-[#FA4860] bg-white/[0.06]"
                    : "border-white/10 bg-white/[0.02] hover:border-white/30"
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onChangePage(idx)
                    if (isCustomMode && onSelectSlotToEdit) {
                      onSelectSlotToEdit(idx)
                    } else {
                      setViewMode("single")
                    }
                  }}
                  className="w-full text-left cursor-pointer"
                >
                  <div className="w-full aspect-[4/4.5] bg-neutral-900 overflow-hidden relative">
                    {slot?.imageUrl ? (
                      <img
                        src={slot.imageUrl}
                        alt={label}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-neutral-500">
                        <ImagePlus className="w-5 h-5" />
                      </div>
                    )}
                    {isCustomMode && (
                      <span className="absolute bottom-1.5 right-1.5 px-2 py-0.5 text-[10px] font-medium bg-black/80 text-white border border-white/15">
                        {labels.changePhoto}
                      </span>
                    )}
                  </div>
                  <div className="p-2.5">
                    <div className="text-xs font-medium text-white truncate">{label}</div>
                    <div className="text-[11px] text-neutral-400 truncate mt-0.5">
                      {slot?.performerName || labels.emptySlot}
                    </div>
                  </div>
                </button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
