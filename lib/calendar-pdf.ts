import { PDFDocument, StandardFonts, rgb, type PDFImage, type PDFPage, type PDFFont } from "pdf-lib"
import sharp from "sharp"
import type { CalendarOrderSelection, CalendarSlotItem } from "./calendar-config"
import { CALENDAR_EDITORIAL_COPY, buildMonthGrid, toPdfWinAnsiText } from "./calendar-grid"

// A4 dimensions in PDF points (1 pt = 1/72 inch)
const A4_SHORT = 595.28
const A4_LONG = 841.89

const BRAND_ACCENT = rgb(0.98, 0.282, 0.376) // #FA4860

interface ThemePalette {
  bg: ReturnType<typeof rgb>
  panelBg: ReturnType<typeof rgb>
  ink: ReturnType<typeof rgb>
  muted: ReturnType<typeof rgb>
  subtle: ReturnType<typeof rgb>
  hairline: ReturnType<typeof rgb>
  accent: ReturnType<typeof rgb>
}

function getThemePalette(theme: "noir" | "ivory"): ThemePalette {
  if (theme === "ivory") {
    return {
      bg: rgb(0.98, 0.973, 0.957), // #FAF8F4 warm museum paper
      panelBg: rgb(0.945, 0.933, 0.91),
      ink: rgb(0.078, 0.078, 0.086), // #141416
      muted: rgb(0.42, 0.41, 0.39),
      subtle: rgb(0.58, 0.56, 0.54),
      hairline: rgb(0.84, 0.82, 0.79),
      accent: BRAND_ACCENT,
    }
  }
  return {
    bg: rgb(0.067, 0.067, 0.075), // #111113 deep charcoal collector
    panelBg: rgb(0.105, 0.105, 0.118),
    ink: rgb(0.961, 0.953, 0.937), // #F5F3EF ivory ink
    muted: rgb(0.67, 0.65, 0.63),
    subtle: rgb(0.46, 0.45, 0.44),
    hairline: rgb(0.22, 0.22, 0.24),
    accent: BRAND_ACCENT,
  }
}

