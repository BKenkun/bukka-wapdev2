import type { CalendarTheme } from "./calendar-config"

export interface CalendarSiteTheme {
  brandName: string
  fontFamily: string
  brandColor: string
  brandColorHover: string
  accentColor: string
  backgroundColor: string
  surfaceBg: string
  borderColor: string
  textPrimary: string
  textSecondary: string
  textMuted: string
  sectionHeaderLineColor: string
  buttonRadiusPx: number
  isLightSiteTheme: boolean
}

export interface ResolvedCalendarSheetPalette {
  bg: string
  panelBg: string
  ink: string
  muted: string
  subtle: string
  hairline: string
  accent: string
  lineColor: string
  isDarkSheet: boolean
}

export const DEFAULT_CALENDAR_SITE_THEME: CalendarSiteTheme = {
  brandName: "BUKKAKERY",
  fontFamily: "Montserrat",
  brandColor: "#FA4860",
  brandColorHover: "#E03E54",
  accentColor: "#00B1DE",
  backgroundColor: "#000000",
  surfaceBg: "#1A1A1A",
  borderColor: "#262626",
  textPrimary: "#FFFFFF",
  textSecondary: "#E0E0E0",
  textMuted: "#999999",
  sectionHeaderLineColor: "#FFFFFF",
  buttonRadiusPx: 0,
  isLightSiteTheme: false,
}

export function normalizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback
  const trimmed = value.trim()
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toUpperCase()
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase()
  }
  return fallback
}

export function hexToRgbUnit(hex: string): { r: number; g: number; b: number } {
  const safe = normalizeHexColor(hex, "#000000")
  const intVal = parseInt(safe.slice(1), 16)
  return {
    r: ((intVal >> 16) & 255) / 255,
    g: ((intVal >> 8) & 255) / 255,
    b: (intVal & 255) / 255,
  }
}

export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgbUnit(hex)
  const linear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

export function isHexLight(hex: string): boolean {
  return getRelativeLuminance(hex) > 0.52
}

export function isSerifFontFamily(fontFamily: string): boolean {
  const lower = (fontFamily || "").toLowerCase()
  return (
    lower.includes("serif") ||
    lower.includes("playfair") ||
    lower.includes("cormorant") ||
    lower.includes("merriweather") ||
    lower.includes("lora") ||
    lower.includes("georgia") ||
    lower.includes("garamond") ||
    lower.includes("bodoni") ||
    lower.includes("cinzel") ||
    lower.includes("fraunces")
  )
}

/**
 * Resolves the exact sheet palette shared 1:1 between the live preview and the downloadable PDF.
 * - Both finishes inherit the active site's live `brandColor`.
 * - "noir" inherits the live site's dark canvas/surfaces/typography when the site runs a dark theme
 *   (or uses a deep obsidian palette matched to `brandColor` if the live site runs a light theme).
 * - "ivory" inherits the live site's light canvas/surfaces/typography when the site runs a light theme
 *   (or uses crisp editorial gallery paper matched to `brandColor` if the live site runs a dark theme).
 */
export function resolveCalendarSheetPalette(
  sheetTheme: CalendarTheme,
  siteTheme: CalendarSiteTheme = DEFAULT_CALENDAR_SITE_THEME
): ResolvedCalendarSheetPalette {
  const accent = normalizeHexColor(siteTheme.brandColor, DEFAULT_CALENDAR_SITE_THEME.brandColor)

  if (sheetTheme === "ivory") {
    if (siteTheme.isLightSiteTheme) {
      const bg = normalizeHexColor(siteTheme.backgroundColor, "#FFFFFF")
      const panelBg = normalizeHexColor(siteTheme.surfaceBg, "#F3F4F6")
      const ink = isHexLight(siteTheme.textPrimary)
        ? "#111114"
        : normalizeHexColor(siteTheme.textPrimary, "#111114")
      const muted = normalizeHexColor(siteTheme.textMuted, "#6B7280")
      const hairline = normalizeHexColor(siteTheme.borderColor, "#E5E7EB")
      const lineColor = isHexLight(siteTheme.sectionHeaderLineColor)
        ? hairline
        : normalizeHexColor(siteTheme.sectionHeaderLineColor, ink)
      return {
        bg,
        panelBg,
        ink,
        muted,
        subtle: muted,
        hairline,
        accent,
        lineColor,
        isDarkSheet: false,
      }
    }

    return {
      bg: "#FAF9F7",
      panelBg: "#F1EFEA",
      ink: "#111114",
      muted: "#5C5A56",
      subtle: "#86837D",
      hairline: "#DDDAD3",
      accent,
      lineColor: "#111114",
      isDarkSheet: false,
    }
  }

  // "noir" dark sheet
  if (!siteTheme.isLightSiteTheme) {
    const bg = normalizeHexColor(siteTheme.backgroundColor, "#000000")
    const panelBg = normalizeHexColor(siteTheme.surfaceBg, "#1A1A1A")
    const ink = isHexLight(siteTheme.textPrimary)
      ? normalizeHexColor(siteTheme.textPrimary, "#FFFFFF")
      : "#FFFFFF"
    const muted = normalizeHexColor(siteTheme.textSecondary, "#D4D4D8")
    const subtle = normalizeHexColor(siteTheme.textMuted, "#999999")
    const hairline = normalizeHexColor(siteTheme.borderColor, "#262626")
    const lineColor = isHexLight(siteTheme.sectionHeaderLineColor)
      ? normalizeHexColor(siteTheme.sectionHeaderLineColor, ink)
      : hairline
    return {
      bg,
      panelBg,
      ink,
      muted,
      subtle,
      hairline,
      accent,
      lineColor,
      isDarkSheet: true,
    }
  }

  return {
    bg: "#0B0B0D",
    panelBg: "#17171B",
    ink: "#FFFFFF",
    muted: "#C4C4CC",
    subtle: "#8A8A94",
    hairline: "#27272E",
    accent,
    lineColor: "#FFFFFF",
    isDarkSheet: true,
  }
}
