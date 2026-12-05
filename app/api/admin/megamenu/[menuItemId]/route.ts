import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import { auth } from "@/auth"
import { z } from "zod"
import type { VideoSourceType } from "@prisma/client"
import {
  isPerformersMegamenuItem,
  isShopMegamenuItem,
  isVideosMegamenuItem,
  MEGAMENU_FRESHNESS_RULES,
  MEGAMENU_PERFORMER_SOURCES,
  MEGAMENU_PRODUCT_SOURCES,
  MEGAMENU_SECONDARY_VIDEO_SOURCES,
} from "@/lib/megamenu-performer"

interface RouteParams {
  params: Promise<{ menuItemId: string }>
}

const megamenuLinkSchema = z.object({
  id: z.string(),
  label: z.string(),
  url: z.string().optional(),
  pageId: z.string().optional(),
  categoryId: z.string().optional(),
  systemCollectionSlug: z.string().optional(),
  openInNewTab: z.boolean(),
})

const carouselCountSchema = z
  .number()
  .int()
  .refine((n) => n === 0 || (n >= 3 && n <= 12), {
    message: "El número de elementos debe ser 0 (todos) o entre 3 y 12",
  })

const megamenuConfigSchema = z.object({
  featuredPerformerIds: z.array(z.string()).max(12),
  performerSource: z.enum(MEGAMENU_PERFORMER_SOURCES).default("MANUAL"),
  performerFreshnessRule: z.enum(MEGAMENU_FRESHNESS_RULES).default("DAYS_3"),
  performerMixCount: carouselCountSchema.default(0),
  featuredProductIds: z.array(z.string()).max(12).default([]),
  productSource: z.enum(MEGAMENU_PRODUCT_SOURCES).default("MANUAL"),
  productAutoCount: carouselCountSchema.default(0),
  videoSource: z.enum(["MANUAL", "CATEGORY", "LATEST", "POPULAR"]),
  videoIds: z.array(z.string()).max(8),
  videoCategoryId: z.string().nullable(),
  secondaryVideoSource: z.enum(MEGAMENU_SECONDARY_VIDEO_SOURCES).default("NONE"),
  secondaryVideoTitle: z.string().max(80).default(""),
  secondaryVideoIds: z.array(z.string()).max(8).default([]),
  secondaryVideoCategoryId: z.string().nullable().default(null),
  links: z.array(megamenuLinkSchema),
  linksSectionTitle: z.string().default("Descubre"),
})

// GET - Get megamenu config for a menu item
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    await ensureDbSchemaSynced()
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 })
    }

    const adminUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { isAdmin: true },
    })

    if (!adminUser?.isAdmin) {
      return NextResponse.json({ error: "No autorizado" }, { status: 403 })
    }

    const { menuItemId } = await params

    const config = await prisma.megamenuConfig.findUnique({
      where: { menuItemId },
    })

    return NextResponse.json({ config })
  } catch (error) {
    console.error("Error fetching megamenu config:", error)
    return NextResponse.json({ error: "Error al obtener configuración" }, { status: 500 })
  }
}

