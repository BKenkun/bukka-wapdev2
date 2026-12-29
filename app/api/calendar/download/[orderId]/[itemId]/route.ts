import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { extractCalendarOrderConfig } from "@/lib/calendar-config"
import {
  computeCalendarPdfCacheKey,
  getCalendarSiteTheme,
  getSignedPrivateCalendarPdfUrl,
  hasPrivateCalendarPdf,
  isR2Configured,
  verifyCalendarDownloadToken,
} from "@/lib/calendar-server"
import { generateAndCacheCalendarPdf } from "@/lib/calendar-pdf-cache"

export const dynamic = "force-dynamic"

function bumpDownloadStatsAsync(
  orderItemId: string,
  prevVariantSnapshot: unknown,
  selection: ReturnType<typeof extractCalendarOrderConfig>,
  r2Key: string | null,
  justGenerated: boolean
) {
  if (!selection) return
  const prevSnap =
    prevVariantSnapshot &&
    typeof prevVariantSnapshot === "object" &&
    !Array.isArray(prevVariantSnapshot)
      ? (prevVariantSnapshot as Record<string, unknown>)
      : {}

  void prisma.orderItem
    .update({
      where: { id: orderItemId },
      data: {
        variantSnapshot: {
          ...prevSnap,
          calendarConfig: {
            ...selection,
            pdfR2Key: r2Key || selection.pdfR2Key || null,
            ...(justGenerated ? { generatedAt: new Date().toISOString() } : {}),
            downloadCount: (selection.downloadCount || 0) + 1,
          },
        } as unknown as object,
      },
    })
    .catch(() => {})
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ orderId: string; itemId: string }> }
) {
  try {
    const { orderId, itemId } = await context.params
    if (!orderId || !itemId) {
      return NextResponse.json({ error: "Parámetros inválidos" }, { status: 400 })
    }

    const token = new URL(request.url).searchParams.get("token")
    const session = await auth()

    const orderItem = await prisma.orderItem.findFirst({
      where: {
        id: itemId,
        orderId,
      },
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            userId: true,
            paymentStatus: true,
          },
        },
      },
    })

    if (!orderItem) {
      return NextResponse.json({ error: "Calendario no encontrado" }, { status: 404 })
    }

    // Check authorization: owner user, valid HMAC guest token, or authenticated admin
    let isAdmin = false
    if (session?.user?.id) {
      const user = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { isAdmin: true },
      })
      isAdmin = Boolean(user?.isAdmin)
    }

    const isOwner = Boolean(
      session?.user?.id && orderItem.order.userId && session.user.id === orderItem.order.userId
    )
    const hasValidToken = verifyCalendarDownloadToken(token, orderId, itemId)

    if (!isOwner && !hasValidToken && !isAdmin) {
      return NextResponse.json({ error: "No autorizado para descargar este archivo" }, { status: 403 })
    }

    // Require PAID status (admins may preview/test even before paid)
    if (orderItem.order.paymentStatus !== "PAID" && !isAdmin) {
      return NextResponse.json(
        { error: "El pago del pedido aún está pendiente de confirmación" },
        { status: 402 }
      )
    }

    const selection = extractCalendarOrderConfig(orderItem.variantSnapshot)
    if (!selection) {
      return NextResponse.json(
        { error: "Este artículo no tiene una configuración de calendario PDF" },
        { status: 400 }
      )
    }

    const siteTheme = await getCalendarSiteTheme()
    const safeSlug = selection.editionTitle
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48)
    const safeBrand = siteTheme.brandName.replace(/[^a-zA-Z0-9]+/g, "") || "Bukkakery"
    const filename = `${safeBrand}-${safeSlug || "calendario"}-${selection.year}-${selection.orientation}.pdf`

    const computed = computeCalendarPdfCacheKey({
      selection,
      siteTheme,
      orderId,
      itemId,
    })
    const r2Key = selection.pdfR2Key || computed.key

    // Fast path: if already cached in R2, redirect directly to a short-lived signed R2 URL
    // (0ms Node.js PDF buffer allocation, instant streaming from Cloudflare edge!)
    if (isR2Configured() && (await hasPrivateCalendarPdf(r2Key))) {
      const signedUrl = await getSignedPrivateCalendarPdfUrl(r2Key, filename, 120)
      if (signedUrl) {
        bumpDownloadStatsAsync(orderItem.id, orderItem.variantSnapshot, selection, r2Key, false)
        return NextResponse.redirect(signedUrl, {
          status: 302,
          headers: {
            "Cache-Control": "private, no-store",
          },
        })
      }
    }

    // Generate once (deduplicated in-flight across concurrent clicks) and upload to R2
    const result = await generateAndCacheCalendarPdf({
      r2Key,
      selection,
      orderReference: computed.isShared ? null : orderItem.order.orderNumber,
      siteTheme,
    })

    bumpDownloadStatsAsync(
      orderItem.id,
      orderItem.variantSnapshot,
      selection,
      result.cachedToR2 ? r2Key : null,
      true
    )

    if (result.cachedToR2) {
      const signedUrl = await getSignedPrivateCalendarPdfUrl(r2Key, filename, 120)
      if (signedUrl) {
        return NextResponse.redirect(signedUrl, {
          status: 302,
          headers: {
            "Cache-Control": "private, no-store",
          },
        })
      }
    }

    return new NextResponse(new Uint8Array(result.buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
      },
    })
  } catch (error) {
    console.error("[Calendar Download] error:", error)
    return NextResponse.json(
      { error: "Error generando o descargando el calendario PDF" },
      { status: 500 }
    )
  }
}