async function fetchAndPrepareJpeg(
  url: string,
  targetWidthPx: number,
  targetHeightPx: number
): Promise<Buffer | null> {
  if (!url) return null
  try {
    let resolvedUrl = url
    if (url.startsWith("/")) {
      const base =
        process.env.NEXT_PUBLIC_APP_URL ||
        process.env.NEXTAUTH_URL ||
        "http://localhost:3000"
      resolvedUrl = `${base.replace(/\/$/, "")}${url}`
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 12000)
    const response = await fetch(resolvedUrl, {
      signal: controller.signal,
      headers: {
        "User-Agent": "BukkakeryEditorialPDF/1.0",
      },
    })
    clearTimeout(timer)

    if (!response.ok) return null
    const arrayBuf = await response.arrayBuffer()
    const rawBuf = Buffer.from(arrayBuf)
    if (rawBuf.length === 0) return null

    const processed = await sharp(rawBuf)
      .rotate()
      .resize(targetWidthPx, targetHeightPx, {
        fit: "cover",
        position: "attention",
      })
      .jpeg({ quality: 88, mozjpeg: true })
      .toBuffer()

    return processed
  } catch (err) {
    console.warn("[CalendarPDF] Could not fetch/process image:", url, err instanceof Error ? err.message : err)
    return null
  }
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

function drawFallbackFrame(
  page: PDFPage,
  x: number,
  y: number,
  w: number,
  h: number,
  palette: ThemePalette,
  serifFont: PDFFont,
  sansFont: PDFFont,
  label: string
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
  const safe = toPdfWinAnsiText(label)
  const titleSize = Math.min(26, Math.max(14, w * 0.05))
  const tw = serifFont.widthOfTextAtSize(safe, titleSize)
  page.drawText(safe, {
    x: x + (w - tw) / 2,
    y: y + h / 2,
    size: titleSize,
    font: serifFont,
    color: palette.muted,
  })
  const sub = "BUKKAKERY EDITORIAL"
  const sw = sansFont.widthOfTextAtSize(sub, 8)
  page.drawText(sub, {
    x: x + (w - sw) / 2,
    y: y + h / 2 - 20,
    size: 8,
    font: sansFont,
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
  const headerH = 18

  // Weekday headers
  grid.weekdays.forEach((wd, colIdx) => {
    const safeWd = toPdfWinAnsiText(wd)
    const isSundayCol =
      (weekStart === "monday" && colIdx === 6) || (weekStart === "sunday" && colIdx === 0)
    const size = 7.5
    const tw = sansBold.widthOfTextAtSize(safeWd, size)
    page.drawText(safeWd, {
      x: x + colIdx * colW + (colW - tw) / 2,
      y: topY - 10,
      size,
      font: sansBold,
      color: isSundayCol ? palette.accent : palette.subtle,
    })
  })

  // Thin hairline under weekday row
  page.drawLine({
    start: { x, y: topY - headerH },
    end: { x: x + width, y: topY - headerH },
    thickness: 0.5,
    color: palette.hairline,
  })

  const numRows = grid.weeks.length
  const availableH = Math.max(60, height - headerH - 6)
  const rowH = availableH / numRows
  const dayFontSize = Math.min(12.5, Math.max(9.5, rowH * 0.42))

  grid.weeks.forEach((week, rowIdx) => {
    const baselineY = topY - headerH - rowIdx * rowH - rowH * 0.62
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
}

export async function generateCalendarPdf(
  options: GenerateCalendarPdfOptions
): Promise<Buffer> {
  const {
    selection,
    orderReference,
    brandName = "BUKKAKERY",
    siteUrl = "bukkakery.com",
    isAdminPreview = false,
  } = options

  const isHorizontal = selection.orientation === "horizontal"
  const pageWidth = isHorizontal ? A4_LONG : A4_SHORT
  const pageHeight = isHorizontal ? A4_SHORT : A4_LONG
  const palette = getThemePalette(selection.theme)
  const copy = CALENDAR_EDITORIAL_COPY[selection.language] || CALENDAR_EDITORIAL_COPY.es

  const pdfDoc = await PDFDocument.create()
  pdfDoc.setTitle(`${brandName} ${selection.editionTitle} ${selection.year}`)
  pdfDoc.setAuthor(brandName)
  pdfDoc.setSubject(`Calendario Digital Editorial ${selection.year}`)
  pdfDoc.setCreator(`${brandName} Editorial Studio`)

  const serifRegular = await pdfDoc.embedFont(StandardFonts.TimesRoman)
  const serifBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold)
  const serifItalic = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic)
  const sansRegular = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const sansBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold)

  // Map slots 0..12
  const slotMap = new Map<number, CalendarSlotItem>()
  for (const s of selection.slots) {
    slotMap.set(s.slot, s)
  }
  const fallbackSlot = selection.slots[0] || null
  const getSlot = (idx: number): CalendarSlotItem | null =>
    slotMap.get(idx) || fallbackSlot

  // Target pixel dimensions for crisp 200+ DPI print quality while keeping PDF ~8–15MB
  const coverPx = isHorizontal ? { w: 1200, h: 1200 } : { w: 1200, h: 1380 }
  const monthPx = isHorizontal ? { w: 1320, h: 1420 } : { w: 1360, h: 1360 }
  const thumbPx = { w: 420, h: 420 }

  // Fetch & optimize images in controlled batches of 4 to stay gentle on container memory
  const embeddedMain = new Map<number, PDFImage>()
  const embeddedThumbs = new Map<number, PDFImage>()

  const uniqueSlotIndices = Array.from({ length: 13 }, (_, i) => i)
  for (let i = 0; i < uniqueSlotIndices.length; i += 4) {
    const batch = uniqueSlotIndices.slice(i, i + 4)
    await Promise.all(
      batch.map(async (slotIdx) => {
        const slot = getSlot(slotIdx)
        if (!slot?.imageUrl) return
        const dims = slotIdx === 0 ? coverPx : monthPx
        const buf = await fetchAndPrepareJpeg(slot.imageUrl, dims.w, dims.h)
        if (buf) {
          try {
            const img = await pdfDoc.embedJpg(buf)
            embeddedMain.set(slotIdx, img)
          } catch {
            // Skip invalid image
          }
          if (slotIdx >= 1) {
            try {
              const tBuf = await sharp(buf)
                .resize(thumbPx.w, thumbPx.h, { fit: "cover", position: "attention" })
                .jpeg({ quality: 80 })
                .toBuffer()
              const tImg = await pdfDoc.embedJpg(tBuf)
              embeddedThumbs.set(slotIdx, tImg)
            } catch {
              // ignore thumbnail fail
            }
          }
        }
      })
    )
  }

  // ═══════════════════════════════════════════════════════════════════
  // PAGE 1 — COLLECTOR COVER
  // ═══════════════════════════════════════════════════════════════════
  const coverPage = pdfDoc.addPage([pageWidth, pageHeight])
  coverPage.drawRectangle({ x: 0, y: 0, width: pageWidth, height: pageHeight, color: palette.bg })

  const coverSlot = getSlot(0)
  const coverImg = embeddedMain.get(0)

  if (!isHorizontal) {
    // A4 Vertical Cover
    const m = 44
    const innerW = pageWidth - m * 2

    // Top masthead
    coverPage.drawText(toPdfWinAnsiText(brandName), {
      x: m,
      y: pageHeight - 46,
      size: 11,
      font: sansBold,
      color: palette.ink,
    })
    drawRightAlignedText(
      coverPage,
      copy.collectorEdition,
      pageWidth - m,
      pageHeight - 46,
      sansRegular,
      8,
      palette.muted
    )
    coverPage.drawLine({
      start: { x: m, y: pageHeight - 58 },
      end: { x: pageWidth - m, y: pageHeight - 58 },
      thickness: 0.6,
      color: palette.hairline,
    })

    // Framed hero cover photo
    const photoTop = pageHeight - 78
    const photoH = 490
    const photoY = photoTop - photoH
    if (coverImg) {
      coverPage.drawImage(coverImg, { x: m, y: photoY, width: innerW, height: photoH })
      coverPage.drawRectangle({
        x: m,
        y: photoY,
        width: innerW,
        height: photoH,
        borderColor: palette.hairline,
        borderWidth: 0.6,
      })
    } else {
      drawFallbackFrame(coverPage, m, photoY, innerW, photoH, palette, serifRegular, sansRegular, `${selection.year}`)
    }

    // Editorial title block below photo
    const yearStr = String(selection.year)
    coverPage.drawText(yearStr, {
      x: m,
      y: photoY - 78,
      size: 74,
      font: serifBold,
      color: palette.ink,
    })

    const titleY = photoY - 110
    coverPage.drawText(toPdfWinAnsiText(selection.editionTitle), {
      x: m,
      y: titleY,
      size: 18,
      font: serifRegular,
      color: palette.ink,
    })

    if (selection.dedication) {
      coverPage.drawText(toPdfWinAnsiText(`"${selection.dedication}"`), {
        x: m,
        y: titleY - 24,
        size: 11.5,
        font: serifItalic,
        color: palette.accent,
      })
    } else if (coverSlot?.performerName) {
      coverPage.drawText(
        toPdfWinAnsiText(`${copy.featuring} ${coverSlot.performerName.toUpperCase()}`),
        {
          x: m,
          y: titleY - 22,
          size: 8.5,
          font: sansRegular,
          color: palette.muted,
        }
      )
    }

    // Bottom colophon rule
    coverPage.drawLine({
      start: { x: m, y: 54 },
      end: { x: pageWidth - m, y: 54 },
      thickness: 0.6,
      color: palette.hairline,
    })
    coverPage.drawText(toPdfWinAnsiText(copy.twelvePlates), {
      x: m,
      y: 36,
      size: 7.5,
      font: sansRegular,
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
      sansRegular,
      7.5,
      palette.subtle
    )
  } else {
    // A4 Horizontal Cover (asymmetric luxury book cover)
    const m = 42
    const photoW = 440
    const photoH = pageHeight - m * 2
    if (coverImg) {
      coverPage.drawImage(coverImg, { x: m, y: m, width: photoW, height: photoH })
      coverPage.drawRectangle({
        x: m,
        y: m,
        width: photoW,
        height: photoH,
        borderColor: palette.hairline,
        borderWidth: 0.6,
      })
    } else {
      drawFallbackFrame(coverPage, m, m, photoW, photoH, palette, serifRegular, sansRegular, `${selection.year}`)
    }

    const rightX = m + photoW + 38
    const rightMaxX = pageWidth - m

    coverPage.drawText(toPdfWinAnsiText(brandName), {
      x: rightX,
      y: pageHeight - m - 14,
      size: 12,
      font: sansBold,
      color: palette.ink,
    })
    coverPage.drawText(toPdfWinAnsiText(copy.collectorEdition), {
      x: rightX,
      y: pageHeight - m - 30,
      size: 8,
      font: sansRegular,
      color: palette.muted,
    })

    coverPage.drawLine({
      start: { x: rightX, y: pageHeight - m - 44 },
      end: { x: rightMaxX, y: pageHeight - m - 44 },
      thickness: 0.6,
      color: palette.hairline,
    })

    coverPage.drawText(String(selection.year), {
      x: rightX,
      y: pageHeight / 2 + 12,
      size: 92,
      font: serifBold,
      color: palette.ink,
    })

    coverPage.drawText(toPdfWinAnsiText(selection.editionTitle), {
      x: rightX,
      y: pageHeight / 2 - 28,
      size: 17,
      font: serifRegular,
      color: palette.ink,
    })

    if (selection.dedication) {
      coverPage.drawText(toPdfWinAnsiText(`"${selection.dedication}"`), {
        x: rightX,
        y: pageHeight / 2 - 54,
        size: 11.5,
        font: serifItalic,
        color: palette.accent,
      })
    }

    coverPage.drawLine({
      start: { x: rightX, y: m + 30 },
      end: { x: rightMaxX, y: m + 30 },
      thickness: 0.6,
      color: palette.hairline,
    })
    coverPage.drawText(toPdfWinAnsiText(copy.twelvePlates), {
      x: rightX,
      y: m + 12,
      size: 7.5,
      font: sansRegular,
      color: palette.subtle,
    })
    if (orderReference || isAdminPreview) {
      drawRightAlignedText(
        coverPage,
        isAdminPreview ? "MUESTRA" : `#${orderReference}`,
        rightMaxX,
        m + 12,
        sansRegular,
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

    const slot = getSlot(monthIdx + 1)
    const img = embeddedMain.get(monthIdx + 1)
    const monthGrid = buildMonthGrid(
      selection.year,
      monthIdx,
      selection.language,
      selection.weekStart
    )
    const monthNumStr = String(monthIdx + 1).padStart(2, "0")

    if (!isHorizontal) {
      // A4 Vertical Monthly Plate
      const m = 40
      const innerW = pageWidth - m * 2
      const photoTop = pageHeight - 40
      const photoH = 505
      const photoY = photoTop - photoH

      if (img) {
        page.drawImage(img, { x: m, y: photoY, width: innerW, height: photoH })
        page.drawRectangle({
          x: m,
          y: photoY,
          width: innerW,
          height: photoH,
          borderColor: palette.hairline,
          borderWidth: 0.5,
        })
      } else {
        drawFallbackFrame(
          page,
          m,
          photoY,
          innerW,
          photoH,
          palette,
          serifRegular,
          sansRegular,
          `${monthNumStr} · ${monthGrid.monthName}`
        )
      }

      // Month Header Row
      const headerY = photoY - 38
      page.drawText(monthNumStr, {
        x: m,
        y: headerY,
        size: 11,
        font: sansBold,
        color: palette.accent,
      })
      page.drawText(toPdfWinAnsiText(monthGrid.monthName), {
        x: m + 22,
        y: headerY - 2,
        size: 26,
        font: serifBold,
        color: palette.ink,
      })

      const rightMetaTop = slot?.performerName
        ? `${copy.featuring} ${slot.performerName.toUpperCase()}`
        : `${brandName} · ${selection.year}`
      drawRightAlignedText(
        page,
        rightMetaTop,
        pageWidth - m,
        headerY + 6,
        sansRegular,
        8,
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

      // Separator rule
      page.drawLine({
        start: { x: m, y: headerY - 16 },
        end: { x: pageWidth - m, y: headerY - 16 },
        thickness: 0.5,
        color: palette.hairline,
      })

      // Calendar grid
      drawCalendarGrid({
        page,
        x: m,
        topY: headerY - 24,
        width: innerW,
        height: headerY - 24 - 46,
        year: selection.year,
        monthIndex0: monthIdx,
        language: selection.language,
        weekStart: selection.weekStart,
        palette,
        sansRegular,
        sansBold,
      })

      // Quiet footer
      page.drawText(toPdfWinAnsiText(`${brandName} · ${selection.editionTitle}`), {
        x: m,
        y: 22,
        size: 7,
        font: sansRegular,
        color: palette.subtle,
      })
      drawRightAlignedText(
        page,
        `${monthNumStr} / 12`,
        pageWidth - m,
        22,
        sansRegular,
        7,
        palette.subtle
      )
    } else {
      // A4 Horizontal Monthly Plate (60% photo left / 40% editorial right)
      const m = 34
      const photoW = 478
      const photoH = pageHeight - m * 2

      if (img) {
        page.drawImage(img, { x: m, y: m, width: photoW, height: photoH })
        page.drawRectangle({
          x: m,
          y: m,
          width: photoW,
          height: photoH,
          borderColor: palette.hairline,
          borderWidth: 0.5,
        })
      } else {
        drawFallbackFrame(
          page,
          m,
          m,
          photoW,
          photoH,
          palette,
          serifRegular,
          sansRegular,
          `${monthNumStr} · ${monthGrid.monthName}`
        )
      }

      const colX = m + photoW + 30
      const colW = pageWidth - m - colX

      // Large editorial month index + name
      page.drawText(monthNumStr, {
        x: colX,
        y: pageHeight - m - 42,
        size: 46,
        font: serifBold,
        color: palette.accent,
      })

      drawRightAlignedText(
        page,
        String(selection.year),
        colX + colW,
        pageHeight - m - 18,
        sansBold,
        10,
        palette.subtle
      )

      page.drawText(toPdfWinAnsiText(monthGrid.monthName), {
        x: colX,
        y: pageHeight - m - 76,
        size: 24,
        font: serifBold,
        color: palette.ink,
      })

      if (slot?.performerName) {
        page.drawText(
          toPdfWinAnsiText(`${copy.featuring} ${slot.performerName.toUpperCase()}`),
          {
            x: colX,
            y: pageHeight - m - 96,
            size: 8,
            font: sansRegular,
            color: palette.muted,
          }
        )
      }

      page.drawLine({
        start: { x: colX, y: pageHeight - m - 110 },
        end: { x: colX + colW, y: pageHeight - m - 110 },
        thickness: 0.5,
        color: palette.hairline,
      })

      // Airy calendar grid in right column
      drawCalendarGrid({
        page,
        x: colX,
        topY: pageHeight - m - 126,
        width: colW,
        height: pageHeight - m * 2 - 172,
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
        thickness: 0.5,
        color: palette.hairline,
      })
      page.drawText(toPdfWinAnsiText(brandName), {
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
        sansRegular,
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

  const bm = 44
  const backInnerW = pageWidth - bm * 2

  drawCenteredText(
    backPage,
    `${copy.indexTitle} · ${selection.year}`,
    pageHeight - 58,
    serifBold,
    22,
    palette.ink,
    pageWidth
  )
  drawCenteredText(
    backPage,
    `${selection.editionTitle} — ${copy.indexSubtitle}`,
    pageHeight - 78,
    sansRegular,
    8.5,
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
        borderWidth: 0.4,
      })
    } else {
      backPage.drawRectangle({
        x: cx,
        y: cyImg,
        width: cellW,
        height: imgH,
        color: palette.panelBg,
        borderColor: palette.hairline,
        borderWidth: 0.4,
      })
    }

    backPage.drawText(`${numStr}`, {
      x: cx,
      y: cyImg - 12,
      size: 7.5,
      font: sansBold,
      color: palette.accent,
    })
    backPage.drawText(toPdfWinAnsiText(monthGrid.monthName), {
      x: cx + 16,
      y: cyImg - 12,
      size: 8.5,
      font: serifBold,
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
    thickness: 0.6,
    color: palette.hairline,
  })
  backPage.drawText(toPdfWinAnsiText(`${brandName} · ${siteUrl}`), {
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
    sansRegular,
    7.5,
    palette.muted
  )

  const bytes = await pdfDoc.save()
  return Buffer.from(bytes)
}
