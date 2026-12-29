import { NextRequest, NextResponse } from "next/server"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { auth } from "@/auth"
import { broadcastProductRelease } from "@/lib/release-broadcast"
import { sanitizeProductMetadata } from "@/lib/product-media"
import { releaseDueProducts } from "@/lib/product-release"
import {
  getProductReleaseDateIso,
  getProductReleaseSchedule,
  isProductNew,
  isProductScheduled,
} from "@/lib/product-status"

interface RouteParams {
  params: Promise<{ slug: string }>
}

// PATCH - Actualizar producto (admin only)
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authorized" }, { status: 401 })
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { isAdmin: true },
    })

    if (!user?.isAdmin) {
      return NextResponse.json({ error: "Not authorized" }, { status: 403 })
    }

    const { slug } = await params
    const body = await request.json()

    const existingProduct = await prisma.product.findUnique({
      where: { slug },
    })

    if (!existingProduct) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 })
    }

    const {
      name,
      slug: newSlug,
      description,
      price,
      compareAtPrice,
      sku,
      stock,
      trackInventory,
      images,
      status,
      riskLevel,
      performerIds,
      categoryIds,
      tagIds,
      productType,
      weight,
      metadata,
      releaseDate,
      previewWindowDays,
    } = body

    // Si cambia el slug, verificar que no exista
    if (newSlug && newSlug !== slug) {
      const slugExists = await prisma.product.findUnique({
        where: { slug: newSlug },
      })
      if (slugExists) {
        return NextResponse.json(
          { error: "A product with that slug already exists" },
          { status: 400 }
        )
      }
    }

    // Si cambia el SKU, verificar que no exista
    if (sku && sku !== existingProduct.sku) {
      const skuExists = await prisma.product.findUnique({
        where: { sku },
      })
      if (skuExists) {
        return NextResponse.json(
          { error: "A product with that SKU already exists" },
          { status: 400 }
        )
      }
    }

    // Actualizar categorías
    if (categoryIds !== undefined) {
      await prisma.productToCategory.deleteMany({
        where: { productId: existingProduct.id },
      })

      if (categoryIds.length > 0) {
        await prisma.productToCategory.createMany({
          data: categoryIds.map((categoryId: string) => ({
            productId: existingProduct.id,
            categoryId,
          })),
        })
      }
    }

    // Actualizar performers (many-to-many)
    if (performerIds !== undefined) {
      await prisma.productPerformer.deleteMany({
        where: { productId: existingProduct.id },
      })

      if (performerIds.length > 0) {
        await prisma.productPerformer.createMany({
          data: performerIds.map((performerId: string) => ({
            productId: existingProduct.id,
            performerId,
          })),
        })
      }
    }

    // Actualizar tags (many-to-many)
    if (tagIds !== undefined) {
      await prisma.productTag.deleteMany({
        where: { productId: existingProduct.id },
      })

      if (tagIds.length > 0) {
        await prisma.productTag.createMany({
          data: tagIds.map((tagId: string) => ({
            productId: existingProduct.id,
            tagId,
          })),
        })
      }
    }

    // Merge existing metadata with incoming metadata & scheduling state
    const existingMetaObj: Record<string, unknown> =
      existingProduct.metadata &&
      typeof existingProduct.metadata === "object" &&
      !Array.isArray(existingProduct.metadata)
        ? { ...(existingProduct.metadata as Record<string, unknown>) }
        : {}

    const baseMetaObj: Record<string, unknown> =
      metadata !== undefined
        ? metadata && typeof metadata === "object" && !Array.isArray(metadata)
          ? {
              // preserve digital metadata if caller didn't send them explicitly
              ...(existingMetaObj.isDigital !== undefined ? { isDigital: existingMetaObj.isDigital } : {}),
              ...(existingMetaObj.digitalType !== undefined ? { digitalType: existingMetaObj.digitalType } : {}),
              ...(existingMetaObj.calendarCampaignYear !== undefined ? { calendarCampaignYear: existingMetaObj.calendarCampaignYear } : {}),
              ...(existingMetaObj.calendarEditionId !== undefined ? { calendarEditionId: existingMetaObj.calendarEditionId } : {}),
              ...(existingMetaObj.calendarMode !== undefined ? { calendarMode: existingMetaObj.calendarMode } : {}),
              ...(existingMetaObj.calendarPerformerId !== undefined ? { calendarPerformerId: existingMetaObj.calendarPerformerId } : {}),
              ...(metadata as Record<string, unknown>),
            }
          : {}
        : existingMetaObj

    let resolvedDbStatus: "DRAFT" | "ACTIVE" | "ARCHIVED" | undefined =
      status === "DRAFT" || status === "ACTIVE" || status === "ARCHIVED"
        ? status
        : undefined
    let metadataTouched = metadata !== undefined

    if (status === "SCHEDULED") {
      const existingSchedule = getProductReleaseSchedule(existingMetaObj)
      const parsedDate = releaseDate
        ? new Date(String(releaseDate))
        : existingSchedule?.releaseDate
        ? new Date(existingSchedule.releaseDate)
        : null
      if (!parsedDate || Number.isNaN(parsedDate.getTime())) {
        return NextResponse.json(
          { error: "Debes indicar una fecha y hora de lanzamiento válida para programar el producto" },
          { status: 400 }
        )
      }
      const now = new Date()
      const winDays = Number.isFinite(Number(previewWindowDays))
        ? Number(previewWindowDays)
        : existingSchedule?.previewWindowDays ?? 10
      if (parsedDate <= now) {
        resolvedDbStatus = "ACTIVE"
        baseMetaObj.releaseSchedule = {
          scheduled: false,
          releaseDate: parsedDate.toISOString(),
          publishedAt: now.toISOString(),
          previewWindowDays: winDays,
        }
      } else {
        resolvedDbStatus = "DRAFT"
        baseMetaObj.releaseSchedule = {
          scheduled: true,
          releaseDate: parsedDate.toISOString(),
          previewWindowDays: winDays,
        }
      }
      metadataTouched = true
    } else if (status === "ACTIVE") {
      const existingSchedule = getProductReleaseSchedule(existingMetaObj)
      if (existingSchedule?.scheduled || existingProduct.status !== "ACTIVE") {
        baseMetaObj.releaseSchedule = {
          scheduled: false,
          releaseDate: existingSchedule?.releaseDate ?? new Date().toISOString(),
          publishedAt: existingSchedule?.publishedAt ?? new Date().toISOString(),
          previewWindowDays: existingSchedule?.previewWindowDays ?? 10,
        }
        metadataTouched = true
      }
    } else if (status === "DRAFT" || status === "ARCHIVED") {
      if (baseMetaObj.releaseSchedule) {
        delete baseMetaObj.releaseSchedule
        metadataTouched = true
      }
    }

    const sanitizedMeta = metadataTouched
      ? (sanitizeProductMetadata(baseMetaObj) as Prisma.InputJsonValue | null) ?? Prisma.JsonNull
      : undefined

    const product = await prisma.product.update({
      where: { id: existingProduct.id },
      data: {
        name,
        slug: newSlug || slug,
        description,
        price,
        compareAtPrice,
        sku: sku || null,
        stock,
        trackInventory,
        images,
        ...(resolvedDbStatus !== undefined && { status: resolvedDbStatus }),
        riskLevel,
        productType: productType || undefined,
        weight: weight !== undefined ? weight : undefined,
        ...(metadataTouched ? { metadata: sanitizedMeta } : {}),
      },
      include: {
        performers: {
          include: {
            performer: {
              select: { id: true, slug: true, name: true, profileImage: true },
            },
          },
        },
        ProductToCategory: { include: { ShopCategory: true } },
      },
    })

    if (existingProduct.status !== "ACTIVE" && product.status === "ACTIVE") {
      const performerNames =
        product.performers.map((p) => p.performer.name).join(" & ") || null
      const categoryName = product.ProductToCategory[0]?.ShopCategory.name || null

      void broadcastProductRelease(
        {
          id: product.id,
          slug: product.slug,
          name: product.name,
          description: product.description,
          price: product.price,
          imageUrl: product.images[0] || null,
          categoryName,
          performerNames,
        },
        { authorUserId: session.user.id }
      ).catch((err) => {
        console.error(`Error broadcasting active product ${product.slug}:`, err)
      })
    }

    return NextResponse.json(product)
  } catch (error) {
    console.error("Error updating product:", error)
    return NextResponse.json(
      { error: "Error updating product" },
      { status: 500 }
    )
  }
}

