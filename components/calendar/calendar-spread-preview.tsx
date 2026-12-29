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
import {
  DEFAULT_CALENDAR_SITE_THEME,
  resolveCalendarSheetPalette,
  type CalendarSiteTheme,
} from "@/lib/calendar-theme"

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
  siteTheme?: CalendarSiteTheme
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

export const CalendarSpreadPreview = React.memo(function CalendarSpreadPreview({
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
  siteTheme = DEFAULT_CALENDAR_SITE_THEME,
  labels,
}: CalendarSpreadPreviewProps) {
  const [viewMode, setViewMode] = React.useState<"single" | "grid">("single")
  const preloadedUrlsRef = React.useRef<Set<string>>(new Set())

  const isHorizontal = orientation === "horizontal"
  const copy = CALENDAR_EDITORIAL_COPY[language] || CALENDAR_EDITORIAL_COPY.es
  const palette = React.useMemo(
    () => resolveCalendarSheetPalette(theme, siteTheme),
    [theme, siteTheme]
  )

  const brandUpper = (siteTheme.brandName || "BUKKAKERY").toUpperCase()
  const paperBg = palette.bg
  const panelBg = palette.panelBg
  const ink = palette.ink
  const muted = palette.muted
  const subtle = palette.subtle
  const hairline = palette.hairline
  const accent = palette.accent
  const lineColor = palette.lineColor
  const sheetFontStyle: React.CSSProperties = {
    fontFamily: "var(--global-font, Montserrat, sans-serif)",
  }

  const getSlot = (idx: number): CalendarSlotItem | null => slots[idx] || null

  // Silently preload adjacent page photos so flipping spreads is instant with zero flash
  React.useEffect(() => {
    if (typeof window === "undefined") return
    const neighbors = [
      activePage > 0 ? activePage - 1 : 12,
      activePage < 12 ? activePage + 1 : 0,
      activePage < 11 ? activePage + 2 : 1,
    ]
    for (const idx of neighbors) {
      const url = slots[idx]?.imageUrl
      if (!url || preloadedUrlsRef.current.has(url)) continue
      preloadedUrlsRef.current.add(url)
      const img = new window.Image()
      img.decoding = "async"
      img.referrerPolicy = "no-referrer"
      img.src = url
    }
  }, [activePage, slots])

  // Keyboard arrow navigation between pages (when not focused in an input/modal)
  React.useEffect(() => {
    if (viewMode !== "single") return
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return
      if (document.querySelector('[role="dialog"]')) return
      if (e.key === "ArrowLeft") {
        e.preventDefault()
        onChangePage(activePage > 0 ? activePage - 1 : 13)
      } else if (e.key === "ArrowRight") {
        e.preventDefault()
        onChangePage(activePage < 13 ? activePage + 1 : 0)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [activePage, onChangePage, viewMode])

  const pageLabel =
    activePage === 0
      ? labels.cover
      : activePage === 13
      ? labels.backCover
      : `${String(activePage).padStart(2, "0")} · ${getMonthName(activePage - 1, language).toUpperCase()}`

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
          loading="eager"
          decoding="async"
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-4 text-center">
          <ImagePlus className="w-6 h-6" style={{ color: subtle }} />
          <span className="text-[11px] font-medium tracking-wide" style={{ color: muted }}>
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
          className="text-[10px] sm:text-xs font-extrabold tracking-[0.26em] uppercase -rotate-12 opacity-20 select-none px-3 py-1"
          style={{ color: palette.isDarkSheet ? "#FFFFFF" : "#000000" }}
        >
          {brandUpper} · {year}
        </span>
      </div>

      {isCustomMode && onSelectSlotToEdit && (
        <button
          type="button"
          onClick={() => onSelectSlotToEdit(slotIndex)}
          className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-white transition-opacity hover:opacity-90 cursor-pointer"
          style={{
            backgroundColor: "var(--btn-primary-bg, var(--brand-color, #FA4860))",
            color: "var(--btn-primary-text, #FFFFFF)",
            borderRadius: "var(--btn-primary-radius, 0px)",
          }}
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
        {/* Weekday header band mirroring the PDF */}
        <div
          className="grid grid-cols-7 py-1.5 mb-1.5"
          style={{
            backgroundColor: panelBg,
            borderTop: `1px solid ${hairline}`,
            borderBottom: `1px solid ${hairline}`,
          }}
        >
          {grid.weekdays.map((wd, idx) => {
            const isSun =
              (weekStart === "monday" && idx === 6) || (weekStart === "sunday" && idx === 0)
            return (
              <div
                key={`${wd}-${idx}`}
                className="text-center font-bold uppercase tracking-wider tabular-nums"
                style={{
                  fontSize: compact ? "8px" : "9px",
                  color: isSun ? accent : muted,
                }}
              >
                {wd}
              </div>
            )
          })}
        </div>
        <div className={`grid ${compact ? "gap-y-0.5" : "gap-y-1"}`}>
          {grid.weeks.map((week, wIdx) => (
            <div
              key={wIdx}
              className="grid grid-cols-7 py-0.5"
              style={{
                borderBottom:
                  wIdx < grid.weeks.length - 1 ? `1px solid ${hairline}` : "none",
              }}
            >
              {week.map((cell, cIdx) => (
                <div
                  key={cIdx}
                  className="text-center tabular-nums leading-tight"
                  style={{
                    fontSize: compact ? "10px" : "12px",
                    fontWeight: cell.isSunday ? 800 : 500,
                    color: cell.day === null ? "transparent" : cell.isSunday ? accent : ink,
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
          <div className="w-full h-full flex flex-col justify-between p-5 sm:p-7" style={sheetFontStyle}>
            <div>
              <div
                className="flex items-center justify-between pb-2.5 mb-4"
                style={{ borderBottom: `1px solid ${hairline}` }}
              >
                <span className="inline-flex items-center gap-2 text-[11px] font-black tracking-tight uppercase" style={{ color: ink }}>
                  <span className="w-1.5 h-3 inline-block shrink-0" style={{ backgroundColor: accent }} />
                  {brandUpper}
                </span>
                <span className="text-[8.5px] font-bold uppercase tracking-[0.14em]" style={{ color: muted }}>
                  {copy.collectorEdition}
                </span>
              </div>
              {renderPhotoBox(coverSlot, 0, "w-full aspect-[4/4.3]")}
            </div>

            <div className="pt-4">
              <div className="flex items-center gap-3">
                <div
                  className="text-5xl sm:text-6xl font-black leading-none tracking-tight tabular-nums"
                  style={{ color: ink }}
                >
                  {year}
                </div>
                <span className="w-8 h-1 inline-block shrink-0" style={{ backgroundColor: accent }} />
              </div>
              <div
                className="text-sm sm:text-base font-extrabold uppercase tracking-tight mt-2 leading-snug truncate"
                style={{ color: ink }}
              >
                {editionTitle}
              </div>
              {dedication.trim() ? (
                <p
                  className="italic text-xs sm:text-sm font-medium mt-1 truncate"
                  style={{ color: accent }}
                >
                  “{dedication.trim()}”
                </p>
              ) : coverSlot?.performerName ? (
                <p
                  className="text-[9.5px] font-bold tracking-[0.14em] uppercase mt-1.5"
                  style={{ color: muted }}
                >
                  {copy.featuring} {coverSlot.performerName}
                </p>
              ) : null}

              <div
                className="flex items-center justify-between pt-2.5 mt-4 text-[8.5px] font-bold uppercase tracking-[0.12em]"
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
        <div className="w-full h-full grid grid-cols-12 gap-5 p-5 sm:p-7" style={sheetFontStyle}>
          <div className="col-span-7 h-full">
            {renderPhotoBox(coverSlot, 0, "w-full h-full")}
          </div>
          <div className="col-span-5 flex flex-col justify-between py-1">
            <div className="pb-3" style={{ borderBottom: `1px solid ${hairline}` }}>
              <div className="inline-flex items-center gap-2 text-[11px] font-black tracking-tight uppercase" style={{ color: ink }}>
                <span className="w-1.5 h-3 inline-block shrink-0" style={{ backgroundColor: accent }} />
                {brandUpper}
              </div>
              <div className="text-[8px] font-bold uppercase tracking-[0.14em] mt-1" style={{ color: muted }}>
                {copy.collectorEdition}
              </div>
            </div>

            <div>
              <div
                className="text-5xl sm:text-6xl font-black leading-none tracking-tight tabular-nums"
                style={{ color: ink }}
              >
                {year}
              </div>
              <div className="w-9 h-1 mt-2.5 mb-2.5" style={{ backgroundColor: accent }} />
              <div
                className="text-sm sm:text-base font-extrabold uppercase tracking-tight leading-snug"
                style={{ color: ink }}
              >
                {editionTitle}
              </div>
              {dedication.trim() && (
                <p
                  className="italic text-xs sm:text-sm font-medium mt-2"
                  style={{ color: accent }}
                >
                  “{dedication.trim()}”
                </p>
              )}
            </div>

            <div
              className="pt-2.5 flex items-center justify-between text-[8px] font-bold uppercase tracking-[0.12em]"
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
        <div className="w-full h-full flex flex-col justify-between p-5 sm:p-7" style={sheetFontStyle}>
          <div className="text-center pb-3" style={{ borderBottom: `1px solid ${hairline}` }}>
            <div className="flex items-center gap-3">
              <div className="flex-1 h-px" style={{ backgroundColor: lineColor }} />
              <div
                className="text-base sm:text-lg font-extrabold uppercase tracking-wider shrink-0"
                style={{ color: ink }}
              >
                {copy.indexTitle} · {year}
              </div>
              <div className="flex-1 h-px" style={{ backgroundColor: lineColor }} />
            </div>
            <div className="text-[8.5px] font-bold tracking-[0.14em] uppercase mt-1" style={{ color: muted }}>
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
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                    )}
                  </div>
                  <div className="flex items-baseline gap-1 text-[8.5px] leading-tight truncate">
                    <span className="font-extrabold tabular-nums" style={{ color: accent }}>
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <span className="font-bold uppercase tracking-tight truncate" style={{ color: ink }}>
                      {getMonthName(idx, language)}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>

          <div
            className="flex items-center justify-between pt-2.5 text-[8px] font-bold uppercase tracking-[0.12em]"
            style={{ borderTop: `1px solid ${hairline}`, color: subtle }}
          >
            <span>{brandUpper}</span>
            <span>{copy.collectorEdition}</span>
          </div>
        </div>
      )
    }

    // PAGES 1..12 — MONTHLY SPREAD
    const monthIdx0 = activePage - 1
    const monthNumStr = String(activePage).padStart(2, "0")
    const monthName = getMonthName(monthIdx0, language).toUpperCase()
    const slot = getSlot(activePage)

    if (!isHorizontal) {
      // A4 Vertical Monthly Plate
      return (
        <div className="w-full h-full flex flex-col justify-between p-5 sm:p-7" style={sheetFontStyle}>
          {renderPhotoBox(slot, activePage, "w-full aspect-[4/4.2]")}

          <div className="mt-4 flex-1 flex flex-col justify-between">
            <div>
              <div
                className="relative flex items-end justify-between pb-2 mb-3"
                style={{ borderBottom: `1px solid ${hairline}` }}
              >
                <div className="flex items-baseline gap-2">
                  <span className="text-xs font-extrabold tabular-nums" style={{ color: accent }}>
                    {monthNumStr}
                  </span>
                  <span
                    className="text-xl sm:text-2xl font-black uppercase tracking-tight leading-none"
                    style={{ color: ink }}
                  >
                    {monthName}
                  </span>
                </div>
                <div className="text-right">
                  {slot?.performerName && (
                    <div
                      className="text-[8px] font-bold tracking-[0.12em] uppercase"
                      style={{ color: muted }}
                    >
                      {copy.featuring} {slot.performerName}
                    </div>
                  )}
                  <div className="text-[10px] font-extrabold tabular-nums" style={{ color: subtle }}>
                    {year}
                  </div>
                </div>
                <span
                  className="absolute left-0 -bottom-px w-8 h-0.5"
                  style={{ backgroundColor: accent }}
                />
              </div>
              {renderMonthGridHtml(monthIdx0)}
            </div>

            <div
              className="flex items-center justify-between pt-2 mt-2 text-[7.5px] font-bold uppercase tracking-[0.12em]"
              style={{ color: subtle }}
            >
              <span className="truncate">{brandUpper} · {editionTitle}</span>
              <span className="tabular-nums shrink-0">{monthNumStr} / 12</span>
            </div>
          </div>
        </div>
      )
    }

    // A4 Horizontal Monthly Plate (60% photo left / 40% calendar right)
    return (
      <div className="w-full h-full grid grid-cols-12 gap-5 p-4 sm:p-6" style={sheetFontStyle}>
        <div className="col-span-7 h-full">
          {renderPhotoBox(slot, activePage, "w-full h-full")}
        </div>
        <div className="col-span-5 flex flex-col justify-between py-1">
          <div>
            <div className="flex items-start justify-between">
              <span
                className="text-3xl sm:text-4xl font-black leading-none tabular-nums"
                style={{ color: accent }}
              >
                {monthNumStr}
              </span>
              <span className="text-[10px] font-extrabold tabular-nums pt-1" style={{ color: subtle }}>
                {year}
              </span>
            </div>
            <div
              className="text-lg sm:text-xl font-black uppercase tracking-tight mt-1.5 leading-tight"
              style={{ color: ink }}
            >
              {monthName}
            </div>
            <div
              className="relative mt-1 pb-2.5 mb-3"
              style={{ borderBottom: `1px solid ${hairline}` }}
            >
              {slot?.performerName && (
                <div
                  className="text-[8px] font-bold tracking-[0.12em] uppercase"
                  style={{ color: muted }}
                >
                  {copy.featuring} {slot.performerName}
                </div>
              )}
              <span
                className="absolute left-0 -bottom-px w-7 h-0.5"
                style={{ backgroundColor: accent }}
              />
            </div>
            {renderMonthGridHtml(monthIdx0, true)}
          </div>

          <div
            className="flex items-center justify-between pt-2 text-[8px] font-bold uppercase tracking-[0.12em]"
            style={{ borderTop: `1px solid ${hairline}`, color: subtle }}
          >
            <span>{brandUpper}</span>
            <span className="tabular-nums">{monthNumStr} / 12</span>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full" style={sheetFontStyle}>
      {/* Proofing Table Toolbar */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b"
        style={{ borderColor: "var(--border-color, #262626)" }}
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={goPrev}
            aria-label="Anterior"
            className="w-9 h-9 flex items-center justify-center border transition-opacity hover:opacity-80 cursor-pointer"
            style={{
              borderColor: "var(--border-color, #262626)",
              backgroundColor: "var(--global-bg, #000000)",
              color: "var(--text-primary, #FFFFFF)",
            }}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="px-2 min-w-[148px] text-center">
            <div
              className="text-xs font-bold uppercase tracking-wide"
              style={{ color: "var(--text-primary, #FFFFFF)" }}
            >
              {pageLabel}
            </div>
            <div
              className="text-[11px] tabular-nums"
              style={{ color: "var(--text-muted, #999999)" }}
            >
              {labels.pageOf
                .replace("{current}", String(activePage + 1))
                .replace("{total}", "14")}
            </div>
          </div>
          <button
            type="button"
            onClick={goNext}
            aria-label="Siguiente"
            className="w-9 h-9 flex items-center justify-center border transition-opacity hover:opacity-80 cursor-pointer"
            style={{
              borderColor: "var(--border-color, #262626)",
              backgroundColor: "var(--global-bg, #000000)",
              color: "var(--text-primary, #FFFFFF)",
            }}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* View Mode Switcher */}
        <div
          className="flex items-center p-0.5 border"
          style={{
            backgroundColor: "var(--global-bg, #000000)",
            borderColor: "var(--border-color, #262626)",
          }}
        >
          <button
            type="button"
            onClick={() => setViewMode("single")}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold uppercase tracking-wide transition-colors whitespace-nowrap cursor-pointer"
            style={{
              backgroundColor:
                viewMode === "single" ? "var(--brand-color, #FA4860)" : "transparent",
              color:
                viewMode === "single"
                  ? "var(--btn-primary-text, #FFFFFF)"
                  : "var(--text-muted, #999999)",
            }}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>{labels.singleView}</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("grid")}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold uppercase tracking-wide transition-colors whitespace-nowrap cursor-pointer"
            style={{
              backgroundColor:
                viewMode === "grid" ? "var(--brand-color, #FA4860)" : "transparent",
              color:
                viewMode === "grid"
                  ? "var(--btn-primary-text, #FFFFFF)"
                  : "var(--text-muted, #999999)",
            }}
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
            className="w-full shadow-2xl transition-all duration-200 overflow-hidden relative"
            style={{
              backgroundColor: paperBg,
              maxWidth: isHorizontal ? "680px" : "460px",
              aspectRatio: isHorizontal ? "1.414 / 1" : "1 / 1.414",
              border: `1px solid ${hairline}`,
            }}
          >
            {/* Top signature brand bar matching the PDF 1:1 */}
            <div
              className="absolute inset-x-0 top-0 h-[3px] z-10 pointer-events-none"
              style={{ backgroundColor: accent }}
            />
            {renderSinglePage()}
          </div>

          <p
            className="mt-4 text-[11px] tracking-wide text-center"
            style={{ color: "var(--text-muted, #999999)" }}
          >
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
                    className="px-2 py-1.5 text-[11px] font-bold tabular-nums transition-colors border cursor-pointer"
                    style={
                      isSelected
                        ? {
                            backgroundColor: "var(--brand-color, #FA4860)",
                            color: "var(--btn-primary-text, #FFFFFF)",
                            borderColor: "var(--brand-color, #FA4860)",
                          }
                        : isMissing
                        ? {
                            backgroundColor: "transparent",
                            color: "#D97706",
                            borderColor: "#D97706",
                          }
                        : {
                            backgroundColor: "var(--global-bg, #000000)",
                            color: "var(--text-muted, #999999)",
                            borderColor: "var(--border-color, #262626)",
                          }
                    }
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
                : `${String(idx).padStart(2, "0")} · ${getMonthName(idx - 1, language).toUpperCase()}`
            const isActive = activePage === idx
            return (
              <div
                key={idx}
                className="group border transition-colors"
                style={{
                  borderColor: isActive
                    ? "var(--brand-color, #FA4860)"
                    : "var(--border-color, #262626)",
                  backgroundColor: "var(--global-bg, #000000)",
                }}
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
                  <div
                    className="w-full aspect-[4/4.5] overflow-hidden relative"
                    style={{ backgroundColor: "var(--surface-bg, #1A1A1A)" }}
                  >
                    {slot?.imageUrl ? (
                      <img
                        src={slot.imageUrl}
                        alt={label}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                    ) : (
                      <div
                        className="w-full h-full flex items-center justify-center"
                        style={{ color: "var(--text-muted, #999999)" }}
                      >
                        <ImagePlus className="w-5 h-5" />
                      </div>
                    )}
                    {isCustomMode && (
                      <span
                        className="absolute bottom-1.5 right-1.5 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide"
                        style={{
                          backgroundColor: "var(--brand-color, #FA4860)",
                          color: "var(--btn-primary-text, #FFFFFF)",
                        }}
                      >
                        {labels.changePhoto}
                      </span>
                    )}
                  </div>
                  <div className="p-2.5">
                    <div
                      className="text-xs font-bold truncate"
                      style={{ color: "var(--text-primary, #FFFFFF)" }}
                    >
                      {label}
                    </div>
                    <div
                      className="text-[11px] truncate mt-0.5"
                      style={{ color: "var(--text-muted, #999999)" }}
                    >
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
})
