import { prisma } from "@/lib/prisma"
import { extractCalendarOrderConfig, type CalendarOrderSelection } from "./calendar-config"
import { generateCalendarPdf } from "./calendar-pdf"
import {
  computeCalendarPdfCacheKey,
  getCalendarSiteTheme,
  hasPrivateCalendarPdf,
  isR2Configured,
  putPrivateCalendarPdf,
} from "./calendar-server"
import type { CalendarSiteTheme } from "./calendar-theme"

export interface GeneratedCalendarPdfResult {
  buffer: Buffer
  cachedToR2: boolean
}

const inFlightByKey = new Map<string, Promise<GeneratedCalendarPdfResult>>()

/**
 * Generates a calendar PDF and caches it in R2 while deduplicating concurrent
 * requests for the exact same cache key (e.g., double-click or pre-warm + click).
 */
export async function generateAndCacheCalendarPdf(params: {
  r2Key: string
  selection: CalendarOrderSelection
  orderReference: string | null
  siteTheme: CalendarSiteTheme
}): Promise<GeneratedCalendarPdfResult> {
  const { r2Key, selection, orderReference, siteTheme } = params
  const existing = inFlightByKey.get(r2Key)
  if (existing) {
    return existing
  }

  const job = (async (): Promise<GeneratedCalendarPdfResult> => {
    const buffer = await generateCalendarPdf({
      selection,
      orderReference,
      siteTheme,
      brandName: siteTheme.brandName,
    })
    const cachedToR2 = isR2Configured() ? await putPrivateCalendarPdf(r2Key, buffer) : false
    return { buffer, cachedToR2 }
  })()

  inFlightByKey.set(r2Key, job)
  try {
    return await job
  } finally {
    inFlightByKey.delete(r2Key)
  }
}

/**
 * Background pre-warm triggered right when a calendar order is confirmed PAID.
 * Generates and uploads the PDFs to R2 sequentially (low memory footprint) so
 * when the buyer clicks "Download PDF" in their email or account, it's instant.
 */
export async function pregenerateOrderCalendarPdfs(params: {
  orderId: string
  orderNumber: string
  items: Array<{ id: string; variantSnapshot: unknown }>
}): Promise<void> {
  if (!isR2Configured()) return
  const calendarItems = params.items
    .map((item) => ({
      item,
      selection: extractCalendarOrderConfig(item.variantSnapshot),
    }))
    .filter(
      (entry): entry is { item: { id: string; variantSnapshot: unknown }; selection: CalendarOrderSelection } =>
        Boolean(entry.selection)
    )

  if (calendarItems.length === 0) return

  try {
    const siteTheme = await getCalendarSiteTheme()
    for (const { item, selection } of calendarItems) {
      try {
        const computed = computeCalendarPdfCacheKey({
          selection,
          siteTheme,
          orderId: params.orderId,
          itemId: item.id,
        })
        const r2Key = selection.pdfR2Key || computed.key

        const alreadyCached = await hasPrivateCalendarPdf(r2Key)
        if (!alreadyCached) {
          const res = await generateAndCacheCalendarPdf({
            r2Key,
            selection,
            orderReference: computed.isShared ? null : params.orderNumber,
            siteTheme,
          })
          if (!res.cachedToR2) continue
        }

        // Persist the resolved r2Key onto the OrderItem snapshot so download hits R2 immediately
        if (selection.pdfR2Key !== r2Key) {
          const prevSnap =
            item.variantSnapshot &&
            typeof item.variantSnapshot === "object" &&
            !Array.isArray(item.variantSnapshot)
              ? (item.variantSnapshot as Record<string, unknown>)
              : {}

          await prisma.orderItem
            .update({
              where: { id: item.id },
              data: {
                variantSnapshot: {
                  ...prevSnap,
                  calendarConfig: {
                    ...selection,
                    pdfR2Key: r2Key,
                    generatedAt: selection.generatedAt || new Date().toISOString(),
                  },
                } as unknown as object,
              },
            })
            .catch(() => {})
        }
      } catch (err) {
        console.warn("[Calendar Pre-Gen] Failed pre-generating item", item.id, err)
      }
    }
  } catch (err) {
    console.warn("[Calendar Pre-Gen] Error loading theme/pre-generating order", params.orderId, err)
  }
}
