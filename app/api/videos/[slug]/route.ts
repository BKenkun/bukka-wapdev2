import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { auth } from "@/auth"
import { checkVideoAccess } from "@/lib/subscription-guard"
import { deleteMuxAsset, getVideoToken, getVideoPreviewUrl, isMuxSigningConfigured } from "@/lib/mux/client"
import { deleteLocalFile } from "@/lib/file-utils"
import { releaseDueVideos } from "@/lib/video-release"
import { broadcastVideoRelease } from "@/lib/release-broadcast"
import { isVideoNew, isVideoScheduled } from "@/lib/video-status"
import { setVideoDownloadOverride } from "@/lib/get-video-download-policy"

interface RouteParams {
  params: Promise<{ slug: string }>
}

interface SanitizedGalleryItem {
  id?: string
  url: string
  order: number
}

function isSafeMediaUrl(url: string): boolean {
  const trimmed = url.trim()
  if (!trimmed || trimmed.length > 2048) return false
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === "https:" || parsed.protocol === "http:"
  } catch {
    return false
  }
}

function sanitizeVideoGalleryImages(raw: unknown): SanitizedGalleryItem[] | null {
  if (!Array.isArray(raw)) return null
  const seenUrls = new Set<string>()
  const result: SanitizedGalleryItem[] = []

  for (const item of raw) {
    if (!item || typeof item !== "object") continue
    const record = item as { id?: unknown; url?: unknown }
    if (typeof record.url !== "string") continue
    const url = record.url.trim()
    if (!isSafeMediaUrl(url) || seenUrls.has(url)) continue
    seenUrls.add(url)
    const id =
      typeof record.id === "string" && record.id.trim().length > 0 && record.id.trim().length <= 64
        ? record.id.trim()
        : undefined
    result.push({
      id,
      url,
      order: result.length,
    })
  }

  return result
}

