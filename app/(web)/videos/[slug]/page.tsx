import { notFound } from "next/navigation"
import Link from "next/link"
import Image from "next/image"
import { prisma } from "@/lib/prisma"
import { auth } from "@/auth"
import { ProductSidebar } from "@/components/product-sidebar"
import { VideoActionButtons } from "@/components/video-action-buttons"
import { VideoDetailLayout } from "@/components/video-detail-layout"
import type { GalleryLightboxItem } from "@/components/interactive-gallery-lightbox"
import { MuxVideoPlayer } from "@/components/mux-video-player"
import { VideoPlayer } from "@/components/video-player"
import { getVideoAccessSettings } from "@/lib/get-video-access-settings"
import { hasActivePaidSubscription } from "@/lib/subscription-guard"
import { getVideoDownloadOverride } from "@/lib/get-video-download-policy"
import { evaluateVideoDownloadAvailability } from "@/lib/video-download-policy"
import { HomeSectionRenderer } from "@/components/home/home-section-renderer"
import { VideoComingSoonView } from "@/components/video-coming-soon-view"
import { VideosPageClient } from "../videos-page-client"
import { getVideoToken, getVideoPreviewUrl, isMuxSigningConfigured } from "@/lib/mux/client"
import { releaseDueVideos } from "@/lib/video-release"
import { getPublicVideoPoolWhere, isVideoNew, isVideoScheduled } from "@/lib/video-status"
import {
  getSystemCollectionBySlug,
  getVideosForSystemCollection,
  getVideoCountForSystemCollection,
} from "@/lib/system-collections"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import { COMMUNITY_AUTHOR_SELECT, serializeCommunityAuthor } from "@/lib/community-author"
import { getRequestLocale } from "@/lib/i18n/server"
import { formatLocaleDate, formatLocaleNumber } from "@/lib/i18n/format"
import {
  getCachedTranslations,
  getCachedTranslationsBatch,
  pickBatchTranslation,
} from "@/lib/i18n/content-translation"
import {
  EntityTranslationProvider,
  TranslatedText,
  TranslationStatusToggle,
} from "@/components/i18n/entity-translation-provider"
import type { Metadata } from "next"

interface PageProps {
  params: Promise<{ slug: string }>
  searchParams: Promise<{
    page?: string
    sort?: string
    performers?: string
    tags?: string
  }>
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const [{ slug }, locale] = await Promise.all([params, getRequestLocale()])

  // Check if it's a system collection
  const systemCollection = await getSystemCollectionBySlug(slug)
  if (systemCollection && systemCollection.isEnabled) {
    return {
      title: `${systemCollection.name} - Videos`,
      description: systemCollection.description || `Videos ${systemCollection.name.toLowerCase()}`,
    }
  }

  // Check if it's a category
  const category = await prisma.videoCategory.findUnique({
    where: { slug },
    select: { id: true, name: true, description: true },
  })

  if (category) {
    const cachedCat = await getCachedTranslations("VIDEO_CATEGORY", category.id, locale, {
      name: category.name,
      description: category.description,
    })
    const catName = cachedCat.fields.name || category.name
    const catDesc = cachedCat.fields.description || category.description
    return {
      title: `${catName} - Videos`,
      description: catDesc || `${catName} videos`,
    }
  }

  // Check if it's a video (only expose PUBLISHED or SCHEDULED metadata)
  const video = await prisma.video.findUnique({
    where: { slug },
    select: { id: true, title: true, description: true, status: true },
  })

  if (video && (video.status === "PUBLISHED" || video.status === "SCHEDULED")) {
    const cachedVideo = await getCachedTranslations("VIDEO", video.id, locale, {
      title: video.title,
      description: video.description,
    })
    return {
      title: cachedVideo.fields.title || video.title,
      description: cachedVideo.fields.description || video.description || undefined,
    }
  }

  return { title: "Not found" }
}

export default async function VideoOrCategoryPage({ params, searchParams }: PageProps) {
  const { slug } = await params

  // First, check if the slug matches a system collection
  const systemCollection = await getSystemCollectionBySlug(slug)
  if (systemCollection && systemCollection.isEnabled) {
    return <SystemCollectionPage collection={systemCollection} searchParams={searchParams} />
  }

  // Then, check if the slug matches a category
  const category = await prisma.videoCategory.findUnique({
    where: { slug },
    select: { id: true, name: true, slug: true, description: true },
  })

  // If it's a category, render the category page
  if (category) {
    return <CategoryPage category={category} searchParams={searchParams} />
  }

  // Otherwise, render the video detail page
  return <VideoDetailPage slug={slug} />
}

