import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { z } from "zod"
import {
  ensureCartSessionId,
  getCartSessionId,
} from "@/lib/cart-session"
import { getRequestLocale } from "@/lib/i18n/server"
import {
  getCachedTranslationsBatch,
  pickBatchTranslation,
} from "@/lib/i18n/content-translation"
import { isDigitalProductMetadata } from "@/lib/calendar-config"
import { getCalendarCartDraftsForOwner } from "@/lib/calendar-server"
import { releaseDueProducts } from "@/lib/product-release"
import { isProductScheduled } from "@/lib/product-status"

export const dynamic = "force-dynamic"

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
}

type CartOwner =
  | { userId: string; sessionId: null }
  | { userId: null; sessionId: string }

async function resolveCartOwner(create: boolean): Promise<CartOwner | null> {
  const session = await auth()
  if (session?.user?.id) {
    return { userId: session.user.id, sessionId: null }
  }
  const sessionId = create ? await ensureCartSessionId() : await getCartSessionId()
  if (!sessionId) return null
  return { userId: null, sessionId }
}

async function findCart(owner: CartOwner) {
  if (owner.userId !== null) {
    return prisma.cart.findUnique({ where: { userId: owner.userId } })
  }
  return prisma.cart.findUnique({ where: { sessionId: owner.sessionId } })
}

async function findOrCreateCart(owner: CartOwner) {
  const existing = await findCart(owner)
  if (existing) return existing
  return prisma.cart.create({
    data:
      owner.userId !== null
        ? { userId: owner.userId }
        : { sessionId: owner.sessionId },
  })
}