// PATCH - Actualizar video (admin only)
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

    const existingVideo = await prisma.video.findUnique({
      where: { slug },
    })

    if (!existingVideo) {
      return NextResponse.json({ error: "Video not found" }, { status: 404 })
    }

    const {
      title,
      slug: newSlug,
      description,
      thumbnailUrl,
      previewUrl,
      status,
      minTierPlanId,
      isDiamondExclusive,
      isLimitedEdition,
      limitedAccessUntil,
      releaseDate,
      // Preview customization
      previewStartTime,
      previewEndTime,
      metaTitle,
      metaDescription,
      performerIds,
      categoryIds,
      productIds,
      tagIds,
      galleryImages,
      // Mux video replacement
      muxUploadId,
      muxAssetId,
      muxPlaybackId,
      // Optional per-video download schedule override
      downloadOverride,
    } = body

    if (galleryImages !== undefined && !Array.isArray(galleryImages)) {
      return NextResponse.json(
        { error: "Invalid galleryImages format" },
        { status: 400 }
      )
    }

    const sanitizedGallery =
      galleryImages !== undefined ? sanitizeVideoGalleryImages(galleryImages) || [] : null

    // Si se está reemplazando el video (nuevo muxAssetId), eliminar el asset antiguo de Mux
    if (muxAssetId && existingVideo.muxAssetId && muxAssetId !== existingVideo.muxAssetId) {
      try {
        await deleteMuxAsset(existingVideo.muxAssetId)
        console.log(`Old Mux asset ${existingVideo.muxAssetId} deleted on video replacement`)
      } catch (muxError) {
        // Log el error pero continuar - el asset podría ya no existir
        console.error("Error deleting old Mux asset on replacement:", muxError)
      }
    }

    // Si se está reemplazando el thumbnail, eliminar el archivo antiguo
    if (thumbnailUrl && existingVideo.thumbnailUrl && thumbnailUrl !== existingVideo.thumbnailUrl) {
      await deleteLocalFile(existingVideo.thumbnailUrl)
    }

    // Si se está reemplazando el preview personalizado, eliminar el archivo antiguo
    if (previewUrl !== undefined && existingVideo.previewUrl && previewUrl !== existingVideo.previewUrl) {
      await deleteLocalFile(existingVideo.previewUrl)
    }

    // Si cambia el slug, verificar que no exista
    if (newSlug && newSlug !== slug) {
      const slugExists = await prisma.video.findUnique({
        where: { slug: newSlug },
      })
      if (slugExists) {
        return NextResponse.json(
          { error: "A video with that slug already exists" },
          { status: 400 }
        )
      }
    }

    // Actualizar relaciones de performers
    if (performerIds !== undefined) {
      await prisma.videoPerformer.deleteMany({
        where: { videoId: existingVideo.id },
      })

      if (performerIds.length > 0) {
        await prisma.videoPerformer.createMany({
          data: performerIds.map((performerId: string) => ({
            videoId: existingVideo.id,
            performerId,
          })),
        })
      }
    }

    // Actualizar relaciones de categorías
    if (categoryIds !== undefined) {
      await prisma.videoToCategory.deleteMany({
        where: { videoId: existingVideo.id },
      })

      if (categoryIds.length > 0) {
        await prisma.videoToCategory.createMany({
          data: categoryIds.map((categoryId: string) => ({
            videoId: existingVideo.id,
            categoryId,
          })),
        })
      }
    }

    // Actualizar relaciones de productos
    if (productIds !== undefined) {
      await prisma.videoProduct.deleteMany({
        where: { videoId: existingVideo.id },
      })

      if (productIds.length > 0) {
        await prisma.videoProduct.createMany({
          data: productIds.map((productId: string) => ({
            videoId: existingVideo.id,
            productId,
          })),
        })
      }
    }

    // Actualizar relaciones de tags
    if (tagIds !== undefined) {
      await prisma.videoTag.deleteMany({
        where: { videoId: existingVideo.id },
      })

      if (tagIds.length > 0) {
        await prisma.videoTag.createMany({
          data: tagIds.map((tagId: string) => ({
            videoId: existingVideo.id,
            tagId,
          })),
        })
      }
    }

    // Actualizar galería del video (solo registros DB, sin deleteLocalFile para no afectar fotos compartidas de actrices)
    if (sanitizedGallery !== null) {
      const existingGallery = await prisma.videoGalleryImage.findMany({
        where: { videoId: existingVideo.id },
        select: { id: true },
      })
      const existingIds = new Set(existingGallery.map((g) => g.id))
      const keptIds = new Set(
        sanitizedGallery
          .filter((item) => item.id && existingIds.has(item.id))
          .map((item) => item.id as string)
      )
      const idsToDelete = existingGallery
        .filter((g) => !keptIds.has(g.id))
        .map((g) => g.id)

      await prisma.$transaction(async (tx) => {
        if (idsToDelete.length > 0) {
          await tx.videoGalleryImage.deleteMany({
            where: {
              id: { in: idsToDelete },
              videoId: existingVideo.id,
            },
          })
        }

        for (const item of sanitizedGallery) {
          if (item.id && existingIds.has(item.id)) {
            await tx.videoGalleryImage.update({
              where: { id: item.id },
              data: {
                url: item.url,
                order: item.order,
              },
            })
          } else {
            await tx.videoGalleryImage.create({
              data: {
                videoId: existingVideo.id,
                url: item.url,
                order: item.order,
              },
            })
          }
        }
      })
    }

    const nextPublishedAt =
      status === "PUBLISHED"
        ? existingVideo.publishedAt ?? new Date()
        : status === "SCHEDULED" || status === "DRAFT"
          ? null
          : undefined

    const video = await prisma.video.update({
      where: { id: existingVideo.id },
      data: {
        title,
        slug: newSlug || slug,
        description,
        thumbnailUrl,
        previewUrl: previewUrl || null,
        status,
        ...(nextPublishedAt !== undefined && { publishedAt: nextPublishedAt }),
        minTierPlanId: minTierPlanId !== undefined ? minTierPlanId : undefined,
        isDiamondExclusive,
        isLimitedEdition,
        limitedAccessUntil: limitedAccessUntil ? new Date(limitedAccessUntil) : null,
        releaseDate: releaseDate ? new Date(releaseDate) : undefined,
        // Preview customization
        previewStartTime: previewStartTime !== undefined ? previewStartTime : undefined,
        previewEndTime: previewEndTime !== undefined ? previewEndTime : undefined,
        metaTitle,
        metaDescription,
        // Mux fields (for video replacement)
        ...(muxUploadId !== undefined && { muxUploadId }),
        ...(muxAssetId !== undefined && { muxAssetId }),
        ...(muxPlaybackId !== undefined && { muxPlaybackId }),
      },
      include: {
        performers: { include: { performer: true } },
        categories: { include: { category: true } },
        relatedProducts: { include: { product: true } },
        tags: { include: { tag: true } },
        gallery: { orderBy: { order: "asc" } },
      },
    })

    if (downloadOverride !== undefined) {
      await setVideoDownloadOverride(video.id, downloadOverride)
    }

    const nowMs = Date.now()
    const wasLive =
      existingVideo.status === "PUBLISHED" &&
      (!existingVideo.releaseDate || existingVideo.releaseDate.getTime() <= nowMs)
    const isNowLive =
      video.status === "PUBLISHED" &&
      (!video.releaseDate || video.releaseDate.getTime() <= nowMs)

    if (!wasLive && isNowLive) {
      const performerNames =
        video.performers.map((p) => p.performer.name).join(" & ") || null
      const categoryName = video.categories[0]?.category.name || null

      void broadcastVideoRelease(
        {
          id: video.id,
          slug: video.slug,
          title: video.title,
          description: video.description,
          thumbnailUrl: video.thumbnailUrl,
          performerNames,
          categoryName,
        },
        { authorUserId: session.user.id }
      ).catch((err) => {
        console.error(`Error broadcasting published video ${video.slug}:`, err)
      })
    }

    return NextResponse.json(video)
  } catch (error) {
    console.error("Error updating video:", error)
    return NextResponse.json(
      { error: "Error updating video" },
      { status: 500 }
    )
  }
}