// POST/PUT - Create or update megamenu config
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    await ensureDbSchemaSynced()
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 })
    }

    const adminUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { isAdmin: true },
    })

    if (!adminUser?.isAdmin) {
      return NextResponse.json({ error: "No autorizado" }, { status: 403 })
    }

    const { menuItemId } = await params
    const body = await request.json()
    const data = megamenuConfigSchema.parse(body)

    // Verify menu item exists
    const menuItem = await prisma.menuItem.findUnique({
      where: { id: menuItemId },
    })

    if (!menuItem) {
      return NextResponse.json({ error: "Menu item no encontrado" }, { status: 404 })
    }

    // Scope safeguard: each automatic mode only applies to its matching megamenu
    let effectivePerformerSource: "MANUAL" | "AUTO_RECENT_OR_RANDOM" | "AUTO_PERFORMERS_MIX" = "MANUAL"
    if (isVideosMegamenuItem(menuItem) && data.performerSource === "AUTO_RECENT_OR_RANDOM") {
      effectivePerformerSource = "AUTO_RECENT_OR_RANDOM"
    } else if (isPerformersMegamenuItem(menuItem) && data.performerSource === "AUTO_PERFORMERS_MIX") {
      effectivePerformerSource = "AUTO_PERFORMERS_MIX"
    }

    const effectiveProductSource: "MANUAL" | "AUTO_IN_STOCK_RANDOM" =
      isShopMegamenuItem(menuItem) && data.productSource === "AUTO_IN_STOCK_RANDOM"
        ? "AUTO_IN_STOCK_RANDOM"
        : "MANUAL"

    const effectiveSecondaryVideoSource = isVideosMegamenuItem(menuItem)
      ? data.secondaryVideoSource
      : "NONE"
    const effectiveSecondaryVideoTitle =
      effectiveSecondaryVideoSource === "NONE" ? "" : data.secondaryVideoTitle.trim()
    const effectiveSecondaryVideoIds =
      effectiveSecondaryVideoSource === "MANUAL" ? data.secondaryVideoIds : []
    const effectiveSecondaryVideoCategoryId =
      effectiveSecondaryVideoSource === "CATEGORY" ? data.secondaryVideoCategoryId : null

    // Upsert megamenu config
    const config = await prisma.megamenuConfig.upsert({
      where: { menuItemId },
      update: {
        featuredPerformerIds: data.featuredPerformerIds,
        performerSource: effectivePerformerSource,
        performerFreshnessRule: data.performerFreshnessRule,
        performerMixCount: data.performerMixCount,
        featuredProductIds: data.featuredProductIds,
        productSource: effectiveProductSource,
        productAutoCount: data.productAutoCount,
        videoSource: data.videoSource as VideoSourceType,
        videoIds: data.videoIds,
        videoCategoryId: data.videoCategoryId,
        secondaryVideoSource: effectiveSecondaryVideoSource,
        secondaryVideoTitle: effectiveSecondaryVideoTitle,
        secondaryVideoIds: effectiveSecondaryVideoIds,
        secondaryVideoCategoryId: effectiveSecondaryVideoCategoryId,
        links: data.links,
        linksSectionTitle: data.linksSectionTitle,
      },
      create: {
        menuItemId,
        featuredPerformerIds: data.featuredPerformerIds,
        performerSource: effectivePerformerSource,
        performerFreshnessRule: data.performerFreshnessRule,
        performerMixCount: data.performerMixCount,
        featuredProductIds: data.featuredProductIds,
        productSource: effectiveProductSource,
        productAutoCount: data.productAutoCount,
        videoSource: data.videoSource as VideoSourceType,
        videoIds: data.videoIds,
        videoCategoryId: data.videoCategoryId,
        secondaryVideoSource: effectiveSecondaryVideoSource,
        secondaryVideoTitle: effectiveSecondaryVideoTitle,
        secondaryVideoIds: effectiveSecondaryVideoIds,
        secondaryVideoCategoryId: effectiveSecondaryVideoCategoryId,
        links: data.links,
        linksSectionTitle: data.linksSectionTitle,
      },
    })

    // Update menu item to have hasMegamenu = true
    await prisma.menuItem.update({
      where: { id: menuItemId },
      data: { hasMegamenu: true },
    })

    return NextResponse.json({ config })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 })
    }
    console.error("Error saving megamenu config:", error)
    return NextResponse.json({ error: "Error al guardar configuración" }, { status: 500 })
  }
}

// DELETE - Delete megamenu config
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 })
    }

    const adminUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { isAdmin: true },
    })

    if (!adminUser?.isAdmin) {
      return NextResponse.json({ error: "No autorizado" }, { status: 403 })
    }

    const { menuItemId } = await params

    // Delete megamenu config if exists
    await prisma.megamenuConfig.deleteMany({
      where: { menuItemId },
    })

    // Update menu item
    await prisma.menuItem.update({
      where: { id: menuItemId },
      data: { hasMegamenu: false },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Error deleting megamenu config:", error)
    return NextResponse.json({ error: "Error al eliminar configuración" }, { status: 500 })
  }
}
