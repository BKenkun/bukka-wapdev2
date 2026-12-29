import { PDFDocument, StandardFonts, rgb, type PDFImage, type PDFPage, type PDFFont } from "pdf-lib"
import sharp from "sharp"
import type { CalendarOrderSelection, CalendarSlotItem } from "./calendar-config"
import { CALENDAR_EDITORIAL_COPY, buildMonthGrid, toPdfWinAnsiText } from "./calendar-grid"
import {
  hexToRgbUnit,
  isSerifFontFamily,
  resolveCalendarSheetPalette,
  type CalendarSiteTheme,
} from "./calendar-theme"
import { getCalendarSiteTheme, getR2ObjectBufferByPublicUrl } from "./calendar-server"

// A4 dimensions in PDF points (1 pt = 1/72 inch)
const A4_SHORT = 595.28
const A4_LONG = 841.89

interface ThemePalette {
  bg: ReturnType<typeof rgb>
  panelBg: ReturnType<typeof rgb>
  ink: ReturnType<typeof rgb>
  muted: ReturnType<typeof rgb>
  subtle: ReturnType<typeof rgb>
  hairline: ReturnType<typeof rgb>
  accent: ReturnType<typeof rgb>
  lineColor: ReturnType<typeof rgb>
}

function toPdfRgb(hex: string) {
  const { r, g, b } = hexToRgbUnit(hex)
  return rgb(r, g, b)
}

function getThemePalette(
  theme: "noir" | "ivory",
  siteTheme: CalendarSiteTheme
): ThemePalette {
  const resolved = resolveCalendarSheetPalette(theme, siteTheme)
  return {
    bg: toPdfRgb(resolved.bg),
    panelBg: toPdfRgb(resolved.panelBg),
    ink: toPdfRgb(resolved.ink),
    muted: toPdfRgb(resolved.muted),
    subtle: toPdfRgb(resolved.subtle),
    hairline: toPdfRgb(resolved.hairline),
    accent: toPdfRgb(resolved.accent),
    lineColor: toPdfRgb(resolved.lineColor),
  }
}

async function fetchRawImageBuffer(url: string): Promise<Buffer | null> {
  if (!url) return null
  try {
    // 1. Fast path: read directly from Cloudflare R2 if hosted on our bucket
    const directR2 = await getR2ObjectBufferByPublicUrl(url)
    if (directR2 && directR2.length > 0) {
      return directR2
    }

    // 2. HTTP fetch fallback for external/local URLs
    let resolvedUrl = url
    if (url.startsWith("/")) {
      const base =
        process.env.NEXT_PUBLIC_APP_URL ||
        process.env.NEXTAUTH_URL ||
        "http://localhost:3000"
      resolvedUrl = `${base.replace(/\/$/, "")}${url}`
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 10000)
    const response = await fetch(resolvedUrl, {
      signal: controller.signal,
      headers: {
        "User-Agent": "BukkakeryEditorialPDF/2.0",
      },
    })
    clearTimeout(timer)

    if (!response.ok) return null
    const arrayBuf = await response.arrayBuffer()
    const rawBuf = Buffer.from(arrayBuf)
    return rawBuf.length > 0 ? rawBuf : null
  } catch (err) {
    console.warn("[CalendarPDF] Could not fetch image:", url, err instanceof Error ? err.message : err)
    return null
  }
}

/**
 * Single-decode sharp pipeline: decodes rawBuf once and clones to produce
 * both the main print-quality plate and the back-cover thumbnail in parallel.
 * Uses `position: "top"` (ideal for portraits and 4-6x faster than `attention`)
 * and fast libjpeg-turbo encoding for low CPU & memory usage on EC2.
 */
async function processImageVariants(
  rawBuf: Buffer,
  mainDims: { w: number; h: number },
  thumbDims: { w: number; h: number } | null
): Promise<{ main: Buffer | null; thumb: Buffer | null }> {
  try {
    const base = sharp(rawBuf, { failOn: "none", sequentialRead: true }).rotate()
    const mainPromise = base
      .clone()
      .resize(mainDims.w, mainDims.h, {
        fit: "cover",
        position: "top",
        withoutEnlargement: false,
      })
      .jpeg({ quality: 84, chromaSubsampling: "4:2:0" })
      .toBuffer()

    const thumbPromise = thumbDims
      ? base
          .clone()
          .resize(thumbDims.w, thumbDims.h, {
            fit: "cover",
            position: "top",
            withoutEnlargement: false,
          })
          .jpeg({ quality: 76, chromaSubsampling: "4:2:0" })
          .toBuffer()
      : Promise.resolve(null)

    const [main, thumb] = await Promise.all([mainPromise, thumbPromise])
    return { main, thumb }
  } catch (err) {
    console.warn("[CalendarPDF] Could not process image:", err instanceof Error ? err.message : err)
    return { main: null, thumb: null }
  }
}

