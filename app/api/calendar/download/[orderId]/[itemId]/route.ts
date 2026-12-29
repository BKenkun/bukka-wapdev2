import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { extractCalendarOrderConfig } from "@/lib/calendar-config"
import {
  getPrivateCalendarPdf,
  putPrivateCalendarPdf,
  verifyCalendarDownloadToken,
} from "@/lib/calendar-server"
import { generateCalendarPdf } from "@/lib/calendar-pdf"

export const dynamic = "force-dynamic"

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

    const r2Key = selection.pdfR2Key || `private-calendars/${orderId}/${itemId}.pdf`
    let pdfBuffer = await getPrivateCalendarPdf(r2Key)

    if (!pdfBuffer) {
      pdfBuffer = await generateCalendarPdf({
        selection,
        orderReference: orderItem.order.orderNumber,
      })

      const cached = await putPrivateCalendarPdf(r2Key, pdfBuffer)
      const prevSnap =
        orderItem.variantSnapshot &&
        typeof orderItem.variantSnapshot === "object" &&
        !Array.isArray(orderItem.variantSnapshot)
          ? (orderItem.variantSnapshot as Record<string, unknown>)
          : {}

      await prisma.orderItem
        .update({
          where: { id: orderItem.id },
          data: {
            variantSnapshot: {
              ...prevSnap,
              calendarConfig: {
                ...selection,
                pdfR2Key: cached ? r2Key : selection.pdfR2Key || null,
                generatedAt: new Date().toISOString(),
                downloadCount: (selection.downloadCount || 0) + 1,
              },
            } as unknown as object,
          },
        })
        .catch(() => {})
    } else {
      // Increment download count quietly
      const prevSnap =
        orderItem.variantSnapshot &&
        typeof orderItem.variantSnapshot === "object" &&
        !Array.isArray(orderItem.variantSnapshot)
          ? (orderItem.variantSnapshot as Record<string, unknown>)
          : {}

      await prisma.orderItem
        .update({
          where: { id: orderItem.id },
          data: {
            variantSnapshot: {
              ...prevSnap,
              calendarConfig: {
                ...selection,
                downloadCount: (selection.downloadCount || 0) + 1,
              },
            } as unknown as object,
          },
        })
        .catch(() => {})
    }

    const safeSlug = selection.editionTitle
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48)

    const filename = `Bukkakery-${safeSlug || "calendario"}-${selection.year}-${selection.orientation}.pdf`

    return new NextResponse(new Uint8Array(pdfBuffer), {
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