// GET - Obtener carrito del usuario o invitado
export async function GET() {
  try {
    const owner = await resolveCartOwner(false)
    if (!owner) {
      return NextResponse.json(
        {
          cart: {
            id: null,
            items: [],
            itemCount: 0,
            subtotal: 0,
            discount: 0,
            discountPercent: 0,
            total: 0,
          },
        },
        { headers: NO_STORE_HEADERS }
      )
    }

    const cart = await prisma.cart.findUnique({
      where: owner.userId ? { userId: owner.userId } : { sessionId: owner.sessionId! },
      include: {
        items: {
          include: {
            product: {
              select: {
                id: true,
                slug: true,
                name: true,
                price: true,
                compareAtPrice: true,
                images: true,
                stock: true,
                trackInventory: true,
                status: true,
                productType: true,
                metadata: true,
              },
            },
            variant: {
              select: {
                id: true,
                sku: true,
                price: true,
                compareAtPrice: true,
                stock: true,
                imageUrl: true,
                isActive: true,
                attributeValues: {
                  include: {
                    attributeValue: {
                      include: {
                        attribute: {
                          select: { name: true },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    })

    if (!cart) {
      return NextResponse.json(
        {
          cart: {
            id: null,
            items: [],
            itemCount: 0,
            subtotal: 0,
            discount: 0,
            discountPercent: 0,
            total: 0,
          },
        },
        { headers: NO_STORE_HEADERS }
      )
    }

    const locale = await getRequestLocale()
    const productCache = await getCachedTranslationsBatch(
      "PRODUCT",
      cart.items.map((item) => item.product.id),
      locale,
      ["name"]
    )

    const ownerKey = owner.userId ? `u:${owner.userId}` : `s:${owner.sessionId}`
    const digitalProductIds = cart.items
      .filter((item) => isDigitalProductMetadata(item.product.metadata))
      .map((item) => item.product.id)
    const calendarDrafts = await getCalendarCartDraftsForOwner(ownerKey, digitalProductIds)

    const items = cart.items.map((item) => {
      const hasVariant = item.variant !== null
      const variant = item.variant
      const isDigital = isDigitalProductMetadata(item.product.metadata)
      const calDraft = isDigital ? calendarDrafts.get(item.product.id) || null : null

      const variantLabel = calDraft
        ? `${calDraft.year} · ${
            calDraft.orientation === "horizontal" ? "A4 Apaisado" : "A4 Vertical"
          } · ${calDraft.theme === "ivory" ? "Galería Marfil" : "Noir Collector"}${
            calDraft.dedication ? ` · "${calDraft.dedication}"` : ""
          }`
        : variant
        ? variant.attributeValues
            .map((av) => `${av.attributeValue.attribute.name}: ${av.attributeValue.value}`)
            .join(", ")
        : isDigital
        ? "Descarga Digital PDF"
        : null

      const price = calDraft
        ? calDraft.unitPrice
        : hasVariant
        ? Number(variant!.price)
        : Number(item.product.price)
      const compareAtPrice = hasVariant
        ? variant!.compareAtPrice
          ? Number(variant!.compareAtPrice)
          : null
        : item.product.compareAtPrice
          ? Number(item.product.compareAtPrice)
          : null
      const stock = hasVariant ? variant!.stock : item.product.stock
      const imageUrl = calDraft?.slots[0]?.imageUrl
        ? calDraft.slots[0].imageUrl
        : hasVariant && variant!.imageUrl
        ? variant!.imageUrl
        : item.product.images[0] || null

      const isAvailable =
        item.product.status === "ACTIVE" &&
        (isDigital || !item.product.trackInventory || stock > 0) &&
        (!hasVariant || variant!.isActive)

      return {
        id: item.id,
        quantity: item.quantity,
        variantId: item.variantId,
        variantLabel,
        isDigital,
        calendarSummary: calDraft
          ? {
              year: calDraft.year,
              mode: calDraft.mode,
              editionTitle: calDraft.editionTitle,
              orientation: calDraft.orientation,
              theme: calDraft.theme,
              dedication: calDraft.dedication,
            }
          : null,
        product: {
          id: item.product.id,
          slug: item.product.slug,
          name: calDraft?.editionTitle
            ? calDraft.editionTitle
            : pickBatchTranslation(productCache, item.product.id, "name", item.product.name, locale),
          price,
          compareAtPrice,
          imageUrl,
          stock,
          available: isAvailable,
          productType: item.product.productType,
          isDigital,
        },
      }
    })

    const allDigital = items.length > 0 && items.every((i) => i.isDigital)
    const hasDigitalItems = items.some((i) => i.isDigital)

    const subtotal = items.reduce(
      (sum, item) => sum + item.product.price * item.quantity,
      0
    )

    let discountPercent = 0
    if (owner.userId) {
      const user = await prisma.user.findUnique({
        where: { id: owner.userId },
        include: { SubscriptionPlan: true },
      })
      discountPercent = user?.SubscriptionPlan?.shopDiscount || 0
    }
    const discount = (subtotal * discountPercent) / 100
    const total = subtotal - discount

    return NextResponse.json(
      {
        cart: {
          id: cart.id,
          items,
          itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
          subtotal,
          discount,
          discountPercent,
          total,
          allDigital,
          hasDigitalItems,
        },
      },
      { headers: NO_STORE_HEADERS }
    )
  } catch (error) {
    console.error("Error fetching cart:", error)
    return NextResponse.json({ error: "Error fetching cart" }, { status: 500 })
  }
}

const addToCartSchema = z.object({
  productId: z.string(),
  quantity: z.number().int().min(1).default(1),
  variantId: z.string().nullable().optional(),
})

// POST - Añadir item al carrito (permitido como invitado)
export async function POST(request: NextRequest) {
  try {
    const owner = await resolveCartOwner(true)
    if (!owner) {
      return NextResponse.json({ error: "Cart session unavailable" }, { status: 400 })
    }

    const body = await request.json()
    const validatedData = addToCartSchema.safeParse(body)
    if (!validatedData.success) {
      return NextResponse.json(
        { error: "Invalid data", details: validatedData.error.errors },
        { status: 400 }
      )
    }

    const { productId, quantity, variantId } = validatedData.data

    await releaseDueProducts()

    const product = await prisma.product.findUnique({
      where: { id: productId },
      select: {
        id: true,
        status: true,
        stock: true,
        trackInventory: true,
        productType: true,
        metadata: true,
      },
    })

    if (!product) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 })
    }

    if (isProductScheduled(product)) {
      return NextResponse.json(
        { error: "Este producto aún no ha salido a la venta" },
        { status: 400 }
      )
    }

    if (product.status !== "ACTIVE") {
      return NextResponse.json({ error: "Product not available" }, { status: 400 })
    }

    if (product.productType === "VARIABLE" && !variantId) {
      return NextResponse.json(
        { error: "Variant required for this product" },
        { status: 400 }
      )
    }

    let variant = null
    if (variantId) {
      variant = await prisma.productVariant.findUnique({
        where: { id: variantId },
        select: { id: true, productId: true, stock: true, isActive: true },
      })

      if (!variant || variant.productId !== productId) {
        return NextResponse.json({ error: "Variant not found" }, { status: 404 })
      }

      if (!variant.isActive) {
        return NextResponse.json({ error: "Variant not available" }, { status: 400 })
      }
    }

    const stockToCheck = variant ? variant.stock : product.stock
    if (product.trackInventory && stockToCheck < quantity) {
      return NextResponse.json({ error: "Not enough stock" }, { status: 400 })
    }

    const cart = await findOrCreateCart(owner)

    const actualVariantId = variantId ?? null
    const existingItem = await prisma.cartItem.findFirst({
      where: {
        cartId: cart.id,
        productId,
        variantId: actualVariantId,
      },
    })

    if (existingItem) {
      const newQuantity = existingItem.quantity + quantity
      if (product.trackInventory && stockToCheck < newQuantity) {
        return NextResponse.json({ error: "Not enough stock" }, { status: 400 })
      }
      await prisma.cartItem.update({
        where: { id: existingItem.id },
        data: { quantity: newQuantity },
      })
    } else {
      await prisma.cartItem.create({
        data: {
          cartId: cart.id,
          productId,
          variantId: actualVariantId,
          quantity,
        },
      })
    }

    return NextResponse.json({ message: "Added to cart" }, { status: 201 })
  } catch (error) {
    console.error("Error adding to cart:", error)
    return NextResponse.json({ error: "Error adding to cart" }, { status: 500 })
  }
}

const updateCartSchema = z.object({
  itemId: z.string(),
  quantity: z.number().int().min(0),
})

// PATCH - Actualizar cantidad de item
export async function PATCH(request: NextRequest) {
  try {
    const owner = await resolveCartOwner(false)
    if (!owner) {
      return NextResponse.json({ error: "Cart not found" }, { status: 404 })
    }

    const body = await request.json()
    const validatedData = updateCartSchema.safeParse(body)
    if (!validatedData.success) {
      return NextResponse.json(
        { error: "Invalid data", details: validatedData.error.errors },
        { status: 400 }
      )
    }

    const { itemId, quantity } = validatedData.data

    const item = await prisma.cartItem.findUnique({
      where: { id: itemId },
      include: {
        cart: { select: { userId: true, sessionId: true } },
        product: { select: { stock: true, trackInventory: true } },
        variant: { select: { stock: true } },
      },
    })

    if (!item) {
      return NextResponse.json({ error: "Item not found" }, { status: 404 })
    }

    const belongs =
      (owner.userId && item.cart.userId === owner.userId) ||
      (owner.sessionId && item.cart.sessionId === owner.sessionId)
    if (!belongs) {
      return NextResponse.json({ error: "Item not found" }, { status: 404 })
    }

    if (quantity === 0) {
      await prisma.cartItem.delete({ where: { id: itemId } })
      return NextResponse.json({ message: "Item removed" })
    }

    const stockToCheck = item.variant ? item.variant.stock : item.product.stock
    if (item.product.trackInventory && stockToCheck < quantity) {
      return NextResponse.json({ error: "Not enough stock" }, { status: 400 })
    }

    await prisma.cartItem.update({
      where: { id: itemId },
      data: { quantity },
    })

    return NextResponse.json({ message: "Cart updated" })
  } catch (error) {
    console.error("Error updating cart:", error)
    return NextResponse.json({ error: "Error updating cart" }, { status: 500 })
  }
}

// DELETE - Eliminar item del carrito
export async function DELETE(request: NextRequest) {
  try {
    const owner = await resolveCartOwner(false)
    if (!owner) {
      return NextResponse.json({ error: "Cart not found" }, { status: 404 })
    }

    const { searchParams } = new URL(request.url)
    const itemId = searchParams.get("itemId")

    if (!itemId) {
      return NextResponse.json({ error: "itemId is required" }, { status: 400 })
    }

    const item = await prisma.cartItem.findUnique({
      where: { id: itemId },
      include: { cart: { select: { userId: true, sessionId: true } } },
    })

    if (!item) {
      return NextResponse.json({ error: "Item not found" }, { status: 404 })
    }

    const belongs =
      (owner.userId && item.cart.userId === owner.userId) ||
      (owner.sessionId && item.cart.sessionId === owner.sessionId)
    if (!belongs) {
      return NextResponse.json({ error: "Item not found" }, { status: 404 })
    }

    await prisma.cartItem.delete({ where: { id: itemId } })

    return NextResponse.json({ message: "Item removed" })
  } catch (error) {
    console.error("Error removing item:", error)
    return NextResponse.json({ error: "Error removing item" }, { status: 500 })
  }
}