function drawTopSignatureBar(page: PDFPage, pageWidth: number, pageHeight: number, palette: ThemePalette) {
  page.drawRectangle({
    x: 0,
    y: pageHeight - 3.5,
    width: pageWidth,
    height: 3.5,
    color: palette.accent,
  })
}

function drawCenteredText(
  page: PDFPage,
  text: string,
  y: number,
  font: PDFFont,
  size: number,
  color: ReturnType<typeof rgb>,
  pageWidth: number
) {
  const safe = toPdfWinAnsiText(text)
  if (!safe) return
  const width = font.widthOfTextAtSize(safe, size)
  page.drawText(safe, {
    x: Math.max(24, (pageWidth - width) / 2),
    y,
    size,
    font,
    color,
  })
}

function drawRightAlignedText(
  page: PDFPage,
  text: string,
  rightX: number,
  y: number,
  font: PDFFont,
  size: number,
  color: ReturnType<typeof rgb>
) {
  const safe = toPdfWinAnsiText(text)
  if (!safe) return
  const width = font.widthOfTextAtSize(safe, size)
  page.drawText(safe, {
    x: rightX - width,
    y,
    size,
    font,
    color,
  })
}

function drawSectionHeaderRule(
  page: PDFPage,
  text: string,
  y: number,
  marginX: number,
  pageWidth: number,
  font: PDFFont,
  size: number,
  palette: ThemePalette
) {
  const safe = toPdfWinAnsiText(text.toUpperCase())
  const textW = font.widthOfTextAtSize(safe, size)
  const centerX = pageWidth / 2
  const textX = Math.max(marginX, centerX - textW / 2)
  const gap = 14
  const ruleY = y + size * 0.34

  if (textX - gap > marginX) {
    page.drawLine({
      start: { x: marginX, y: ruleY },
      end: { x: textX - gap, y: ruleY },
      thickness: 0.85,
      color: palette.lineColor,
    })
  }
  if (textX + textW + gap < pageWidth - marginX) {
    page.drawLine({
      start: { x: textX + textW + gap, y: ruleY },
      end: { x: pageWidth - marginX, y: ruleY },
      thickness: 0.85,
      color: palette.lineColor,
    })
  }

  page.drawText(safe, {
    x: textX,
    y,
    size,
    font,
    color: palette.ink,
  })
}

function drawFallbackFrame(
  page: PDFPage,
  x: number,
  y: number,
  w: number,
  h: number,
  palette: ThemePalette,
  displayBold: PDFFont,
  sansRegular: PDFFont,
  label: string,
  brandLabel: string
) {
  page.drawRectangle({
    x,
    y,
    width: w,
    height: h,
    color: palette.panelBg,
    borderColor: palette.hairline,
    borderWidth: 0.75,
  })
  // Signature accent notch at top-left of frame
  page.drawRectangle({
    x,
    y: y + h - 3,
    width: Math.min(48, w * 0.25),
    height: 3,
    color: palette.accent,
  })
  const safe = toPdfWinAnsiText(label.toUpperCase())
  const titleSize = Math.min(24, Math.max(13, w * 0.048))
  const tw = displayBold.widthOfTextAtSize(safe, titleSize)
  page.drawText(safe, {
    x: x + (w - tw) / 2,
    y: y + h / 2,
    size: titleSize,
    font: displayBold,
    color: palette.muted,
  })
  const sub = toPdfWinAnsiText(brandLabel.toUpperCase())
  const sw = sansRegular.widthOfTextAtSize(sub, 8)
  page.drawText(sub, {
    x: x + (w - sw) / 2,
    y: y + h / 2 - 20,
    size: 8,
    font: sansRegular,
    color: palette.subtle,
  })
}

