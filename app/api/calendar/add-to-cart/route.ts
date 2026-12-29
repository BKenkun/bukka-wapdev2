import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { ensureCartSessionId } from "@/lib/cart-session"
import {
  computeCalendarUnitPrice,
  isCampaignCurrentlyActive,
  type CalendarOrderSelection,
  type CalendarSlotItem,
} from "@/lib/calendar-config"
import {
  buildAllStarsSlots,
  buildPerformerSlots,
  getCalendarCampaignConfig,
  getCalendarPhotoPool,
  resolveEditionSlots,
  saveCalendarCartDraft,
  saveCalendarCampaignConfig,
} from "@/lib/calendar-server"

export const dynamic = "force-dynamic"

const slotInputSchema = z.object({
  slot: z.number().int().min(0).max(12),
  photoId: z.string().min(1).max(128),
})

const addCalendarToCartSchema = z.object({
  mode: z.enum(["curated", "performer", "custom"]),
  editionId: z.string().max(64).nullable().optional(),
  performerId: z.string().max(64).nullable().optional(),
  orientation: z.enum(["vertical", "horizontal"]),
  theme: z.enum(["noir", "ivory"]),
  language: z.enum(["es", "en", "fr", "de", "pt", "it"]).default("es"),
  weekStart: z.enum(["monday", "sunday"]).default("monday"),
  dedication: z.string().max(80).nullable().optional(),
  slots: z.array(slotInputSchema).optional(),
})

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const parsed = addCalendarToCartSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Configuración de calendario inválida", details: parsed.error.errors },
        { status: 400 }
      )
    }

    let config = await getCalendarCampaignConfig()
    if (!isCampaignCurrentlyActive(config)) {
      return NextResponse.json(
        { error: "La campaña de calendarios no está activa en este momento" },
        { status: 400 }
      )
    }

    const data = parsed.data

    // Enforce allowed orientations
    if (data.orientation === "vertical" && !config.allowVertical) {
      return NextResponse.json({ error: "El formato vertical no está habilitado" }, { status: 400 })
    }
    if (data.orientation === "horizontal" && !config.allowHorizontal) {
      return NextResponse.json({ error: "El formato apaisado no está habilitado" }, { status: 400 })
    }

    const pool = await getCalendarPhotoPool(config)
    if (pool.allPhotos.length === 0) {
      return NextResponse.json(
        { error: "No hay fotografías disponibles en el catálogo" },
        { status: 400 }
      )
    }

    // Resolve edition, product, and validated 13 slots strictly against authorized site photo pool
    const edition = data.editionId
      ? config.editions.find((e) => e.id === data.editionId && e.enabled) || null
      : null

    let verifiedSlots: CalendarSlotItem[] = []
    let editionTitle = config.campaignTitle

    if (data.mode === "custom") {
      editionTitle = `Calendario Personalizado ${config.year}`
      const incomingSlots = data.slots || []
      if (incomingSlots.length < 13) {
        return NextResponse.json(
          { error: "Debes seleccionar la portada y los 12 meses antes de continuar" },
          { status: 400 }
        )
      }
      const bySlot = new Map<number, CalendarSlotItem>()
      for (const s of incomingSlots) {
        const candidate = pool.photoMap.get(s.photoId)
        if (!candidate) {
          return NextResponse.json(
            { error: "Una de las fotografías seleccionadas no está disponible" },
            { status: 400 }
          )
        }
        bySlot.set(s.slot, {
          slot: s.slot,
          photoId: candidate.id,
          imageUrl: candidate.imageUrl,
          performerId: candidate.performerId,
          performerName: candidate.performerName,
          caption: candidate.caption,
        })
      }
      if (bySlot.size < 13) {
        return NextResponse.json(
          { error: "Completa la portada y las 12 láminas mensuales" },
          { status: 400 }
        )
      }
      verifiedSlots = Array.from(bySlot.values()).sort((a, b) => a.slot - b.slot)
    } else if (data.mode === "performer") {
      if (edition && edition.mode === "performer") {
        editionTitle = edition.title
        verifiedSlots = resolveEditionSlots(edition, pool)
      } else {
        const perf = pool.performers.find((p) => p.id === data.performerId)
        if (!perf) {
          return NextResponse.json(
            { error: "Actriz no encontrada en el catálogo disponible" },
            { status: 400 }
          )
        }
        editionTitle = `Edición ${perf.name} ${config.year}`
        verifiedSlots = buildPerformerSlots(perf)
      }
    } else {
      // Curated / All-Stars
      if (edition) {
        editionTitle = edition.title
        verifiedSlots = resolveEditionSlots(edition, pool)
      } else {
        editionTitle = `Edición Oficial ${config.year}`
        verifiedSlots = buildAllStarsSlots(pool)
      }
    }

    if (verifiedSlots.length < 13) {
      return NextResponse.json(
        { error: "No se pudieron preparar las 13 láminas del calendario" },
        { status: 400 }
      )
    }

    // Ensure synced shop products exist
    let targetProductId =
      data.mode === "custom"
        ? config.customProductId
        : edition?.productId || config.customProductId

    if (!targetProductId) {
      config = await saveCalendarCampaignConfig(config, { syncProducts: true })
      const refreshedEdition = data.editionId
        ? config.editions.find((e) => e.id === data.editionId) || null
        : null
      targetProductId =
        data.mode === "custom"
          ? config.customProductId
          : refreshedEdition?.productId || config.customProductId
    }

    if (!targetProductId) {
      return NextResponse.json(
        { error: "Producto de calendario no sincronizado" },
        { status: 500 }
      )
    }

    // Verify product exists & is ACTIVE
    const product = await prisma.product.findUnique({
      where: { id: targetProductId },
      select: { id: true, status: true },
    })
    if (!product || product.status !== "ACTIVE") {
      config = await saveCalendarCampaignConfig(config, { syncProducts: true })
      targetProductId =
        data.mode === "custom"
          ? config.customProductId
          : config.editions.find((e) => e.id === data.editionId)?.productId ||
            config.customProductId
    }
    if (!targetProductId) {
      return NextResponse.json({ error: "Producto no disponible" }, { status: 400 })
    }

    // Authoritative server-side price calculation
    const pricing = computeCalendarUnitPrice(config, data.mode, edition)
    const dedication =
      typeof data.dedication === "string" && data.dedication.trim()
        ? data.dedication.trim().slice(0, 80)
        : null

    const selection: CalendarOrderSelection = {
      kind: "PDF_CALENDAR",
      year: config.year,
      mode: data.mode,
      editionId: edition?.id || null,
      editionTitle,
      orientation: data.orientation,
      theme: data.theme,
      language: data.language,
      weekStart: data.weekStart,
      dedication,
      slots: verifiedSlots,
      unitPrice: pricing.total,
      basePrice: pricing.basePrice,
      customSupplement: pricing.customSupplement,
    }

    // Resolve cart owner (user or guest session)
    const session = await auth()
    const userId = session?.user?.id ?? null
    const cartSessionId = userId ? null : await ensureCartSessionId()
    if (!userId && !cartSessionId) {
      return NextResponse.json({ error: "Sesión de carrito no disponible" }, { status: 400 })
    }

    const ownerKey = userId ? `u:${userId}` : `s:${cartSessionId}`
    await saveCalendarCartDraft(ownerKey, targetProductId, selection)

    // Find or create cart and upsert item (quantity 1 for digital calendar)
    let cart = await prisma.cart.findUnique({
      where: userId ? { userId } : { sessionId: cartSessionId! },
    })
    if (!cart) {
      cart = await prisma.cart.create({
        data: userId ? { userId } : { sessionId: cartSessionId! },
      })
    }

    const existingItem = await prisma.cartItem.findFirst({
      where: {
        cartId: cart.id,
        productId: targetProductId,
        variantId: null,
      },
    })

    if (existingItem) {
      await prisma.cartItem.update({
        where: { id: existingItem.id },
        data: { quantity: 1 },
      })
    } else {
      await prisma.cartItem.create({
        data: {
          cartId: cart.id,
          productId: targetProductId,
          variantId: null,
          quantity: 1,
        },
      })
    }

    return NextResponse.json(
      {
        ok: true,
        productId: targetProductId,
        selection: {
          editionTitle: selection.editionTitle,
          year: selection.year,
          orientation: selection.orientation,
          theme: selection.theme,
          unitPrice: selection.unitPrice,
        },
      },
      { status: 201 }
    )
  } catch (error) {
    console.error("[Calendar] POST /api/calendar/add-to-cart error:", error)
    return NextResponse.json(
      { error: "No se pudo añadir el calendario al carrito" },
      { status: 500 }
    )
  }
}