// Category Page Component
async function CategoryPage({
  category,
  searchParams,
}: {
  category: { id: string; name: string; slug: string; description: string | null }
  searchParams: Promise<{
    page?: string
    sort?: string
    performers?: string
    tags?: string
  }>
}) {
  await releaseDueVideos()
  const now = new Date()
  const nowMs = now.getTime()
  const search = await searchParams

  const page = Number(search.page) || 1
  const pageSize = 12
  const skip = (page - 1) * pageSize

  const performerSlugs = search.performers?.split(",").filter(Boolean) || []
  const tagSlugs = search.tags?.split(",").filter(Boolean) || []
  const sortOption = search.sort || "newest"

  let orderBy: Record<string, string> = { releaseDate: "desc" }
  switch (sortOption) {
    case "popular":
      orderBy = { viewCount: "desc" }
      break
    case "oldest":
      orderBy = { releaseDate: "asc" }
      break
    case "title":
      orderBy = { title: "asc" }
      break
    case "newest":
    default:
      orderBy = { releaseDate: "desc" }
  }

  const whereClause: Record<string, unknown> = {
    AND: [getPublicVideoPoolWhere(now)],
    categories: {
      some: {
        categoryId: category.id,
      },
    },
  }

  if (performerSlugs.length > 0) {
    whereClause.performers = {
      some: {
        performer: { slug: { in: performerSlugs } },
      },
    }
  }

  if (tagSlugs.length > 0) {
    whereClause.tags = {
      some: {
        tag: { slug: { in: tagSlugs } },
      },
    }
  }

  const [locale, videos, totalCount, categories, performers, tags, ctaSection, cachedCategory] = await Promise.all([
    getRequestLocale(),
    prisma.video.findMany({
      where: whereClause,
      skip,
      take: pageSize,
      orderBy,
      select: {
        id: true,
        slug: true,
        title: true,
        thumbnailUrl: true,
        previewUrl: true,
        previewStartTime: true,
        previewEndTime: true,
        muxPlaybackId: true,
        viewCount: true,
        likeCount: true,
        status: true,
        publishedAt: true,
        releaseDate: true,
        minTierPlan: { select: { level: true } },
        isDiamondExclusive: true,
        isLimitedEdition: true,
        limitedAccessUntil: true,
        performers: {
          include: {
            performer: {
              select: { name: true, slug: true },
            },
          },
        },
        categories: {
          include: {
            category: {
              select: { id: true, name: true },
            },
          },
          take: 1,
        },
      },
    }),
    prisma.video.count({ where: whereClause }),
    prisma.videoCategory.findMany({
      where: { parentId: null },
      orderBy: { order: "asc" },
      select: { id: true, slug: true, name: true },
    }),
    prisma.performer.findMany({
      orderBy: { name: "asc" },
      select: { id: true, slug: true, name: true },
    }),
    prisma.tag.findMany({
      orderBy: { name: "asc" },
      select: { id: true, slug: true, name: true },
    }),
    prisma.homeSection.findFirst({
      where: { type: "CTA_BANNER", enabled: true },
      select: { id: true, type: true, title: true, enabled: true, order: true, config: true },
    }),
    getRequestLocale().then((loc) =>
      getCachedTranslations("VIDEO_CATEGORY", category.id, loc, {
        name: category.name,
        description: category.description,
      })
    ),
  ])

  const catIdsForCache = Array.from(
    new Set([
      ...categories.map((c) => c.id),
      ...videos.flatMap((v) => v.categories.map((c) => c.category.id)),
    ])
  )

  const [videoTitleCache, categoryNameCache] = await Promise.all([
    getCachedTranslationsBatch("VIDEO", videos.map((v) => v.id), locale, ["title"]),
    getCachedTranslationsBatch("VIDEO_CATEGORY", catIdsForCache, locale, ["name"]),
  ])

  const localizedCategoryName = cachedCategory.fields.name || category.name
  const localizedCategoryDescription = cachedCategory.fields.description || category.description
  const localizedCategories = categories.map((c) => ({
    ...c,
    name: pickBatchTranslation(categoryNameCache, c.id, "name", c.name),
  }))

  const totalPages = Math.ceil(totalCount / pageSize)

  const transformedVideos = await Promise.all(
    videos.map(async (video) => {
      const scheduled = isVideoScheduled(video, nowMs)
      let videoPreviewUrl: string | undefined = undefined

      if (!scheduled) {
        videoPreviewUrl = video.previewUrl || undefined

        if (!videoPreviewUrl && video.muxPlaybackId && isMuxSigningConfigured()) {
          try {
            const token = await getVideoToken(video.muxPlaybackId)
            videoPreviewUrl = getVideoPreviewUrl(video.muxPlaybackId, token, "capped-1080p")
          } catch (error) {
            console.warn(`Failed to generate preview token for video ${video.id}:`, error)
          }
        }
      }

      const firstCat = video.categories[0]?.category
      return {
        id: video.id,
        slug: video.slug,
        title: pickBatchTranslation(videoTitleCache, video.id, "title", video.title),
        views: formatViews(video.viewCount),
        imageUrl: video.thumbnailUrl || "/fashion-model-portrait.png",
        previewUrl: videoPreviewUrl,
        previewStartTime: video.previewStartTime,
        previewEndTime: video.previewEndTime,
        isVerified: true,
        category: firstCat
          ? pickBatchTranslation(categoryNameCache, firstCat.id, "name", firstCat.name)
          : undefined,
        performers: video.performers.map((p) => ({ name: p.performer.name, slug: p.performer.slug })),
        publishedAt: video.releaseDate,
        comingSoon: scheduled,
        releaseDate: video.releaseDate?.toISOString() ?? null,
        isNew: isVideoNew(video, nowMs),
        minTierLevel: video.minTierPlan?.level ?? 0,
        isDiamondExclusive: video.isDiamondExclusive,
        isLimitedEdition: video.isLimitedEdition,
        limitedAccessUntil: video.limitedAccessUntil?.toISOString() ?? null,
      }
    })
  )

  const activeFilters = {
    category: localizedCategoryName,
    performers: performerSlugs.length > 0 ? performerSlugs.length : undefined,
    tags: tagSlugs.length > 0 ? tagSlugs.length : undefined,
  }

  return (
    <main className="min-h-screen flex flex-col font-sans">
      <VideosPageClient
        videos={transformedVideos}
        categories={localizedCategories}
        performers={performers}
        tags={tags}
        totalCount={totalCount}
        currentPage={page}
        totalPages={totalPages}
        sortOption={sortOption}
        selectedCategory={category.slug}
        selectedPerformers={performerSlugs}
        selectedTags={tagSlugs}
        activeFilters={activeFilters}
        categoryTitle={localizedCategoryName}
        categoryDescription={localizedCategoryDescription}
        basePath={`/videos/${category.slug}`}
      />

      {ctaSection && (
        <HomeSectionRenderer
          section={{
            ...ctaSection,
            config: ctaSection.config as Record<string, unknown> | null,
          }}
        />
      )}
    </main>
  )
}