function drawCalendarGrid(params: {
  page: PDFPage
  x: number
  topY: number
  width: number
  height: number
  year: number
  monthIndex0: number
  language: CalendarOrderSelection["language"]
  weekStart: CalendarOrderSelection["weekStart"]
  palette: ThemePalette
  sansRegular: PDFFont
  sansBold: PDFFont
}) {
  const {
    page,
    x,
    topY,
    width,
    height,
    year,
    monthIndex0,
    language,
    weekStart,
    palette,
    sansRegular,
    sansBold,
  } = params

  const grid = buildMonthGrid(year, monthIndex0, language, weekStart)
  const colW = width / 7
  const headerH = 20

  // Weekday header band matching live site surface + border
  page.drawRectangle({
    x,
    y: topY - headerH,
    width,
    height: headerH,
    color: palette.panelBg,
  })
  page.drawLine({
    start: { x, y: topY },
    end: { x: x + width, y: topY },
    thickness: 0.6,
    color: palette.hairline,
  })
  page.drawLine({
    start: { x, y: topY - headerH },
    end: { x: x + width, y: topY - headerH },
    thickness: 0.6,
    color: palette.hairline,
  })

  // Weekday headers (bold uppercase geometric sans)
  grid.weekdays.forEach((wd, colIdx) => {
    const safeWd = toPdfWinAnsiText(wd.toUpperCase())
    const isSundayCol =
      (weekStart === "monday" && colIdx === 6) || (weekStart === "sunday" && colIdx === 0)
    const size = 7.5
    const tw = sansBold.widthOfTextAtSize(safeWd, size)
    page.drawText(safeWd, {
      x: x + colIdx * colW + (colW - tw) / 2,
      y: topY - headerH + 6.5,
      size,
      font: sansBold,
      color: isSundayCol ? palette.accent : palette.muted,
    })
  })

  const numRows = grid.weeks.length
  const availableH = Math.max(60, height - headerH - 6)
  const rowH = availableH / numRows
  const dayFontSize = Math.min(12.5, Math.max(9.5, rowH * 0.42))

  grid.weeks.forEach((week, rowIdx) => {
    const rowBottomY = topY - headerH - (rowIdx + 1) * rowH
    const baselineY = topY - headerH - rowIdx * rowH - rowH * 0.62

    // Subtle row hairline between weeks
    if (rowIdx < numRows - 1) {
      page.drawLine({
        start: { x, y: rowBottomY },
        end: { x: x + width, y: rowBottomY },
        thickness: 0.35,
        color: palette.hairline,
      })
    }

    week.forEach((cell, colIdx) => {
      if (cell.day === null) return
      const label = String(cell.day)
      const font = cell.isSunday ? sansBold : sansRegular
      const tw = font.widthOfTextAtSize(label, dayFontSize)
      page.drawText(label, {
        x: x + colIdx * colW + (colW - tw) / 2,
        y: baselineY,
        size: dayFontSize,
        font,
        color: cell.isSunday ? palette.accent : palette.ink,
      })
    })
  })
}

export interface GenerateCalendarPdfOptions {
  selection: CalendarOrderSelection
  orderReference?: string | null
  brandName?: string
  siteUrl?: string
  isAdminPreview?: boolean
  siteTheme?: CalendarSiteTheme
}

