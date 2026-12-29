import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { auth } from "@/auth"
import {
  getPlaybackToken,
  getThumbnailToken,
  isMuxSigningConfigured,
} from "@/lib/mux/client"
import {
  isSafeMuxId,
  resolveProductGallery,
  type ProductGalleryVideoItem,
} from "@/lib/product-media"

interface RouteParams {
  params: Promise<{ slug: string }>
}

/**
 * GET /api/products/[slug]/media-token?playbackId=...
 * Mints short-lived Mux playback + thumbnail tokens strictly for videos attached to this product's gallery.
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { slug } = await params
    const { searchParams } = new URL(request.url)
    const playbackId = searchParams.get("playbackId")?.trim()

    if (!playbackId || !isSafeMuxId(playbackId)) {
      return NextResponse.json({ error: "Valid playbackId is required" }, { status: 400 })
    }

    const product = await prisma.product.findUnique({
      where: { slug },
      select: {
        id: true,
        status: true,
        images: true,
        metadata: true,
      },
    })

    if (!product) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 })
    }

    const session = await auth()

    // Non-active products can only be previewed by admins
    if (product.status !== "ACTIVE") {
      if (!session?.user?.id) {
        return NextResponse.json({ error: "Product not found" }, { status: 404 })
      }
      const user = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { isAdmin: true },
      })
      if (!user?.isAdmin) {
        return NextResponse.json({ error: "Product not found" }, { status: 404 })
      }
    }

    const gallery = resolveProductGallery(product.images, product.metadata)
    const matchingVideo = gallery.find(
      (item): item is ProductGalleryVideoItem =>
        item.type === "video" &&
        item.source === "mux" &&
        item.muxPlaybackId === playbackId
    )

    if (!matchingVideo) {
      return NextResponse.json(
        { error: "Video is not associated with this product" },
        { status: 403 }
      )
    }

    if (!isMuxSigningConfigured()) {
      return NextResponse.json({
        token: null,
        thumbnailToken: null,
        configured: false,
      })
    }

    const [token, thumbnailToken] = await Promise.all([
      getPlaybackToken(playbackId, session?.user?.id),
      getThumbnailToken(playbackId).catch(() => null),
    ])

    return NextResponse.json(
      {
        token,
        thumbnailToken,
        configured: true,
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
        },
      }
    )
  } catch (error) {
    console.error("Error generating product media playback token:", error)
    return NextResponse.json(
      { error: "Error loading video stream" },
      { status: 500 }
    )
  }
}