// System Collection Page Component
async function SystemCollectionPage({
  collection,
  searchParams,
}: {
  collection: {
    id: string
    type: string
    slug: string
    name: string
    description: string | null
  }
  searchParams: Promise<{
    page?: string
  }>
}) {
  await releaseDueVideos()
  const nowMs = Date.now()
  const search = await searchParams
  const page = Number(search.page) || 1
  const pageSize = 12
  const skip = (page - 1) * pageSize

  // Get videos for this system collection
  const [locale, videos, totalCount, categories, performers, tags, ctaSection] = await Promise.all([
    getRequestLocale(),
    getVideosForSystemCollection(collection.type as import("@prisma/client").SystemCollectionType, {
      skip,
      take: pageSize,
    }),
    getVideoCountForSystemCollection(collection.type as import("@prisma/client").SystemCollectionType),
    prisma.videoCategory.findMany({
      where: { parentId: null },
      orderBy: { order: "asc" },
      select: { id: true, slug: true, name: true },
    }),
    prisma.performer.findMany({
      orderBy: { name: "asc" },
      select: { id: true, slug: true, name: true },
    }),
    prisma.tag.findMany({
      orderBy: { name: "asc" },
      select: { id: true, slug: true, name: true },
    }),
    prisma.homeSection.findFirst({
      where: { type: "CTA_BANNER", enabled: true },
      select: { id: true, type: true, title: true, enabled: true, order: true, config: true },
    }),
  ])

  const [videoTitleCache, categoryNameCache] = await Promise.all([
    getCachedTranslationsBatch("VIDEO", videos.map((v) => v.id), locale, ["title"]),
    getCachedTranslationsBatch("VIDEO_CATEGORY", categories.map((c) => c.id), locale, ["name"]),
  ])

  const localizedCategories = categories.map((c) => ({
    ...c,
    name: pickBatchTranslation(categoryNameCache, c.id, "name", c.name),
  }))

  const totalPages = Math.ceil(totalCount / pageSize)

  // Transform videos
  const transformedVideos = await Promise.all(
    videos.map(async (video) => {
      const scheduled = isVideoScheduled(video, nowMs)
      let videoPreviewUrl: string | undefined = undefined

      if (!scheduled) {
        videoPreviewUrl = video.previewUrl || undefined

        if (!videoPreviewUrl && video.muxPlaybackId && isMuxSigningConfigured()) {
          try {
            const token = await getVideoToken(video.muxPlaybackId)
            videoPreviewUrl = getVideoPreviewUrl(video.muxPlaybackId, token, "capped-1080p")
          } catch (error) {
            console.warn(`Failed to generate preview token for video ${video.id}:`, error)
          }
        }
      }

      return {
        id: video.id,
        slug: video.slug,
        title: pickBatchTranslation(videoTitleCache, video.id, "title", video.title),
        views: formatViews(video.viewCount),
        imageUrl: video.thumbnailUrl || "/fashion-model-portrait.png",
        previewUrl: videoPreviewUrl,
        previewStartTime: video.previewStartTime,
        previewEndTime: video.previewEndTime,
        isVerified: true,
        category: video.categories[0]?.category.name,
        performers: video.performers.map((p) => ({ name: p.performer.name, slug: p.performer.slug })),
        publishedAt: video.releaseDate,
        comingSoon: scheduled,
        releaseDate: video.releaseDate?.toISOString() ?? null,
        isNew: isVideoNew(video, nowMs),
        minTierLevel: video.minTierPlan?.level ?? 0,
        isDiamondExclusive: video.isDiamondExclusive,
        isLimitedEdition: video.isLimitedEdition,
        limitedAccessUntil: video.limitedAccessUntil?.toISOString() ?? null,
      }
    })
  )

  return (
    <main className="min-h-screen flex flex-col font-sans">
      <VideosPageClient
        videos={transformedVideos}
        categories={localizedCategories}
        performers={performers}
        tags={tags}
        totalCount={totalCount}
        currentPage={page}
        totalPages={totalPages}
        sortOption="newest"
        selectedPerformers={[]}
        selectedTags={[]}
        activeFilters={{}}
        categoryTitle={collection.name}
        categoryDescription={collection.description}
        basePath={`/videos/${collection.slug}`}
      />

      {ctaSection && (
        <HomeSectionRenderer
          section={{
            ...ctaSection,
            config: ctaSection.config as Record<string, unknown> | null,
          }}
        />
      )}
    </main>
  )
}