export async function generateCalendarPdf(
  options: GenerateCalendarPdfOptions
): Promise<Buffer> {
  const siteTheme = options.siteTheme ?? (await getCalendarSiteTheme())
  const {
    selection,
    orderReference,
    brandName = siteTheme.brandName || "BUKKAKERY",
    siteUrl = "bukkakery.com",
    isAdminPreview = false,
  } = options

  const brandUpper = brandName.toUpperCase()
  const isHorizontal = selection.orientation === "horizontal"
  const pageWidth = isHorizontal ? A4_LONG : A4_SHORT
  const pageHeight = isHorizontal ? A4_SHORT : A4_LONG
  const palette = getThemePalette(selection.theme, siteTheme)
  const copy = CALENDAR_EDITORIAL_COPY[selection.language] || CALENDAR_EDITORIAL_COPY.es
  const useSerifDisplay = isSerifFontFamily(siteTheme.fontFamily)

  const pdfDoc = await PDFDocument.create()
  pdfDoc.setTitle(`${brandUpper} ${selection.editionTitle} ${selection.year}`)
  pdfDoc.setAuthor(brandUpper)
  pdfDoc.setSubject(`Calendario Digital Editorial ${selection.year}`)
  pdfDoc.setCreator(`${brandUpper} Editorial Studio`)

  const sansRegular = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const sansBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold)
  const sansItalic = await pdfDoc.embedFont(StandardFonts.HelveticaOblique)

  const displayRegular = useSerifDisplay
    ? await pdfDoc.embedFont(StandardFonts.TimesRoman)
    : sansRegular
  const displayBold = useSerifDisplay
    ? await pdfDoc.embedFont(StandardFonts.TimesRomanBold)
    : sansBold
  const displayItalic = useSerifDisplay
    ? await pdfDoc.embedFont(StandardFonts.TimesRomanItalic)
    : sansItalic

  // Map slots 0..12
  const slotMap = new Map<number, CalendarSlotItem>()
  for (const s of selection.slots) {
    slotMap.set(s.slot, s)
  }
  const fallbackSlot = selection.slots[0] || null
  const getSlot = (idx: number): CalendarSlotItem | null =>
    slotMap.get(idx) || fallbackSlot

  // Crisp print/screen target dimensions optimized for speed & lean PDF size (~4–8MB)
  const coverPx = isHorizontal ? { w: 1080, h: 1080 } : { w: 1080, h: 1240 }
  const monthPx = isHorizontal ? { w: 1180, h: 1260 } : { w: 1180, h: 1180 }
  const thumbPx = { w: 340, h: 340 }

  // 1. Collect unique image URLs across slots 0..12 so repeated photos are fetched & decoded ONCE
  const slotUrls = new Map<number, string>()
  const uniqueUrls: string[] = []
  const seenUrl = new Set<string>()
  for (let slotIdx = 0; slotIdx <= 12; slotIdx++) {
    const url = getSlot(slotIdx)?.imageUrl?.trim()
    if (!url) continue
    slotUrls.set(slotIdx, url)
    if (!seenUrl.has(url)) {
      seenUrl.add(url)
      uniqueUrls.push(url)
    }
  }

  // 2. Fetch raw buffers concurrently (batches of 6) — reads direct from R2 when possible
  const rawBufferByUrl = new Map<string, Buffer>()
  for (let i = 0; i < uniqueUrls.length; i += 6) {
    const batch = uniqueUrls.slice(i, i + 6)
    await Promise.all(
      batch.map(async (url) => {
        const raw = await fetchRawImageBuffer(url)
        if (raw) rawBufferByUrl.set(url, raw)
      })
    )
  }

  // 3. Process unique (url, role) variants via single-decode sharp clone and embed ONCE as PDF XObjects
  const embeddedMain = new Map<number, PDFImage>()
  const embeddedThumbs = new Map<number, PDFImage>()
  const embeddedByVariantKey = new Map<string, PDFImage>()
  const thumbByUrl = new Map<string, PDFImage>()

  // Determine which URLs need cover dims, month dims, and/or thumbnails
  const coverUrl = slotUrls.get(0) || null
  const monthUrls = Array.from(
    new Set(
      Array.from({ length: 12 }, (_, idx) => slotUrls.get(idx + 1)).filter((u): u is string =>
        Boolean(u)
      )
    )
  )

  // Process cover URL first (with thumbnail only if it also appears in a month slot)
  if (coverUrl && rawBufferByUrl.has(coverUrl)) {
    const coverAlsoInMonths = monthUrls.includes(coverUrl)
    const { main, thumb } = await processImageVariants(
      rawBufferByUrl.get(coverUrl)!,
      coverPx,
      coverAlsoInMonths ? thumbPx : null
    )
    if (main) {
      try {
        const img = await pdfDoc.embedJpg(main)
        embeddedByVariantKey.set(`cover:${coverUrl}`, img)
      } catch {
        // skip invalid image
      }
    }
    if (thumb) {
      try {
        const tImg = await pdfDoc.embedJpg(thumb)
        thumbByUrl.set(coverUrl, tImg)
      } catch {
        // skip invalid thumb
      }
    }
  }

  // Process unique month URLs in controlled batches of 4 (single decode -> main + thumb)
  for (let i = 0; i < monthUrls.length; i += 4) {
    const batch = monthUrls.slice(i, i + 4)
    await Promise.all(
      batch.map(async (url) => {
        const raw = rawBufferByUrl.get(url)
        if (!raw) return
        const needThumb = !thumbByUrl.has(url)
        const { main, thumb } = await processImageVariants(raw, monthPx, needThumb ? thumbPx : null)
        if (main) {
          try {
            const img = await pdfDoc.embedJpg(main)
            embeddedByVariantKey.set(`month:${url}`, img)
          } catch {
            // skip invalid image
          }
        }
        if (thumb) {
          try {
            const tImg = await pdfDoc.embedJpg(thumb)
            thumbByUrl.set(url, tImg)
          } catch {
            // skip invalid thumb
          }
        }
      })
    )
  }

  // Release raw buffers early before page drawing
  rawBufferByUrl.clear()

  // Map embedded XObjects back onto slots 0..12
  if (coverUrl) {
    const coverImgObj = embeddedByVariantKey.get(`cover:${coverUrl}`)
    if (coverImgObj) embeddedMain.set(0, coverImgObj)
  }
  for (let slotIdx = 1; slotIdx <= 12; slotIdx++) {
    const url = slotUrls.get(slotIdx)
    if (!url) continue
    const mainImgObj = embeddedByVariantKey.get(`month:${url}`)
    if (mainImgObj) embeddedMain.set(slotIdx, mainImgObj)
    const thumbImgObj = thumbByUrl.get(url)
    if (thumbImgObj) embeddedThumbs.set(slotIdx, thumbImgObj)
  }

  // ═══════════════════════════════════════════════════════════════════
  // PAGE 1 — COLLECTOR COVER
  // ═══════════════════════════════════════════════════════════════════
  const coverPage = pdfDoc.addPage([pageWidth, pageHeight])
  coverPage.drawRectangle({ x: 0, y: 0, width: pageWidth, height: pageHeight, color: palette.bg })
  drawTopSignatureBar(coverPage, pageWidth, pageHeight, palette)

  const coverSlot = getSlot(0)
  const coverImg = embeddedMain.get(0)

  if (!isHorizontal) {
    // A4 Vertical Cover
    const m = 44
    const innerW = pageWidth - m * 2

    // Top masthead matching HeaderLogo bold uppercase + brand accent block
    coverPage.drawRectangle({
      x: m,
      y: pageHeight - 48,
      width: 6,
      height: 11,
      color: palette.accent,
    })
    coverPage.drawText(toPdfWinAnsiText(brandUpper), {
      x: m + 12,
      y: pageHeight - 47,
      size: 12,
      font: sansBold,
      color: palette.ink,
    })
    drawRightAlignedText(
      coverPage,
      copy.collectorEdition.toUpperCase(),
      pageWidth - m,
      pageHeight - 46,
      sansBold,
      7.5,
      palette.muted
    )
    coverPage.drawLine({
      start: { x: m, y: pageHeight - 60 },
      end: { x: pageWidth - m, y: pageHeight - 60 },
      thickness: 0.75,
      color: palette.hairline,
    })

    // Framed hero cover photo
    const photoTop = pageHeight - 78
    const photoH = 486
    const photoY = photoTop - photoH
    if (coverImg) {
      coverPage.drawImage(coverImg, { x: m, y: photoY, width: innerW, height: photoH })
      coverPage.drawRectangle({
        x: m,
        y: photoY,
        width: innerW,
        height: photoH,
        borderColor: palette.hairline,
        borderWidth: 0.75,
      })
    } else {
      drawFallbackFrame(
        coverPage,
        m,
        photoY,
        innerW,
        photoH,
        palette,
        displayBold,
        sansRegular,
        `${selection.year}`,
        brandUpper
      )
    }

    // Bold site-themed title block below photo
    const yearStr = String(selection.year)
    coverPage.drawText(yearStr, {
      x: m,
      y: photoY - 72,
      size: 68,
      font: displayBold,
      color: palette.ink,
    })

    // Short brand-colored accent rule beside year
    const yearWidth = displayBold.widthOfTextAtSize(yearStr, 68)
    coverPage.drawRectangle({
      x: m + yearWidth + 14,
      y: photoY - 46,
      width: 36,
      height: 3.5,
      color: palette.accent,
    })

    const titleY = photoY - 104
    coverPage.drawText(toPdfWinAnsiText(selection.editionTitle.toUpperCase()), {
      x: m,
      y: titleY,
      size: 16,
      font: displayBold,
      color: palette.ink,
    })

    if (selection.dedication) {
      coverPage.drawText(toPdfWinAnsiText(`"${selection.dedication}"`), {
        x: m,
        y: titleY - 22,
        size: 11,
        font: displayItalic,
        color: palette.accent,
      })
    } else if (coverSlot?.performerName) {
      coverPage.drawText(
        toPdfWinAnsiText(`${copy.featuring} ${coverSlot.performerName.toUpperCase()}`),
        {
          x: m,
          y: titleY - 20,
          size: 8.5,
          font: sansBold,
          color: palette.muted,
        }
      )
    }

    // Bottom colophon rule
    coverPage.drawLine({
      start: { x: m, y: 54 },
      end: { x: pageWidth - m, y: 54 },
      thickness: 0.75,
      color: palette.hairline,
    })
    coverPage.drawText(toPdfWinAnsiText(copy.twelvePlates.toUpperCase()), {
      x: m,
      y: 36,
      size: 7.5,
      font: sansBold,
      color: palette.subtle,
    })
    drawRightAlignedText(
      coverPage,
      isAdminPreview
        ? "MUESTRA EDITORIAL"
        : orderReference
        ? `${copy.editionNumber} #${orderReference}`
        : siteUrl.toUpperCase(),
      pageWidth - m,
      36,
      sansBold,
      7.5,
      palette.subtle
    )
  } else {
    // A4 Horizontal Cover (asymmetric site-themed editorial cover)
    const m = 42
    const photoW = 440
    const photoH = pageHeight - m * 2 - 4
    if (coverImg) {
      coverPage.drawImage(coverImg, { x: m, y: m, width: photoW, height: photoH })
      coverPage.drawRectangle({
        x: m,
        y: m,
        width: photoW,
        height: photoH,
        borderColor: palette.hairline,
        borderWidth: 0.75,
      })
    } else {
      drawFallbackFrame(
        coverPage,
        m,
        m,
        photoW,
        photoH,
        palette,
        displayBold,
        sansRegular,
        `${selection.year}`,
        brandUpper
      )
    }

    const rightX = m + photoW + 38
    const rightMaxX = pageWidth - m

    coverPage.drawRectangle({
      x: rightX,
      y: pageHeight - m - 20,
      width: 6,
      height: 11,
      color: palette.accent,
    })
    coverPage.drawText(toPdfWinAnsiText(brandUpper), {
      x: rightX + 12,
      y: pageHeight - m - 19,
      size: 12,
      font: sansBold,
      color: palette.ink,
    })
    coverPage.drawText(toPdfWinAnsiText(copy.collectorEdition.toUpperCase()), {
      x: rightX,
      y: pageHeight - m - 36,
      size: 7.5,
      font: sansBold,
      color: palette.muted,
    })

    coverPage.drawLine({
      start: { x: rightX, y: pageHeight - m - 48 },
      end: { x: rightMaxX, y: pageHeight - m - 48 },
      thickness: 0.75,
      color: palette.hairline,
    })

    coverPage.drawText(String(selection.year), {
      x: rightX,
      y: pageHeight / 2 + 12,
      size: 86,
      font: displayBold,
      color: palette.ink,
    })

    coverPage.drawRectangle({
      x: rightX,
      y: pageHeight / 2 - 4,
      width: 40,
      height: 3.5,
      color: palette.accent,
    })

    coverPage.drawText(toPdfWinAnsiText(selection.editionTitle.toUpperCase()), {
      x: rightX,
      y: pageHeight / 2 - 30,
      size: 15,
      font: displayBold,
      color: palette.ink,
    })

    if (selection.dedication) {
      coverPage.drawText(toPdfWinAnsiText(`"${selection.dedication}"`), {
        x: rightX,
        y: pageHeight / 2 - 54,
        size: 11,
        font: displayItalic,
        color: palette.accent,
      })
    }

    coverPage.drawLine({
      start: { x: rightX, y: m + 30 },
      end: { x: rightMaxX, y: m + 30 },
      thickness: 0.75,
      color: palette.hairline,
    })
    coverPage.drawText(toPdfWinAnsiText(copy.twelvePlates.toUpperCase()), {
      x: rightX,
      y: m + 12,
      size: 7.5,
      font: sansBold,
      color: palette.subtle,
    })
    if (orderReference || isAdminPreview) {
      drawRightAlignedText(
        coverPage,
        isAdminPreview ? "MUESTRA" : `#${orderReference}`,
        rightMaxX,
        m + 12,
        sansBold,
        7.5,
        palette.subtle
      )
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  // PAGES 2–13 — 12 MONTHLY EDITORIAL SPREADS
  // ═══════════════════════════════════════════════════════════════════
  for (let monthIdx = 0; monthIdx < 12; monthIdx++) {
    const page = pdfDoc.addPage([pageWidth, pageHeight])
    page.drawRectangle({ x: 0, y: 0, width: pageWidth, height: pageHeight, color: palette.bg })
    drawTopSignatureBar(page, pageWidth, pageHeight, palette)

    const slot = getSlot(monthIdx + 1)
    const img = embeddedMain.get(monthIdx + 1)
    const monthGrid = buildMonthGrid(
      selection.year,
      monthIdx,
      selection.language,
      selection.weekStart
    )
    const monthNumStr = String(monthIdx + 1).padStart(2, "0")
    const monthTitleUpper = monthGrid.monthName.toUpperCase()

    if (!isHorizontal) {
      // A4 Vertical Monthly Plate
      const m = 40
      const innerW = pageWidth - m * 2
      const photoTop = pageHeight - 40
      const photoH = 496
      const photoY = photoTop - photoH

      if (img) {
        page.drawImage(img, { x: m, y: photoY, width: innerW, height: photoH })
        page.drawRectangle({
          x: m,
          y: photoY,
          width: innerW,
          height: photoH,
          borderColor: palette.hairline,
          borderWidth: 0.6,
        })
      } else {
        drawFallbackFrame(
          page,
          m,
          photoY,
          innerW,
          photoH,
          palette,
          displayBold,
          sansRegular,
          `${monthNumStr} · ${monthTitleUpper}`,
          brandUpper
        )
      }

      // Month Header Row (bold geometric uppercase + brand accent badge number)
      const headerY = photoY - 38
      page.drawText(monthNumStr, {
        x: m,
        y: headerY,
        size: 12,
        font: sansBold,
        color: palette.accent,
      })
      page.drawText(toPdfWinAnsiText(monthTitleUpper), {
        x: m + 24,
        y: headerY - 2,
        size: 24,
        font: displayBold,
        color: palette.ink,
      })

      const rightMetaTop = slot?.performerName
        ? `${copy.featuring} ${slot.performerName.toUpperCase()}`
        : `${brandUpper} · ${selection.year}`
      drawRightAlignedText(
        page,
        rightMetaTop,
        pageWidth - m,
        headerY + 6,
        sansBold,
        7.5,
        palette.muted
      )
      drawRightAlignedText(
        page,
        String(selection.year),
        pageWidth - m,
        headerY - 7,
        sansBold,
        9.5,
        palette.subtle
      )

      // Crisp brand-accent + hairline separator
      page.drawLine({
        start: { x: m, y: headerY - 15 },
        end: { x: pageWidth - m, y: headerY - 15 },
        thickness: 0.6,
        color: palette.hairline,
      })
      page.drawRectangle({
        x: m,
        y: headerY - 16.5,
        width: 34,
        height: 2,
        color: palette.accent,
      })

      // Calendar grid
      drawCalendarGrid({
        page,
        x: m,
        topY: headerY - 24,
        width: innerW,
        height: headerY - 24 - 44,
        year: selection.year,
        monthIndex0: monthIdx,
        language: selection.language,
        weekStart: selection.weekStart,
        palette,
        sansRegular,
        sansBold,
      })

      // Quiet site-themed footer
      page.drawText(toPdfWinAnsiText(`${brandUpper} · ${selection.editionTitle.toUpperCase()}`), {
        x: m,
        y: 22,
        size: 7,
        font: sansBold,
        color: palette.subtle,
      })
      drawRightAlignedText(
        page,
        `${monthNumStr} / 12`,
        pageWidth - m,
        22,
        sansBold,
        7,
        palette.subtle
      )
    } else {
      // A4 Horizontal Monthly Plate (60% photo left / 40% editorial right)
      const m = 34
      const photoW = 478
      const photoH = pageHeight - m * 2 - 4

      if (img) {
        page.drawImage(img, { x: m, y: m, width: photoW, height: photoH })
        page.drawRectangle({
          x: m,
          y: m,
          width: photoW,
          height: photoH,
          borderColor: palette.hairline,
          borderWidth: 0.6,
        })
      } else {
        drawFallbackFrame(
          page,
          m,
          m,
          photoW,
          photoH,
          palette,
          displayBold,
          sansRegular,
          `${monthNumStr} · ${monthTitleUpper}`,
          brandUpper
        )
      }

      const colX = m + photoW + 30
      const colW = pageWidth - m - colX

      // Large site-themed month index + uppercase month name
      page.drawText(monthNumStr, {
        x: colX,
        y: pageHeight - m - 44,
        size: 44,
        font: displayBold,
        color: palette.accent,
      })

      drawRightAlignedText(
        page,
        String(selection.year),
        colX + colW,
        pageHeight - m - 20,
        sansBold,
        10,
        palette.subtle
      )

      page.drawText(toPdfWinAnsiText(monthTitleUpper), {
        x: colX,
        y: pageHeight - m - 74,
        size: 21,
        font: displayBold,
        color: palette.ink,
      })

      if (slot?.performerName) {
        page.drawText(
          toPdfWinAnsiText(`${copy.featuring} ${slot.performerName.toUpperCase()}`),
          {
            x: colX,
            y: pageHeight - m - 94,
            size: 7.5,
            font: sansBold,
            color: palette.muted,
          }
        )
      }

      page.drawLine({
        start: { x: colX, y: pageHeight - m - 108 },
        end: { x: colX + colW, y: pageHeight - m - 108 },
        thickness: 0.6,
        color: palette.hairline,
      })
      page.drawRectangle({
        x: colX,
        y: pageHeight - m - 109.5,
        width: 30,
        height: 2,
        color: palette.accent,
      })

      // Crisp calendar grid in right column
      drawCalendarGrid({
        page,
        x: colX,
        topY: pageHeight - m - 122,
        width: colW,
        height: pageHeight - m * 2 - 168,
        year: selection.year,
        monthIndex0: monthIdx,
        language: selection.language,
        weekStart: selection.weekStart,
        palette,
        sansRegular,
        sansBold,
      })

      // Footer
      page.drawLine({
        start: { x: colX, y: m + 22 },
        end: { x: colX + colW, y: m + 22 },
        thickness: 0.6,
        color: palette.hairline,
      })
      page.drawText(toPdfWinAnsiText(brandUpper), {
        x: colX,
        y: m + 8,
        size: 7.5,
        font: sansBold,
        color: palette.subtle,
      })
      drawRightAlignedText(
        page,
        `${monthNumStr} / 12`,
        colX + colW,
        m + 8,
        sansBold,
        7.5,
        palette.subtle
      )
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  // PAGE 14 — BACK COVER / COLLECTOR CONTACT-SHEET INDEX
  // ═══════════════════════════════════════════════════════════════════
  const backPage = pdfDoc.addPage([pageWidth, pageHeight])
  backPage.drawRectangle({ x: 0, y: 0, width: pageWidth, height: pageHeight, color: palette.bg })
  drawTopSignatureBar(backPage, pageWidth, pageHeight, palette)

  const bm = 44
  const backInnerW = pageWidth - bm * 2

  drawSectionHeaderRule(
    backPage,
    `${copy.indexTitle} · ${selection.year}`,
    pageHeight - 58,
    bm,
    pageWidth,
    displayBold,
    18,
    palette
  )
  drawCenteredText(
    backPage,
    `${selection.editionTitle.toUpperCase()} — ${copy.indexSubtitle.toUpperCase()}`,
    pageHeight - 78,
    sansBold,
    7.5,
    palette.muted,
    pageWidth
  )

  backPage.drawLine({
    start: { x: bm, y: pageHeight - 92 },
    end: { x: pageWidth - bm, y: pageHeight - 92 },
    thickness: 0.6,
    color: palette.hairline,
  })

  // 3x4 grid (vertical) or 4x3 grid (horizontal)
  const cols = isHorizontal ? 4 : 3
  const rows = isHorizontal ? 3 : 4
  const gapX = 16
  const gapY = 20
  const gridTop = pageHeight - 112
  const gridBottom = 78
  const gridH = gridTop - gridBottom
  const cellW = (backInnerW - gapX * (cols - 1)) / cols
  const cellH = (gridH - gapY * (rows - 1)) / rows
  const imgH = cellH - 28

  for (let mIdx = 0; mIdx < 12; mIdx++) {
    const r = Math.floor(mIdx / cols)
    const c = mIdx % cols
    const cx = bm + c * (cellW + gapX)
    const cyTop = gridTop - r * (cellH + gapY)
    const cyImg = cyTop - imgH

    const slot = getSlot(mIdx + 1)
    const thumb = embeddedThumbs.get(mIdx + 1) || embeddedMain.get(mIdx + 1)
    const monthGrid = buildMonthGrid(
      selection.year,
      mIdx,
      selection.language,
      selection.weekStart
    )
    const numStr = String(mIdx + 1).padStart(2, "0")

    if (thumb) {
      backPage.drawImage(thumb, { x: cx, y: cyImg, width: cellW, height: imgH })
      backPage.drawRectangle({
        x: cx,
        y: cyImg,
        width: cellW,
        height: imgH,
        borderColor: palette.hairline,
        borderWidth: 0.5,
      })
    } else {
      backPage.drawRectangle({
        x: cx,
        y: cyImg,
        width: cellW,
        height: imgH,
        color: palette.panelBg,
        borderColor: palette.hairline,
        borderWidth: 0.5,
      })
    }

    backPage.drawText(numStr, {
      x: cx,
      y: cyImg - 12,
      size: 7.5,
      font: sansBold,
      color: palette.accent,
    })
    backPage.drawText(toPdfWinAnsiText(monthGrid.monthName.toUpperCase()), {
      x: cx + 16,
      y: cyImg - 12,
      size: 8,
      font: displayBold,
      color: palette.ink,
    })
    if (slot?.performerName) {
      backPage.drawText(toPdfWinAnsiText(slot.performerName.slice(0, 26)), {
        x: cx,
        y: cyImg - 23,
        size: 7,
        font: sansRegular,
        color: palette.muted,
      })
    }
  }

  // Final colophon
  backPage.drawLine({
    start: { x: bm, y: 56 },
    end: { x: pageWidth - bm, y: 56 },
    thickness: 0.75,
    color: palette.hairline,
  })
  backPage.drawText(toPdfWinAnsiText(`${brandUpper} · ${siteUrl.toUpperCase()}`), {
    x: bm,
    y: 36,
    size: 8,
    font: sansBold,
    color: palette.ink,
  })
  drawRightAlignedText(
    backPage,
    isAdminPreview
      ? "VISTA PREVIA DE ADMINISTRADOR"
      : orderReference
      ? `${copy.editionNumber} #${orderReference} · ${copy.collectorEdition}`
      : copy.collectorEdition,
    pageWidth - bm,
    36,
    sansBold,
    7.5,
    palette.muted
  )

  const bytes = await pdfDoc.save()
  return Buffer.from(bytes)
}