// DELETE - Eliminar producto (admin only)
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authorized" }, { status: 401 })
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { isAdmin: true },
    })

    if (!user?.isAdmin) {
      return NextResponse.json({ error: "Not authorized" }, { status: 403 })
    }

    const { slug } = await params

    const product = await prisma.product.findUnique({
      where: { slug },
    })

    if (!product) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 })
    }

    await prisma.product.delete({
      where: { id: product.id },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Error deleting product:", error)
    return NextResponse.json(
      { error: "Error deleting product" },
      { status: 500 }
    )
  }
}

// GET - Obtener producto por slug
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    await releaseDueProducts()
    const { slug } = await params

    const product = await prisma.product.findUnique({
      where: { slug },
      include: {
        performers: {
          include: {
            performer: {
              select: { id: true, slug: true, name: true, profileImage: true },
            },
          },
        },
        ProductToCategory: {
          include: {
            ShopCategory: {
              select: { id: true, slug: true, name: true },
            },
          },
        },
        VideoProduct: {
          include: {
            video: {
              select: {
                id: true,
                slug: true,
                title: true,
                thumbnailUrl: true,
              },
            },
          },
        },
      },
    })

    if (!product) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 })
    }

    const nowMs = Date.now()
    return NextResponse.json({
      id: product.id,
      slug: product.slug,
      name: product.name,
      description: product.description,
      price: product.price,
      compareAtPrice: product.compareAtPrice,
      sku: product.sku,
      stock: product.stock,
      trackInventory: product.trackInventory,
      images: product.images,
      riskLevel: product.riskLevel,
      status: product.status,
      comingSoon: isProductScheduled(product, nowMs),
      releaseDate: getProductReleaseDateIso(product),
      isNew: isProductNew(product, nowMs),
      performers: product.performers.map((pp) => pp.performer),
      categories: product.ProductToCategory.map((pc) => pc.ShopCategory),
      relatedVideos: product.VideoProduct.map((pv) => pv.video),
    })
  } catch (error) {
    console.error("Error fetching product:", error)
    return NextResponse.json(
      { error: "Error fetching product" },
      { status: 500 }
    )
  }
}