// Video Detail Page Component
async function VideoDetailPage({ slug }: { slug: string }) {
  await ensureDbSchemaSynced()
  await releaseDueVideos()
  const locale = await getRequestLocale()

  const video = await prisma.video.findUnique({
    where: { slug },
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
              verified: true,
              galleryImages: true,
              PerformerPhoto: {
                orderBy: { order: "asc" },
                select: {
                  id: true,
                  imageUrl: true,
                  caption: true,
                  _count: { select: { comments: true } },
                },
              },
              VideoPerformer: {
                where: { video: getPublicVideoPoolWhere(new Date()) },
                orderBy: { video: { releaseDate: "desc" } },
                take: 12,
                include: {
                  video: {
                    select: {
                      id: true,
                      slug: true,
                      title: true,
                      status: true,
                      releaseDate: true,
                      viewCount: true,
                      gallery: {
                        orderBy: { order: "asc" },
                        select: {
                          id: true,
                          url: true,
                          order: true,
                        },
                      },
                      performers: {
                        include: {
                          performer: {
                            select: {
                              id: true,
                              slug: true,
                              name: true,
                              verified: true,
                            },
                          },
                        },
                      },
                      _count: {
                        select: { comments: true, favorites: true },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      gallery: {
        orderBy: { order: "asc" },
        select: {
          id: true,
          url: true,
          order: true,
        },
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
              status: true,
            },
          },
        },
      },
      tags: {
        include: {
          tag: {
            select: {
              id: true,
              name: true,
              slug: true,
            },
          },
        },
      },
      categories: {
        include: {
          category: {
            select: {
              id: true,
              name: true,
              slug: true,
            },
          },
        },
      },
      comments: {
        where: { parentId: null },
        include: {
          user: {
            select: COMMUNITY_AUTHOR_SELECT,
          },
          other_Comment: {
            include: {
              user: {
                select: COMMUNITY_AUTHOR_SELECT,
              },
            },
            orderBy: { createdAt: "asc" },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 20,
      },
      _count: {
        select: { comments: true, favorites: true },
      },
    },
  })

  if (!video) {
    notFound()
  }

  // If this video is SCHEDULED and its releaseDate already passed inside the throttle window, force immediate release
  let effectiveStatus = video.status
  let effectivePublishedAt = video.publishedAt
  const nowMs = Date.now()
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

  // Never expose DRAFT or ARCHIVED videos publicly
  if (effectiveStatus === "DRAFT" || effectiveStatus === "ARCHIVED") {
    notFound()
  }

  // Gate SCHEDULED videos behind the FOMO Coming Soon view without leaking Mux playback or counting views
  if (isVideoScheduled({ status: effectiveStatus, releaseDate: video.releaseDate }, nowMs)) {
    return (
      <VideoComingSoonView
        video={{
          id: video.id,
          slug: video.slug,
          title: video.title,
          description: video.description,
          thumbnailUrl: video.thumbnailUrl,
          releaseDate: video.releaseDate?.toISOString() ?? null,
          categoryName: video.categories[0]?.category.name ?? null,
          performers: video.performers.map(({ performer }) => ({
            id: performer.id,
            slug: performer.slug,
            name: performer.name,
          })),
        }}
      />
    )
  }

  const activeRelatedProducts = video.relatedProducts.filter((vp) => vp.product.status === "ACTIVE")

  // Incrementar contador de vistas y leer traducciones cacheadas en paralelo
  const [, cachedVideo, relatedProductNameCache, videoCategoryNameCache] = await Promise.all([
    prisma.video.update({
      where: { id: video.id },
      data: { viewCount: { increment: 1 } },
    }),
    getCachedTranslations("VIDEO", video.id, locale, {
      title: video.title,
      description: video.description,
    }),
    getCachedTranslationsBatch(
      "PRODUCT",
      activeRelatedProducts.map((vp) => vp.product.id),
      locale,
      ["name"]
    ),
    getCachedTranslationsBatch(
      "VIDEO_CATEGORY",
      video.categories.map((c) => c.category.id),
      locale,
      ["name"]
    ),
  ])

  // Get previous and next videos (by publishedAt order)
  const [prevVideo, nextVideo] = await Promise.all([
    prisma.video.findFirst({
      where: {
        status: "PUBLISHED",
        publishedAt: effectivePublishedAt ? { gt: effectivePublishedAt } : undefined,
        id: { not: video.id },
      },
      orderBy: { publishedAt: "asc" },
      select: { slug: true, title: true },
    }),
    prisma.video.findFirst({
      where: {
        status: "PUBLISHED",
        publishedAt: effectivePublishedAt ? { lt: effectivePublishedAt } : undefined,
        id: { not: video.id },
      },
      orderBy: { publishedAt: "desc" },
      select: { slug: true, title: true },
    }),
  ])

  // Obtener información del usuario y su plan de suscripción
  const session = await auth()
  let userPlan: {
    id: string
    slug: string
    level: number
    isFree: boolean
    canDownload: boolean
    canAccessExclusive: boolean
    canAccessLimitedEdition: boolean
    maxVideoQuality: string
  } | null = null
  let userId: string | null = null
  let userIsAdmin = false
  let userSubscriptionEnd: Date | null = null

  if (session?.user?.id) {
    userId = session.user.id
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      include: {
        SubscriptionPlan: {
          select: {
            id: true,
            slug: true,
            level: true,
            isFree: true,
            canDownload: true,
            canAccessExclusive: true,
            canAccessLimitedEdition: true,
            maxVideoQuality: true,
          },
        },
      },
    })
    userPlan = user?.SubscriptionPlan || null
    userIsAdmin = Boolean(user?.isAdmin)
    userSubscriptionEnd = user?.subscriptionEnd ?? null
  }

  const showEndScreenCta = !hasActivePaidSubscription(
    userPlan,
    userIsAdmin,
    userSubscriptionEnd
  )

  // Cargar settings del overlay de bloqueo (textos y estilo configurables desde admin)
  const videoAccessSettings = await getVideoAccessSettings()
  const lockConfig = videoAccessSettings.lockScreen

  // Determinar si el video está bloqueado para este usuario
  let isLocked = false
  let lockReason = ""
  let requiredTier = ""

  if (video.minTierPlan) {
    const userLevel = userPlan?.level ?? 0
    if (userLevel < video.minTierPlan.level) {
      isLocked = true
      lockReason = lockConfig.messageLockedByTier
      requiredTier = video.minTierPlan.name
    }
  }

  if (video.isDiamondExclusive && !userPlan?.canAccessExclusive) {
    isLocked = true
    lockReason = lockConfig.messageLockedByExclusive
    requiredTier = "Diamond"
  }

  if (video.isLimitedEdition && video.limitedAccessUntil) {
    const now = new Date()
    if (now < video.limitedAccessUntil && !userPlan?.canAccessLimitedEdition) {
      isLocked = true
      lockReason = lockConfig.messageLockedByEarlyAccess
      requiredTier = "Platinum"
    }
  }

  // Solo exigir sesión si el plan mínimo es Free (level >= 1) o superior; los videos de nivel Visitante (0) son públicos
  if (!session && video.minTierPlan && video.minTierPlan.level > 0) {
    isLocked = true
    lockReason = lockConfig.messageLockedByNoSession
    requiredTier = video.minTierPlan.name
  }

  const canDownload = userPlan?.canDownload ?? false
  const downloadOverride = await getVideoDownloadOverride(video.id)
  const downloadAvailability = evaluateVideoDownloadAvailability({
    releaseDate: video.releaseDate,
    publishedAt: video.publishedAt,
    createdAt: video.createdAt,
    policy: videoAccessSettings.downloadPolicy,
    override: downloadOverride,
  })

  const actresses = video.performers.map(({ performer }) => ({
    id: performer.id,
    slug: performer.slug,
    name: performer.name,
    imageUrl: performer.profileImage || "/woman-in-black-bikini-on-beach.jpg",
    verified: performer.verified || false,
  }))

  const sidebarProducts = activeRelatedProducts.map((vp) => ({
    id: vp.product.id,
    slug: vp.product.slug,
    imageUrl: vp.product.images[0] || "/placeholder-product.jpg",
    title: pickBatchTranslation(relatedProductNameCache, vp.product.id, "name", vp.product.name),
    price: Number(vp.product.price),
  }))

  const performersList = video.performers.map(({ performer }) => ({
    id: performer.id,
    slug: performer.slug,
    name: performer.name,
    verified: performer.verified || false,
  }))

  const videoGalleryContext = {
    id: video.id,
    slug: video.slug,
    title: video.title,
    viewCount: video.viewCount + 1,
    favoriteCount: video._count.favorites,
    commentCount: video._count.comments,
  }

  const seenGalleryUrls = new Set<string>()
  const galleryItems: GalleryLightboxItem[] = []

  // 1. Video's own scene gallery photos
  for (let i = 0; i < video.gallery.length; i++) {
    const g = video.gallery[i]
    if (!g.url || seenGalleryUrls.has(g.url)) continue
    seenGalleryUrls.add(g.url)
    galleryItems.push({
      id: g.id,
      imageUrl: g.url,
      alt: `${video.title} — photo ${i + 1}`,
      source: "video",
      performers: performersList,
      video: videoGalleryContext,
      commentCount: video._count.comments,
    })
  }

  // 2. Starring performer(s)' OTHER published videos' galleries (each linked directly to its own video!)
  for (const { performer } of video.performers) {
    const fallbackPerformerRef = {
      id: performer.id,
      slug: performer.slug,
      name: performer.name,
      verified: performer.verified || false,
    }

    for (const vp of performer.VideoPerformer) {
      const otherVideo = vp.video
      if (!otherVideo || otherVideo.id === video.id) continue
      if (isVideoScheduled(otherVideo, nowMs)) continue
      if (!otherVideo.gallery || otherVideo.gallery.length === 0) continue

      const otherPerformers =
        otherVideo.performers.length > 0
          ? otherVideo.performers.map((p) => ({
              id: p.performer.id,
              slug: p.performer.slug,
              name: p.performer.name,
              verified: p.performer.verified || false,
            }))
          : [fallbackPerformerRef]

      const otherVideoContext = {
        id: otherVideo.id,
        slug: otherVideo.slug,
        title: otherVideo.title,
        viewCount: otherVideo.viewCount,
        favoriteCount: otherVideo._count.favorites,
        commentCount: otherVideo._count.comments,
      }

      for (let i = 0; i < otherVideo.gallery.length; i++) {
        const g = otherVideo.gallery[i]
        if (!g.url || seenGalleryUrls.has(g.url)) continue
        seenGalleryUrls.add(g.url)
        galleryItems.push({
          id: `ov-${g.id}`,
          imageUrl: g.url,
          alt: `${otherVideo.title} — ${performer.name} (${i + 1})`,
          source: "video",
          performerPhotoId: null,
          performers: otherPerformers,
          video: otherVideoContext,
          commentCount: otherVideo._count.comments,
        })
      }
    }
  }

  // 3. Starring performer(s)' standalone portfolio photos (deduplicated)
  for (const { performer } of video.performers) {
    const performerRef = {
      id: performer.id,
      slug: performer.slug,
      name: performer.name,
      verified: performer.verified || false,
    }
    if (performer.PerformerPhoto.length > 0) {
      for (let i = 0; i < performer.PerformerPhoto.length; i++) {
        const p = performer.PerformerPhoto[i]
        if (!p.imageUrl || seenGalleryUrls.has(p.imageUrl)) continue
        seenGalleryUrls.add(p.imageUrl)
        galleryItems.push({
          id: `perf-${p.id}`,
          imageUrl: p.imageUrl,
          alt: p.caption || `${performer.name} — photo ${i + 1}`,
          caption: p.caption,
          source: "performer",
          performerPhotoId: p.id,
          performers: [performerRef],
          video: null,
          commentCount: p._count.comments,
        })
      }
    } else if (performer.galleryImages && performer.galleryImages.length > 0) {
      for (let i = 0; i < performer.galleryImages.length; i++) {
        const url = performer.galleryImages[i]
        if (!url || seenGalleryUrls.has(url)) continue
        seenGalleryUrls.add(url)
        galleryItems.push({
          id: `perf-${performer.id}-${i}`,
          imageUrl: url,
          alt: `${performer.name} — photo ${i + 1}`,
          source: "performer",
          performerPhotoId: null,
          performers: [performerRef],
          video: null,
          commentCount: 0,
        })
      }
    }
  }

  const tagsList = video.tags.map((t) => t.tag.name)
  const categoryIds = video.categories.map((c) => c.category.id)

  const commentsNow = new Date()
  const commentsList = video.comments.map((comment) => ({
    id: comment.id,
    content: comment.content,
    likeCount: comment.likeCount,
    createdAt: comment.createdAt.toISOString(),
    author: serializeCommunityAuthor(comment.user, commentsNow),
    replies: comment.other_Comment.map((reply) => ({
      id: reply.id,
      content: reply.content,
      likeCount: reply.likeCount,
      createdAt: reply.createdAt.toISOString(),
      author: serializeCommunityAuthor(reply.user, commentsNow),
    })),
  }))

  const hasMuxVideo = !!video.muxPlaybackId

  // Determine dynamic grid spans based on performer count (matches dev_test2 exactly)
  const performerCount = actresses.length
  const detailsSpan = performerCount === 0
    ? "lg:col-span-10"
    : performerCount === 1
      ? "lg:col-span-8"
      : performerCount === 2
        ? "lg:col-span-6"
        : "lg:col-span-5"
  const starringSpan = performerCount === 1
    ? "lg:col-span-2"
    : performerCount === 2
      ? "lg:col-span-4"
      : "lg:col-span-5"

  return (
    <main className="flex-1 flex flex-col">
      <div className="pt-16">
        {/* Section 1: Player + Products Sidebar */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-x-1">
          <div className="lg:col-span-3">
            {hasMuxVideo ? (
              <MuxVideoPlayer
                videoId={video.id}
                videoSlug={video.slug}
                playbackId={video.muxPlaybackId!}
                title={video.title}
                thumbnailUrl={video.thumbnailUrl}
                viewerId={userId || undefined}
                locked={isLocked}
                lockedMessage={lockReason}
                requiredTier={requiredTier}
                lockConfig={lockConfig}
                showEndScreenCta={showEndScreenCta}
              />
            ) : (
              <VideoPlayer
                thumbnailUrl={video.thumbnailUrl}
                title={video.title}
                isLocked={isLocked}
                lockMessage={lockReason}
                requiredTier={requiredTier}
                lockConfig={lockConfig}
              />
            )}

            {/* Prev / Next video navigation */}
            {(prevVideo || nextVideo) && (
              <div
                className="flex items-center justify-between py-2 px-1"
                style={{ borderBottom: "1px solid var(--border-color)" }}
              >
                {prevVideo ? (
                  <Link
                    href={`/videos/${prevVideo.slug}`}
                    className="flex items-center gap-2 text-sm hover:opacity-80 transition-opacity"
                    style={{ color: "var(--text-muted)" }}
                    title={prevVideo.title}
                  >
                    <svg className="w-4 h-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                    </svg>
                    <span className="line-clamp-1 max-w-[200px]">Previous</span>
                  </Link>
                ) : <span />}
                {nextVideo ? (
                  <Link
                    href={`/videos/${nextVideo.slug}`}
                    className="flex items-center gap-2 text-sm hover:opacity-80 transition-opacity"
                    style={{ color: "var(--text-muted)" }}
                    title={nextVideo.title}
                  >
                    <span className="line-clamp-1 max-w-[200px]">Next</span>
                    <svg className="w-4 h-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </Link>
                ) : <span />}
              </div>
            )}
          </div>

          {/* Products Sidebar - Card wrapper like dev_test2 */}
          <div className="lg:col-span-1 flex flex-col h-full hidden lg:flex">
            <div
              className="flex-1 rounded-none flex flex-col"
              style={{ backgroundColor: "color-mix(in srgb, var(--surface-bg, #1a1a1a) 50%, transparent)" }}
            >
              <div className="p-4">
                <h3 className="text-sm font-semibold tracking-wide" style={{ color: "var(--text-primary)" }}>
                  Related Products
                </h3>
              </div>
              <div className="flex-1 overflow-hidden p-2">
                <div className="h-full max-h-[calc(100vh-10rem)] lg:max-h-full overflow-y-auto">
                  <div className="space-y-2 pr-2">
                    <ProductSidebar products={sidebarProducts} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Section 2: Video Details + Starring */}
        <div className="px-4 md:px-6 py-8">
          <div className="grid lg:grid-cols-10 gap-8 items-start">
            {/* Video Details */}
            <div className={`transition-all duration-300 ${detailsSpan}`}>
              <EntityTranslationProvider
                entityType="VIDEO"
                entityId={video.id}
                originalFields={{
                  title: video.title,
                  description: video.description || "",
                }}
                cachedFields={cachedVideo.fields}
                missingFields={cachedVideo.missingFields}
              >
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <h1
                      className="font-black uppercase tracking-[-0.02em] leading-[1.04] [text-wrap:balance] mt-2"
                      style={{
                        color: "var(--text-primary)",
                        fontSize: "clamp(1.625rem, 2.8vw, 2.5rem)",
                        fontFamily: "var(--global-font, var(--font-montserrat, Montserrat, sans-serif))",
                      }}
                    >
                      <TranslatedText field="title" fallback={video.title} />
                    </h1>
                    <TranslationStatusToggle className="mt-2" />
                    {/* Performer links */}
                    {performersList.length > 0 && (
                      <div className="flex items-center gap-2 mt-2">
                        {performersList.map((p, i) => (
                          <span key={p.id}>
                            <Link
                              href={`/performers/${p.slug}`}
                              className="hover:underline"
                              style={{ color: "var(--link-color)" }}
                            >
                              {p.name}
                            </Link>
                            {i < performersList.length - 1 && ", "}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  {/* Stats to the right of title on desktop, below on mobile */}
                  <div className="sm:mt-2 sm:ml-4 flex-shrink-0">
                    <VideoActionButtons
                      videoId={video.id}
                      videoSlug={video.slug}
                      userId={userId}
                      canDownload={canDownload && !isLocked}
                      downloadAvailable={downloadAvailability.isAvailable}
                      downloadAvailableAt={downloadAvailability.availableAt?.toISOString() ?? null}
                      downloadBlockReason={downloadAvailability.reason}
                      favoriteCount={video._count.favorites}
                      viewCount={formatLocaleNumber(video.viewCount + 1, locale)}
                    />
                  </div>
                </div>

                {/* Description */}
                {video.description && (
                  <TranslatedText
                    field="description"
                    fallback={video.description}
                    as="p"
                    className="mt-6"
                    style={{ color: "var(--text-muted)" }}
                  />
                )}
              </EntityTranslationProvider>

              {/* Tags */}
              {tagsList.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-4">
                  {tagsList.map((tag) => (
                    <span
                      key={tag}
                      className="text-xs px-3 py-1"
                      style={{
                        backgroundColor: "color-mix(in srgb, var(--text-primary) 10%, transparent)",
                        color: "var(--text-muted)",
                      }}
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}

              {/* Extra info: date, duration, categories */}
              <div className="mt-6 space-y-2 text-sm" style={{ color: "var(--text-muted)" }}>
                {video.releaseDate && (
                  <div className="flex items-center gap-2">
                    <span className="font-medium" style={{ color: "var(--text-primary)" }}>Release Date:</span>
                    <span>
                      {formatLocaleDate(
                        video.releaseDate,
                        locale,
                        {
                          day: "2-digit",
                          month: "long",
                          year: "numeric",
                          timeZone: "UTC",
                        },
                        true
                      )}
                    </span>
                  </div>
                )}
                {video.duration != null && video.duration > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="font-medium" style={{ color: "var(--text-primary)" }}>Duration:</span>
                    <span>{Math.floor(video.duration / 60)}:{String(video.duration % 60).padStart(2, "0")} min</span>
                  </div>
                )}
                {video.categories.length > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="font-medium" style={{ color: "var(--text-primary)" }}>Categories:</span>
                    <span>
                      {video.categories
                        .map((c) =>
                          pickBatchTranslation(
                            videoCategoryNameCache,
                            c.category.id,
                            "name",
                            c.category.name
                          )
                        )
                        .join(", ")}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Starring - matches dev_test2 exactly */}
            {performerCount > 0 && (
              <div className={`space-y-4 transition-all duration-300 ${starringSpan}`}>
                <h3 className="text-lg font-semibold" style={{ color: "var(--text-primary)" }}>
                  Starring
                </h3>
                <div className="flex space-x-4">
                  {actresses.map((actress) => (
                    <div key={actress.id} className="w-full">
                      <Link
                        href={`/performers/${actress.slug}`}
                        className="group block text-left"
                      >
                        <div className="overflow-hidden">
                          <Image
                            src={actress.imageUrl}
                            alt={actress.name}
                            width={400}
                            height={600}
                            referrerPolicy="no-referrer"
                            className="w-full aspect-[2/3] object-cover transition-transform duration-300 group-hover:scale-105"
                            sizes="(max-width: 768px) 50vw, 20vw"
                          />
                        </div>
                        <div className="pt-2">
                          <h4
                            className="font-medium uppercase tracking-wide text-sm relative h-5"
                            style={{ color: "var(--text-primary)" }}
                          >
                            <span className="absolute left-0 transition-opacity duration-300 group-hover:opacity-0">
                              {actress.name}
                            </span>
                            <span className="absolute left-0 font-bold transition-opacity duration-300 opacity-0 group-hover:opacity-100">
                              VIEW
                            </span>
                          </h4>
                        </div>
                      </Link>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Gallery/Comments Tabs + Related Videos - inside same px section like dev_test2 */}
          <section className="mt-8">
            <VideoDetailLayout
              galleryItems={galleryItems}
              videoId={video.id}
              videoSlug={video.slug}
              comments={commentsList}
              commentCount={video._count.comments}
              categoryIds={categoryIds}
            />
          </section>
        </div>

        {/* Mobile: Products (shown below on small screens) */}
        <div className="lg:hidden px-4 md:px-6 pb-4">
          <h3 className="text-sm font-semibold tracking-wide mb-3" style={{ color: "var(--text-primary)" }}>
            Related Products
          </h3>
          <ProductSidebar products={sidebarProducts} />
        </div>
      </div>
    </main>
  )
}

function formatViews(views: number): string {
  if (views >= 1000000) {
    return `${(views / 1000000).toFixed(1)}M`
  }
  if (views >= 1000) {
    return `${(views / 1000).toFixed(0)}K`
  }
  return views.toString()
}