// DELETE - Eliminar video (admin only)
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

    const video = await prisma.video.findUnique({
      where: { slug },
      select: {
        id: true,
        muxAssetId: true,
        thumbnailUrl: true,
        previewUrl: true,
      },
    })

    if (!video) {
      return NextResponse.json({ error: "Video not found" }, { status: 404 })
    }

    // Eliminar asset de Mux si existe
    if (video.muxAssetId) {
      try {
        await deleteMuxAsset(video.muxAssetId)
        console.log(`Mux asset ${video.muxAssetId} deleted successfully`)
      } catch (muxError) {
        // Log el error pero continuar con la eliminación de la BD
        // El asset podría ya no existir en Mux
        console.error("Error deleting Mux asset:", muxError)
      }
    }

    // Eliminar archivos locales (thumbnail y preview)
    await deleteLocalFile(video.thumbnailUrl)
    await deleteLocalFile(video.previewUrl)

    // Eliminar video de la base de datos
    await prisma.video.delete({
      where: { id: video.id },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Error deleting video:", error)
    return NextResponse.json(
      { error: "Error deleting video" },
      { status: 500 }
    )
  }
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    await releaseDueVideos()
    const { slug } = await params

    const video = await prisma.video.findUnique({
      where: { slug },
      include: {
        subtitles: true,
        minTierPlan: {
          select: { id: true, slug: true, name: true, level: true },
        },
        performers: {
          include: {
            performer: {
              select: {
                id: true,
                slug: true,
                name: true,
                profileImage: true,
                bio: true,
              },
            },
          },
        },
        categories: {
          include: {
            category: {
              select: {
                id: true,
                slug: true,
                name: true,
              },
            },
          },
        },
        tags: {
          include: {
            tag: {
              select: {
                id: true,
                slug: true,
                name: true,
              },
            },
          },
        },
        gallery: {
          orderBy: { order: "asc" },
        },
        relatedProducts: {
          include: {
            product: {
              select: {
                id: true,
                slug: true,
                name: true,
                price: true,
                images: true,
              },
            },
          },
        },
      },
    })

    if (!video) {
      return NextResponse.json({ error: "Video not found" }, { status: 404 })
    }

    const nowMs = Date.now()
    let effectiveStatus = video.status
    let effectivePublishedAt = video.publishedAt
    if (effectiveStatus === "SCHEDULED" && video.releaseDate && video.releaseDate.getTime() <= nowMs) {
      await releaseDueVideos({ force: true })
      const refreshed = await prisma.video.findUnique({
        where: { id: video.id },
        select: { status: true, publishedAt: true },
      })
      if (refreshed) {
        effectiveStatus = refreshed.status
        effectivePublishedAt = refreshed.publishedAt
      }
    }

    if (effectiveStatus === "DRAFT" || effectiveStatus === "ARCHIVED") {
      return NextResponse.json({ error: "Video not found" }, { status: 404 })
    }

    if (isVideoScheduled({ status: effectiveStatus, releaseDate: video.releaseDate }, nowMs)) {
      return NextResponse.json({
        id: video.id,
        slug: video.slug,
        title: video.title,
        description: video.description,
        thumbnailUrl: video.thumbnailUrl,
        previewUrl: null,
        duration: video.duration,
        releaseDate: video.releaseDate,
        comingSoon: true,
        isNew: false,
        viewCount: video.viewCount,
        likeCount: video.likeCount,
        performers: video.performers.map((vp) => vp.performer),
        categories: video.categories.map((vc) => vc.category),
        tags: video.tags.map((vt) => vt.tag),
        access: {
          hasAccess: false,
          reason: "SCHEDULED",
          availableAt: video.releaseDate,
        },
      })
    }

    // Verificar acceso
    const session = await auth()
    let user = null

    if (session?.user?.id) {
      user = await prisma.user.findUnique({
        where: { id: session.user.id },
        include: {
          SubscriptionPlan: true,
        },
      })
    }

    const accessResult = await checkVideoAccess(
      user ? {
        id: user.id,
        subscriptionPlanId: user.subscriptionPlanId,
        subscriptionPlan: user.SubscriptionPlan,
        subscriptionEnd: user.subscriptionEnd,
      } : null,
      {
        minTierPlanId: video.minTierPlanId,
        minTierPlan: video.minTierPlan,
        isDiamondExclusive: video.isDiamondExclusive,
        isLimitedEdition: video.isLimitedEdition,
        limitedAccessUntil: video.limitedAccessUntil,
      }
    )

    // Incrementar vistas si tiene acceso
    if (accessResult.hasAccess) {
      await prisma.video.update({
        where: { id: video.id },
        data: { viewCount: { increment: 1 } },
      })

      // Registrar en historial si está autenticado
      if (user) {
        await prisma.watchHistory.upsert({
          where: {
            userId_videoId: {
              userId: user.id,
              videoId: video.id,
            },
          },
          update: {
            lastWatchedAt: new Date(),
          },
          create: {
            userId: user.id,
            videoId: video.id,
          },
        })
      }
    }

    // Generar URL del preview MP4 video (respetando preview custom R2 primero)
    let previewVideoUrl = video.previewUrl || null
    if (!previewVideoUrl && video.muxPlaybackId && isMuxSigningConfigured()) {
      try {
        const token = await getVideoToken(video.muxPlaybackId)
        previewVideoUrl = getVideoPreviewUrl(video.muxPlaybackId, token, "capped-1080p")
      } catch (error) {
        console.warn(`Failed to generate preview token for video ${video.id}:`, error)
      }
    }

    // Transformar respuesta
    const response = {
      id: video.id,
      slug: video.slug,
      title: video.title,
      description: video.description,
      thumbnailUrl: video.thumbnailUrl,
      previewUrl: previewVideoUrl,
      duration: video.duration,
      releaseDate: video.releaseDate,
      comingSoon: false,
      isNew: isVideoNew(
        { status: effectiveStatus, publishedAt: effectivePublishedAt, releaseDate: video.releaseDate },
        nowMs
      ),
      viewCount: video.viewCount + (accessResult.hasAccess ? 1 : 0),
      likeCount: video.likeCount,
      minTierPlan: video.minTierPlan,
      isLimitedEdition: video.isLimitedEdition,
      isDiamondExclusive: video.isDiamondExclusive,
      limitedAccessUntil: video.limitedAccessUntil,
      metaTitle: video.metaTitle,
      metaDescription: video.metaDescription,
      performers: video.performers.map((vp) => vp.performer),
      categories: video.categories.map((vc) => vc.category),
      tags: video.tags.map((vt) => vt.tag),
      gallery: video.gallery,
      relatedProducts: video.relatedProducts.map((vp) => vp.product),
      subtitles: video.subtitles,
      // Preview settings
      previewSettings: {
        startTime: video.previewStartTime,
        endTime: video.previewEndTime,
        duration: video.previewEndTime - video.previewStartTime,
      },
      // Información de acceso
      access: accessResult.hasAccess
        ? {
            hasAccess: true,
            maxQuality: accessResult.maxQuality,
            muxPlaybackId: video.muxPlaybackId,
          }
        : {
            hasAccess: false,
            reason: accessResult.reason,
            requiredPlanName: accessResult.requiredPlanName,
            availableAt: accessResult.availableAt,
          },
    }

    return NextResponse.json(response)
  } catch (error) {
    console.error("Error fetching video:", error)
    return NextResponse.json(
      { error: "Error fetching video" },
      { status: 500 }
    )
  }
}
