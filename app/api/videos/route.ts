import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { auth } from "@/auth"
import { releaseDueVideos } from "@/lib/video-release"
import { broadcastVideoRelease } from "@/lib/release-broadcast"
import { getPublicVideoPoolWhere, isVideoNew, isVideoScheduled } from "@/lib/video-status"
import { setVideoDownloadOverride } from "@/lib/get-video-download-policy"
import { getVideoToken, getVideoPreviewUrl, isMuxSigningConfigured } from "@/lib/mux/client"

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
    result.push({
      url,
      order: result.length,
    })
  }

  return result
}

// POST - Crear video (admin only)
export async function POST(request: NextRequest) {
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

    const body = await request.json()
    const {
      title,
      slug,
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
      // Mux video IDs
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
      galleryImages !== undefined ? sanitizeVideoGalleryImages(galleryImages) : null

    // Verificar slug único
    const existingVideo = await prisma.video.findUnique({
      where: { slug },
    })

    if (existingVideo) {
      return NextResponse.json(
        { error: "A video with that slug already exists" },
        { status: 400 }
      )
    }

    const video = await prisma.video.create({
      data: {
        title,
        slug,
        description,
        thumbnailUrl,
        previewUrl: previewUrl || null,
        status: status || "DRAFT",
        publishedAt: status === "PUBLISHED" ? new Date() : null,
        minTierPlanId: minTierPlanId || null,
        isDiamondExclusive: isDiamondExclusive || false,
        isLimitedEdition: isLimitedEdition || false,
        limitedAccessUntil: limitedAccessUntil ? new Date(limitedAccessUntil) : null,
        releaseDate: releaseDate ? new Date(releaseDate) : new Date(),
        // Preview customization
        previewStartTime: previewStartTime ?? 0,
        previewEndTime: previewEndTime ?? 5,
        metaTitle,
        metaDescription,
        // Mux video IDs
        muxUploadId: muxUploadId || null,
        muxAssetId: muxAssetId || null,
        muxPlaybackId: muxPlaybackId || null,
        performers: performerIds?.length
          ? {
              create: performerIds.map((performerId: string) => ({
                performer: { connect: { id: performerId } },
              })),
            }
          : undefined,
        categories: categoryIds?.length
          ? {
              create: categoryIds.map((categoryId: string) => ({
                category: { connect: { id: categoryId } },
              })),
            }
          : undefined,
        relatedProducts: productIds?.length
          ? {
              create: productIds.map((productId: string) => ({
                product: { connect: { id: productId } },
              })),
            }
          : undefined,
        tags: tagIds?.length
          ? {
              create: tagIds.map((tagId: string) => ({
                tag: { connect: { id: tagId } },
              })),
            }
          : undefined,
        gallery: sanitizedGallery?.length
          ? {
              create: sanitizedGallery.map((item) => ({
                url: item.url,
                order: item.order,
              })),
            }
          : undefined,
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

    const isImmediatelyLive =
      video.status === "PUBLISHED" &&
      (!video.releaseDate || video.releaseDate.getTime() <= Date.now())

    if (isImmediatelyLive) {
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
        console.error(`Error broadcasting new video ${video.slug}:`, err)
      })
    }

    return NextResponse.json(video, { status: 201 })
  } catch (error) {
    console.error("Error creating video:", error)
    return NextResponse.json(
      { error: "Error creating video" },
      { status: 500 }
    )
  }
}

export async function GET(request: NextRequest) {
  try {
    await releaseDueVideos()
    const now = new Date()
    const nowMs = now.getTime()
    const { searchParams } = new URL(request.url)

    // Parámetros de paginación
    const page = parseInt(searchParams.get("page") || "1")
    const limit = parseInt(searchParams.get("limit") || "12")
    const skip = (page - 1) * limit

    // Filtros
    const categorySlug = searchParams.get("category")
    const performerSlug = searchParams.get("performer")
    const tagSlug = searchParams.get("tag")
    const search = searchParams.get("search")
    const sortBy = searchParams.get("sort") || "releaseDate"
    const sortOrder = searchParams.get("order") || "desc"

    // Obtener sesión para verificar plan de suscripción
    const session = await auth()
    let userPlan: { level: number; canAccessExclusive: boolean; canAccessLimitedEdition: boolean } | null = null

    if (session?.user?.id) {
      const user = await prisma.user.findUnique({
        where: { id: session.user.id },
        include: { SubscriptionPlan: true },
      })
      userPlan = user?.SubscriptionPlan || null
    }

    // Si no hay plan, usar el plan por defecto
    if (!userPlan) {
      const defaultPlan = await prisma.subscriptionPlan.findFirst({
        where: { isDefault: true, isActive: true },
      })
      if (defaultPlan) {
        userPlan = {
          level: defaultPlan.level,
          canAccessExclusive: defaultPlan.canAccessExclusive,
          canAccessLimitedEdition: defaultPlan.canAccessLimitedEdition,
        }
      } else {
        userPlan = { level: 0, canAccessExclusive: false, canAccessLimitedEdition: false }
      }
    }

    // Construir query (publicados + programados dentro de los próximos 10 días)
    const andConditions: Record<string, unknown>[] = [
      getPublicVideoPoolWhere(now) as Record<string, unknown>,
      {
        OR: [
          { minTierPlan: null },
          { minTierPlan: { level: { lte: userPlan.level } } },
        ],
      },
    ]

    const where: Record<string, unknown> = {
      AND: andConditions,
    }

    // Filtrar Diamond exclusives si no puede acceder
    if (!userPlan.canAccessExclusive) {
      where.isDiamondExclusive = false
    }

    // Filtrar Limited Edition si no puede acceder
    if (!userPlan.canAccessLimitedEdition) {
      andConditions.push({
        OR: [
          { isLimitedEdition: false },
          { limitedAccessUntil: { lte: now } },
          { limitedAccessUntil: null },
        ],
      })
    }

    // Filtro por categoría
    if (categorySlug) {
      where.categories = {
        some: {
          category: { slug: categorySlug },
        },
      }
    }

    // Filtro por performer
    if (performerSlug) {
      where.performers = {
        some: {
          performer: { slug: performerSlug },
        },
      }
    }

    // Filtro por tag
    if (tagSlug) {
      where.tags = {
        some: {
          tag: { slug: tagSlug },
        },
      }
    }

    // Búsqueda por texto
    if (search) {
      andConditions.push({
        OR: [
          { title: { contains: search, mode: "insensitive" } },
          { description: { contains: search, mode: "insensitive" } },
        ],
      })
    }

    // Ordenación
    const orderBy: Record<string, string> = {}
    if (sortBy === "releaseDate") {
      orderBy.releaseDate = sortOrder
    } else if (sortBy === "views") {
      orderBy.viewCount = sortOrder
    } else if (sortBy === "title") {
      orderBy.title = sortOrder
    }

    // Ejecutar query
    const [videos, total] = await Promise.all([
      prisma.video.findMany({
        where,
        orderBy,
        skip,
        take: limit,
        include: {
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
        },
      }),
      prisma.video.count({ where }),
    ])

    // Transformar respuesta con preview URL de video MP4 (sin exponer preview/stream para programados)
    const transformedVideos = await Promise.all(
      videos.map(async (video) => {
        const scheduled = isVideoScheduled(video, nowMs)
        let previewVideoUrl: string | null = null

        if (!scheduled) {
          // Respetar preview custom (R2) primero; si no existe, firmar capped-1080p.mp4 de Mux
          previewVideoUrl = video.previewUrl || null
          if (!previewVideoUrl && video.muxPlaybackId && isMuxSigningConfigured()) {
            try {
              const token = await getVideoToken(video.muxPlaybackId)
              previewVideoUrl = getVideoPreviewUrl(video.muxPlaybackId, token, "capped-1080p")
            } catch (error) {
              console.warn(`Failed to generate preview token for video ${video.id}:`, error)
            }
          }
        }

        return {
          id: video.id,
          slug: video.slug,
          title: video.title,
          description: video.description,
          thumbnailUrl: video.thumbnailUrl,
          previewUrl: previewVideoUrl,
          // Preview time settings for frontend
          previewStartTime: video.previewStartTime,
          previewEndTime: video.previewEndTime,
          duration: video.duration,
          releaseDate: video.releaseDate,
          comingSoon: scheduled,
          isNew: isVideoNew(video, nowMs),
          viewCount: video.viewCount,
          likeCount: video.likeCount,
          minTierPlan: video.minTierPlan,
          isLimitedEdition: video.isLimitedEdition,
          limitedAccessUntil: video.limitedAccessUntil,
          isDiamondExclusive: video.isDiamondExclusive,
          performers: video.performers.map((vp) => vp.performer),
          categories: video.categories.map((vc) => vc.category),
          tags: video.tags.map((vt) => vt.tag),
        }
      })
    )

    return NextResponse.json({
      videos: transformedVideos,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    })
  } catch (error) {
    console.error("Error fetching videos:", error)
    return NextResponse.json(
      { error: "Error fetching videos" },
      { status: 500 }
    )
  }
}
