import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import {
  isUserSubscribedToProductNotify,
  toggleProductNotifySubscription,
} from "@/lib/product-release"
import { isProductScheduled } from "@/lib/product-status"

interface RouteParams {
  params: Promise<{ slug: string }>
}

async function resolveProduct(identifier: string) {
  return prisma.product.findFirst({
    where: {
      OR: [{ id: identifier }, { slug: identifier }],
    },
    select: {
      id: true,
      slug: true,
      status: true,
      metadata: true,
    },
  })
}

export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ subscribed: false })
    }

    const { slug } = await params
    const product = await resolveProduct(slug)
    if (!product) {
      return NextResponse.json({ subscribed: false })
    }

    const subscribed = await isUserSubscribedToProductNotify(
      product.id,
      session.user.id
    )
    return NextResponse.json({ subscribed })
  } catch (error) {
    console.error("Error checking product notify status:", error)
    return NextResponse.json({ subscribed: false }, { status: 500 })
  }
}

export async function POST(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 })
    }

    const { slug } = await params
    const product = await resolveProduct(slug)
    if (!product) {
      return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 })
    }

    if (!isProductScheduled(product)) {
      return NextResponse.json(
        { error: "Este producto ya está disponible o no tiene lanzamiento programado" },
        { status: 400 }
      )
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, email: true, name: true },
    })

    if (!user?.email) {
      return NextResponse.json({ error: "Usuario sin email configurado" }, { status: 400 })
    }

    const result = await toggleProductNotifySubscription(product.id, {
      id: user.id,
      email: user.email,
      name: user.name,
    })

    return NextResponse.json(result)
  } catch (error) {
    console.error("Error toggling product notify:", error)
    return NextResponse.json(
      { error: "No se pudo actualizar el aviso" },
      { status: 500 }
    )
  }
}
