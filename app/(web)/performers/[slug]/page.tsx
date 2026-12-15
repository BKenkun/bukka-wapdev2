import { notFound } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { SectionHeader } from "@/components/section-header"
import { PhotoGalleryCarousel } from "@/components/photo-gallery-carousel"
import type { GalleryLightboxItem } from "@/components/interactive-gallery-lightbox"
import { VideoCard } from "@/components/video-card"
import { FollowButton } from "@/components/follow-button"
import { PerformerComingSoonView } from "@/components/performer-coming-soon-view"
import { releaseDuePerformers } from "@/lib/performer-release"
import { isPerformerNew, isPerformerScheduled } from "@/lib/performer-status"
import { releaseDueVideos } from "@/lib/video-release"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import { getPublicVideoPoolWhere, isVideoNew, isVideoScheduled } from "@/lib/video-status"
import { getVideoToken, getVideoPreviewUrl, isMuxSigningConfigured } from "@/lib/mux/client"
import {
  PERFORMER_PAGE_VIDEO_SELECT,
  getDynamicRelatedVideosForPerformer,
  type PerformerPageVideoRecord,
} from "@/lib/performer-related-videos"
import Image from "next/image"
import Link from "next/link"
import { ArrowRight } from "lucide-react"
import type { Metadata } from "next"
import { getRequestLocale, getTranslations } from "@/lib/i18n/server"
import { formatLocaleNumber } from "@/lib/i18n/format"
import {
  getCachedTranslations,
  getCachedTranslationsBatch,
  pickBatchTranslation,
} from "@/lib/i18n/content-translation"
import { translateBuiltinContent } from "@/lib/i18n/builtin-content-translations"
import {
  EntityTranslationProvider,
  TranslatedText,
  TranslationStatusToggle,
} from "@/components/i18n/entity-translation-provider"

export const dynamic = "force-dynamic"

interface ModelDetailPageProps {
  params: Promise<{
    slug: string
  }>
}

export async function generateMetadata({ params }: ModelDetailPageProps): Promise<Metadata> {
  const [{ slug }, locale] = await Promise.all([params, getRequestLocale()])
  const performer = await prisma.performer.findUnique({
    where: { slug },
    select: { id: true, name: true, bio: true, profileImage: true },
  })

  if (!performer) {
    const tPerformers = await getTranslations("performers", locale)
    return { title: tPerformers("performerNotFound") }
  }

  const cached = performer.bio
    ? await getCachedTranslations("PERFORMER", performer.id, locale, { bio: performer.bio })
    : { fields: {} as Record<string, string> }
  const description = (cached.fields.bio || performer.bio || "").slice(0, 160) || undefined

  return {
    title: performer.name,
    description,
    openGraph: {
      title: performer.name,
      description,
      images: performer.profileImage ? [performer.profileImage] : undefined,
    },
  }
}

export default async function ModelDetailPage({ params }: ModelDetailPageProps) {
  await ensureDbSchemaSynced()
  await Promise.all([releaseDuePerformers(), releaseDueVideos()])
  const locale = await getRequestLocale()
  const [tPerformers, tCommon, tShop] = await Promise.all([
    getTranslations("performers", locale),
    getTranslations("common", locale),
    getTranslations("shop", locale),
  ])
  const now = new Date()
  const nowMs = now.getTime()
  const { slug } = await params

  const performer = await prisma.performer.findUnique({
    where: { slug },
    select: {
      id: true,
      slug: true,
      name: true,
      bio: true,
      profileImage: true,
      coverImage: true,
      galleryImages: true,
      location: true,
      verified: true,
      comingSoon: true,
      comingSoonDate: true,
      releasedAt: true,
      User: { select: { isVerified: true } },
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
        where: { video: getPublicVideoPoolWhere(now) },
        orderBy: { video: { releaseDate: "desc" } },
        take: 20,
        include: {
          video: {
            select: {
              ...PERFORMER_PAGE_VIDEO_SELECT,
              gallery: {
                orderBy: { order: "asc" },
                select: {
                  id: true,
                  url: true,
                  order: true,
                },
              },
              _count: {
                select: {
                  comments: true,
                  favorites: true,
                },
              },
            },
          },
        },
      },
      products: {
        where: {
          product: { status: "ACTIVE" },
        },
        take: 5,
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
      _count: {
        select: {
          VideoPerformer: true,
          favorites: true,
          PerformerPhoto: true,
        },
      },
    },
  })

  if (!performer) {
    notFound()
  }

  // If this performer is scheduled and her comingSoonDate already passed inside the throttle window, force immediate unlock
  let effectiveComingSoon = performer.comingSoon
  if (
    effectiveComingSoon &&
    performer.comingSoonDate &&
    performer.comingSoonDate.getTime() <= nowMs
  ) {
    await releaseDuePerformers({ force: true })
    const refreshed = await prisma.performer.findUnique({
      where: { id: performer.id },
      select: { comingSoon: true },
    })
    if (refreshed) {
      effectiveComingSoon = refreshed.comingSoon
    }
  }

  if (
    isPerformerScheduled(
      { comingSoon: effectiveComingSoon, comingSoonDate: performer.comingSoonDate },
      nowMs
    )
  ) {
    const upcomingDebutVideos = performer.VideoPerformer
      .map((vp) => vp.video)
      .filter((v) => isVideoScheduled(v, nowMs))
      .sort((a, b) => a.releaseDate.getTime() - b.releaseDate.getTime())
      .slice(0, 3)
      .map((v) => ({
        id: v.id,
        slug: v.slug,
        title: v.title,
      }))

    return (
      <PerformerComingSoonView
        performer={{
          id: performer.id,
          slug: performer.slug,
          name: performer.name,
          bio: performer.bio,
          location: performer.location,
          verified: performer.verified,
          profileImage: performer.profileImage,
          coverImage: performer.coverImage,
          comingSoonDate: performer.comingSoonDate?.toISOString() ?? null,
          upcomingVideos: upcomingDebutVideos,
        }}
      />
    )
  }

  const isNewPerformer = isPerformerNew(performer, nowMs)

  // Separate upcoming (10-day window) and published videos; keep latestRelease strictly PUBLISHED
  const allPerformerVideos = performer.VideoPerformer.map((vp) => vp.video)
  const upcomingVideos = allPerformerVideos
    .filter((v) => isVideoScheduled(v, nowMs))
    .sort((a, b) => a.releaseDate.getTime() - b.releaseDate.getTime())
  const publishedVideos = allPerformerVideos.filter((v) => !isVideoScheduled(v, nowMs))

  const latestRelease = publishedVideos[0] || null
  const TARGET_RELATED_COUNT = 9

  const suggestedPerformerVideo = latestRelease
    ? {
        slug: latestRelease.slug,
        title: latestRelease.title,
        isOnlyVideo: publishedVideos.length === 1,
      }
    : null

  // Build hybrid interactive gallery:
  // 1) Published video scene photos FIRST so deduplicated images keep exact video link & video comments
  // 2) Performer's standalone portfolio photos (with fallback Watch Video CTA if performer has published videos)
  const seenPerformerGalleryUrls = new Set<string>()
  const hybridGalleryItems: GalleryLightboxItem[] = []
  const selfPerformerRef = {
    id: performer.id,
    slug: performer.slug,
    name: performer.name,
    verified: performer.verified,
  }

  for (const video of publishedVideos) {
    if (!video.gallery || video.gallery.length === 0) continue
    const videoPerformers =
      video.performers.length > 0
        ? video.performers.map((vp) => ({
            id: vp.performer.id,
            slug: vp.performer.slug,
            name: vp.performer.name,
            verified: vp.performer.verified,
          }))
        : [selfPerformerRef]

    const videoContext = {
      id: video.id,
      slug: video.slug,
      title: video.title,
      viewCount: video.viewCount,
      favoriteCount: video._count.favorites,
      commentCount: video._count.comments,
    }

    for (let i = 0; i < video.gallery.length; i++) {
      const g = video.gallery[i]
      if (!g.url || seenPerformerGalleryUrls.has(g.url)) continue
      seenPerformerGalleryUrls.add(g.url)
      hybridGalleryItems.push({
        id: g.id,
        imageUrl: g.url,
        alt: `${video.title} — ${performer.name} (${i + 1})`,
        source: "video",
        performerPhotoId: null,
        performers: videoPerformers,
        video: videoContext,
        commentCount: video._count.comments,
      })
    }
  }

  if (performer.PerformerPhoto.length > 0) {
    for (let i = 0; i < performer.PerformerPhoto.length; i++) {
      const p = performer.PerformerPhoto[i]
      if (!p.imageUrl || seenPerformerGalleryUrls.has(p.imageUrl)) continue
      seenPerformerGalleryUrls.add(p.imageUrl)
      hybridGalleryItems.push({
        id: p.id,
        imageUrl: p.imageUrl,
        alt: p.caption || `${performer.name} photo ${i + 1}`,
        caption: p.caption,
        source: "performer",
        performerPhotoId: p.id,
        performers: [selfPerformerRef],
        video: null,
        suggestedVideo: suggestedPerformerVideo,
        commentCount: p._count.comments,
      })
    }
  } else if (performer.galleryImages && performer.galleryImages.length > 0) {
    for (let i = 0; i < performer.galleryImages.length; i++) {
      const url = performer.galleryImages[i]
      if (!url || seenPerformerGalleryUrls.has(url)) continue
      seenPerformerGalleryUrls.add(url)
      hybridGalleryItems.push({
        id: `gallery-${i}`,
        imageUrl: url,
        alt: `${performer.name} photo ${i + 1}`,
        source: "performer",
        performerPhotoId: null,
        performers: [selfPerformerRef],
        video: null,
        suggestedVideo: suggestedPerformerVideo,
        commentCount: 0,
      })
    }
  }

  // Performer's own videos always come first (upcoming first, then newest published excluding latestRelease)
  const ownRelatedVideos = [...upcomingVideos, ...publishedVideos.slice(1)].slice(0, TARGET_RELATED_COUNT)
  const neededRelatedCount = Math.max(0, TARGET_RELATED_COUNT - ownRelatedVideos.length)

  const excludedIds = Array.from(
    new Set([
      ...(latestRelease ? [latestRelease.id] : []),
      ...ownRelatedVideos.map((v) => v.id),
    ])
  )

  // Dynamically fill remaining slots with related videos (co-stars, categories, tags, similar views/likes, freshness + rotation)
  const dynamicRelatedVideos =
    neededRelatedCount > 0
      ? await getDynamicRelatedVideosForPerformer({
          performerId: performer.id,
          ownVideos: allPerformerVideos,
          excludeVideoIds: excludedIds,
          limit: neededRelatedCount,
          now,
        })
      : []

  const combinedRelatedVideos = [...ownRelatedVideos, ...dynamicRelatedVideos]

  // Generate preview URLs and card metadata for Latest Release and Related Videos
  const enrichVideo = async (video: PerformerPageVideoRecord, isOwnVideo: boolean) => {
    const scheduled = isVideoScheduled(video, nowMs)
    let previewUrl: string | undefined = undefined

    if (!scheduled) {
      previewUrl = video.previewUrl || undefined

      if (!previewUrl && video.muxPlaybackId && isMuxSigningConfigured()) {
        try {
          const token = await getVideoToken(video.muxPlaybackId)
          previewUrl = getVideoPreviewUrl(video.muxPlaybackId, token, "capped-1080p")
        } catch (error) {
          console.error(`Error generating preview for video ${video.id}:`, error)
        }
      }
    }

    const performersList =
      video.performers.length > 0
        ? video.performers.map((vp) => ({ name: vp.performer.name, slug: vp.performer.slug }))
        : isOwnVideo
          ? [{ name: performer.name, slug: performer.slug }]
          : []

    const videoIsVerified =
      video.performers.length > 0
        ? video.performers.some((vp) => vp.performer.verified)
        : isOwnVideo
          ? performer.verified
          : false

    return {
      ...video,
      previewUrl,
      comingSoon: scheduled,
      isNew: isVideoNew(video, nowMs),
      category: video.categories[0]?.category.name
        ? translateBuiltinContent(video.categories[0].category.name, locale)
        : undefined,
      primaryCategoryId: video.categories[0]?.category.id ?? null,
      primaryCategoryName: video.categories[0]?.category.name ?? null,
      performersList,
      subtitle: performersList[0]?.name || (isOwnVideo ? performer.name : undefined),
      isVerified: videoIsVerified,
      minTierLevel: video.minTierPlan?.level ?? 0,
      limitedAccessUntilIso: video.limitedAccessUntil?.toISOString() ?? null,
    }
  }

  const ownVideoIdSet = new Set(ownRelatedVideos.map((v) => v.id))
  const videoIdsForCache = Array.from(
    new Set([
      ...(latestRelease ? [latestRelease.id] : []),
      ...combinedRelatedVideos.map((v) => v.id),
    ])
  )

  const videoCategoryIdsForCache = Array.from(
    new Set(
      [
        ...(latestRelease ? [latestRelease] : []),
        ...combinedRelatedVideos,
      ]
        .map((v) => v.categories[0]?.category.id)
        .filter((id): id is string => Boolean(id))
    )
  )

  const [
    latestReleaseWithPreviewRaw,
    videosWithPreviewsRaw,
    cachedPerformer,
    videoTitleCache,
    productNameCache,
    videoCategoryCache,
  ] = await Promise.all([
    latestRelease ? enrichVideo(latestRelease, true) : Promise.resolve(null),
    Promise.all(combinedRelatedVideos.map((v) => enrichVideo(v, ownVideoIdSet.has(v.id)))),
    performer.bio
      ? getCachedTranslations("PERFORMER", performer.id, locale, { bio: performer.bio })
      : Promise.resolve({ fields: {}, cachedFields: [], missingFields: [] }),
    getCachedTranslationsBatch("VIDEO", videoIdsForCache, locale, ["title"]),
    getCachedTranslationsBatch(
      "PRODUCT",
      performer.products.map((p) => p.product.id),
      locale,
      ["name"]
    ),
    getCachedTranslationsBatch("VIDEO_CATEGORY", videoCategoryIdsForCache, locale, ["name"]),
  ])

  const resolveVideoCategoryName = (catId: string | null, rawName: string | null): string | undefined => {
    if (!rawName) return undefined
    const fallback = translateBuiltinContent(rawName, locale)
    return catId ? pickBatchTranslation(videoCategoryCache, catId, "name", fallback) : fallback
  }

  const latestReleaseWithPreview = latestReleaseWithPreviewRaw
    ? {
        ...latestReleaseWithPreviewRaw,
        title: pickBatchTranslation(
          videoTitleCache,
          latestReleaseWithPreviewRaw.id,
          "title",
          latestReleaseWithPreviewRaw.title
        ),
        category: resolveVideoCategoryName(
          latestReleaseWithPreviewRaw.primaryCategoryId,
          latestReleaseWithPreviewRaw.primaryCategoryName
        ),
      }
    : null

  const videosWithPreviews = videosWithPreviewsRaw.map((v) => ({
    ...v,
    title: pickBatchTranslation(videoTitleCache, v.id, "title", v.title),
    category: resolveVideoCategoryName(v.primaryCategoryId, v.primaryCategoryName),
  }))

  // Format follower count
  const formatFollowers = (count: number) => {
    if (count >= 1000000) {
      return `${(count / 1000000).toFixed(1)}M`
    } else if (count >= 1000) {
      return `${(count / 1000).toFixed(1)}K`
    }
    return count.toString()
  }

  return (
    <main className="flex-1 flex flex-col">
      {/* Cover Image */}
      <div className="w-full overflow-hidden">
        <div className="relative w-full h-[448px] flex-shrink-0">
          <Image
            src={performer.coverImage || "/images/img.png"}
            alt={`${performer.name} banner`}
            fill
            className="object-cover"
            priority
          />
        </div>
      </div>

      <div className="px-4 md:px-8 mt-8">
        <div className="w-full">
          <div className="max-w-[1920px] mx-auto">
            <div className="flex flex-col lg:flex-row gap-8">
              {/* Left: Model Image */}
              <div className="flex-shrink-0">
                <div className="relative w-full lg:w-[597px] aspect-[9/16] overflow-hidden">
                  <Image
                    src={performer.profileImage || "/images/e.jpg"}
                    alt={`${performer.name} portrait`}
                    fill
                    className="object-cover"
                    priority
                  />
                </div>
              </div>

              {/* Right: Model Information */}
              <div className="flex-1">
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-3 flex-wrap">
                    <h1
                      className="font-black uppercase tracking-[-0.02em] leading-[1.04] [text-wrap:balance]"
                      style={{
                        color: "var(--text-primary)",
                        fontFamily: "var(--global-font, var(--font-montserrat, Montserrat, sans-serif))",
                        fontSize: "clamp(1.75rem, 3.2vw, 2.75rem)",
                      }}
                    >
                      {performer.name}
                    </h1>
                    {isNewPerformer && (
                      <span
                        className="px-2.5 py-1 text-xs font-bold tracking-widest uppercase"
                        style={{ backgroundColor: "var(--brand-color, #FA4860)", color: "#FFFFFF" }}
                      >
                        {tCommon("new")}
                      </span>
                    )}
                    {performer.verified && (
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                        className="w-7 h-7 flex-shrink-0"
                      >
                        <path
                          d="M14.0488 5.53954C14.464 5.44421 14.8939 5.62231 15.1201 5.98327L16.114 7.56981C16.1942 7.69788 16.3025 7.80609 16.4305 7.88633L18.0171 8.88028C18.378 9.10642 18.5561 9.53639 18.4608 9.95153L18.0418 11.7762C18.008 11.9235 18.008 12.0765 18.0418 12.2238L18.4608 14.0485C18.5561 14.4637 18.378 14.8936 18.0171 15.1198L16.4305 16.1137C16.3025 16.194 16.1942 16.3022 16.114 16.4302L15.1201 18.0168C14.8939 18.3777 14.464 18.5558 14.0488 18.4605L12.2241 18.0415C12.0768 18.0077 11.9238 18.0077 11.7765 18.0415L9.95181 18.4605C9.53667 18.5558 9.1067 18.3777 8.88057 18.0168L7.88661 16.4302C7.80638 16.3022 7.69816 16.194 7.57009 16.1137L5.98355 15.1198C5.62259 14.8936 5.44449 14.4637 5.53983 14.0485L5.95885 12.2238C5.99267 12.0766 5.99267 11.9235 5.95885 11.7762L5.53983 9.95153C5.44449 9.53639 5.62259 9.10642 5.98355 8.88028L7.57009 7.88633C7.69816 7.80609 7.80638 7.69788 7.88661 7.56981L8.88057 5.98327C9.1067 5.62231 9.53667 5.44421 9.95181 5.53954L11.7765 5.95856C11.9238 5.99239 12.0768 5.99239 12.2241 5.95856L14.0488 5.53954Z"
                          stroke="var(--pc-verified-color, #00aaff)"
                          strokeWidth="1.5"
                        />
                        <path
                          d="M9.51538 12.5362L11.55 14.4846L14.4846 9.51538"
                          stroke="var(--pc-verified-color, #00aaff)"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                  </div>
                  <FollowButton performerId={performer.id} />
                </div>

                {/* Location */}
                {performer.location && (
                  <div className="flex items-center mb-6" style={{ gap: "12px" }}>
                    <svg xmlns="http://www.w3.org/2000/svg" width="12" height="16" viewBox="0 0 12 16" fill="none">
                      <path
                        d="M6.74062 15.6C8.34375 13.5938 12 8.73125 12 6C12 2.6875 9.3125 0 6 0C2.6875 0 0 2.6875 0 6C0 8.73125 3.65625 13.5938 5.25938 15.6C5.64375 16.0781 6.35625 16.0781 6.74062 15.6ZM6 4C6.53043 4 7.03914 4.21071 7.41421 4.58579C7.78929 4.96086 8 5.46957 8 6C8 6.53043 7.78929 7.03914 7.41421 7.41421C7.03914 7.78929 6.53043 8 6 8C5.46957 8 4.96086 7.78929 4.58579 7.41421C4.21071 7.03914 4 6.53043 4 6C4 5.46957 4.21071 4.96086 4.58579 4.58579C4.96086 4.21071 5.46957 4 6 4Z"
                        fill="var(--brand-color)"
                      />
                    </svg>
                    <span
                      style={{
                        color: "var(--text-primary)",
                        fontFamily: "var(--global-font)",
                        fontSize: "18px",
                        fontWeight: 400,
                        lineHeight: "28px",
                      }}
                    >
                      {performer.location}
                    </span>
                  </div>
                )}

                {/* Stats */}
                <div className="flex gap-8 mb-6">
                  <div className="text-center">
                    <div
                      style={{
                        color: "var(--text-primary)",
                        textAlign: "center",
                        fontFamily: "var(--global-font)",
                        fontSize: "24px",
                        fontWeight: 700,
                        lineHeight: "normal",
                      }}
                    >
                      {hybridGalleryItems.length}
                    </div>
                    <div
                      style={{
                        color: "var(--text-secondary)",
                        textAlign: "center",
                        fontFamily: "var(--global-font)",
                        fontSize: "14px",
                        fontWeight: 400,
                        lineHeight: "normal",
                      }}
                    >
                      {tPerformers("photosLabel")}
                    </div>
                  </div>
                  <div className="text-center">
                    <div
                      style={{
                        color: "var(--text-primary)",
                        textAlign: "center",
                        fontFamily: "var(--global-font)",
                        fontSize: "24px",
                        fontWeight: 700,
                        lineHeight: "normal",
                      }}
                    >
                      {performer._count.VideoPerformer}
                    </div>
                    <div
                      style={{
                        color: "var(--text-secondary)",
                        textAlign: "center",
                        fontFamily: "var(--global-font)",
                        fontSize: "14px",
                        fontWeight: 400,
                        lineHeight: "normal",
                      }}
                    >
                      {tPerformers("videosLabel")}
                    </div>
                  </div>
                  <div className="text-center">
                    <div
                      style={{
                        color: "var(--text-primary)",
                        textAlign: "center",
                        fontFamily: "var(--global-font)",
                        fontSize: "24px",
                        fontWeight: 700,
                        lineHeight: "normal",
                      }}
                    >
                      {formatFollowers(performer._count.favorites)}
                    </div>
                    <div
                      style={{
                        color: "var(--text-secondary)",
                        textAlign: "center",
                        fontFamily: "var(--global-font)",
                        fontSize: "14px",
                        fontWeight: 400,
                        lineHeight: "normal",
                      }}
                    >
                      {tPerformers("followersLabel")}
                    </div>
                  </div>
                </div>

                {/* Biography */}
                {performer.bio && (
                  <EntityTranslationProvider
                    entityType="PERFORMER"
                    entityId={performer.id}
                    originalFields={{ bio: performer.bio }}
                    cachedFields={cachedPerformer.fields}
                    missingFields={cachedPerformer.missingFields}
                  >
                    <div className="mb-6">
                      <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
                        <h2
                          style={{
                            color: "var(--text-primary)",
                            fontFamily: "var(--global-font)",
                            fontSize: "24px",
                            fontWeight: 700,
                            lineHeight: "32px",
                          }}
                        >
                          {tPerformers("biography")}
                        </h2>
                        <TranslationStatusToggle />
                      </div>
                      <TranslatedText
                        field="bio"
                        fallback={performer.bio}
                        as="p"
                        style={{
                          color: "var(--text-primary)",
                          fontFamily: "var(--global-font)",
                          fontSize: "16px",
                          fontWeight: 400,
                          lineHeight: "26px",
                        }}
                      />
                    </div>
                  </EntityTranslationProvider>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Products Section */}
      {performer.products.length > 0 && (
        <div className="px-4 md:px-8 mt-8">
          <div className="w-full">
            <SectionHeader title={tPerformers("relatedProductsSection")} />
            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4 mt-6">
              {performer.products.map(({ product }) => {
                const localizedProductName = pickBatchTranslation(
                  productNameCache,
                  product.id,
                  "name",
                  product.name
                )
                return (
                <Link
                  key={product.id}
                  href={`/shop/${product.slug}`}
                  className="relative w-full aspect-[9/16] overflow-hidden cursor-pointer group"
                >
                  <Image
                    src={product.images[0] || "/images/2.jpg"}
                    alt={localizedProductName}
                    fill
                    className="object-cover transition-transform duration-300"
                    sizes="(max-width: 768px) 100vw, (max-width: 1024px) 33vw, 20vw"
                  />
                  <div className="absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col justify-end p-4">
                    <h3
                      style={{
                        color: "#FFFFFF",
                        fontFamily: "var(--global-font)",
                        fontSize: "21.2px",
                        fontWeight: 500,
                        lineHeight: "25.801px",
                        marginBottom: "8px",
                      }}
                    >
                      {localizedProductName}
                    </h3>
                    <p
                      style={{
                        color: "#FFFFFF",
                        fontFamily: "var(--global-font)",
                        fontSize: "21.2px",
                        fontWeight: 400,
                        lineHeight: "25.801px",
                        marginBottom: "12px",
                      }}
                    >
                      {Number(product.price).toFixed(2)} €
                    </p>
                    <button className="btn-primary">
                      {tShop("addToCart")}
                    </button>
                  </div>
                </Link>
              )})}
            </div>
          </div>
        </div>
      )}

      {/* Photo Gallery Section (Hybrid: Performer Portfolio + Published Video Scene Photos) */}
      {hybridGalleryItems.length > 0 && (
        <div className="px-4 md:px-8 mt-8">
          <div className="w-full">
            <SectionHeader title={tPerformers("photoGallerySection")} />
            <div className="mt-6">
              <PhotoGalleryCarousel
                items={hybridGalleryItems}
                performerName={performer.name}
              />
            </div>
          </div>
        </div>
      )}

      {/* Latest Release Section */}
      {latestReleaseWithPreview && (
        <div className="px-4 md:px-8 mt-8">
          <div className="w-full">
            <SectionHeader title={tPerformers("latestReleaseSection")} />
            <div className="mt-6">
              <VideoCard
                title={latestReleaseWithPreview.title}
                subtitle={performer.name}
                views={formatLocaleNumber(latestReleaseWithPreview.viewCount, locale)}
                likes={formatLocaleNumber(latestReleaseWithPreview.likeCount, locale)}
                imageUrl={latestReleaseWithPreview.thumbnailUrl || "/images/2.jpg"}
                previewUrl={latestReleaseWithPreview.previewUrl}
                previewStartTime={latestReleaseWithPreview.previewStartTime}
                previewEndTime={latestReleaseWithPreview.previewEndTime}
                isVerified={performer.verified}
                slug={latestReleaseWithPreview.slug}
                videoId={latestReleaseWithPreview.id}
                variant="overlay"
                aspectClassName="aspect-[16/9] md:aspect-[21/9]"
                featured
                category={latestReleaseWithPreview.category}
                performers={latestReleaseWithPreview.performersList}
                publishedAt={latestReleaseWithPreview.releaseDate || undefined}
                comingSoon={latestReleaseWithPreview.comingSoon}
                releaseDate={latestReleaseWithPreview.releaseDate?.toISOString() ?? null}
                isNew={latestReleaseWithPreview.isNew}
                minTierLevel={latestReleaseWithPreview.minTierLevel}
                isDiamondExclusive={latestReleaseWithPreview.isDiamondExclusive}
                isLimitedEdition={latestReleaseWithPreview.isLimitedEdition}
                limitedAccessUntil={latestReleaseWithPreview.limitedAccessUntilIso}
              />
            </div>
          </div>
        </div>
      )}

      {/* Related Videos Section — always populated (performer's own videos first, then dynamic related recommendations) */}
      {videosWithPreviews.length > 0 && (
        <div className="px-4 md:px-8 mt-8">
          <div className="w-full">
            <SectionHeader title={tPerformers("relatedVideosSection")} />
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mt-6">
              {videosWithPreviews.map((video) => (
                <VideoCard
                  key={video.id}
                  title={video.title}
                  subtitle={video.subtitle}
                  views={formatLocaleNumber(video.viewCount, locale)}
                  likes={formatLocaleNumber(video.likeCount, locale)}
                  imageUrl={video.thumbnailUrl || "/images/2.jpg"}
                  previewUrl={video.previewUrl}
                  previewStartTime={video.previewStartTime}
                  previewEndTime={video.previewEndTime}
                  isVerified={video.isVerified}
                  slug={video.slug}
                  videoId={video.id}
                  variant="overlay"
                  category={video.category}
                  performers={video.performersList}
                  publishedAt={video.releaseDate || undefined}
                  comingSoon={video.comingSoon}
                  releaseDate={video.releaseDate?.toISOString() ?? null}
                  isNew={video.isNew}
                  minTierLevel={video.minTierLevel}
                  isDiamondExclusive={video.isDiamondExclusive}
                  isLimitedEdition={video.isLimitedEdition}
                  limitedAccessUntil={video.limitedAccessUntilIso}
                />
              ))}
            </div>
            <div className="mt-8 flex justify-center">
              <Link
                href="/videos"
                className="btn-primary inline-flex items-center gap-2 transition-colors"
              >
                <span>{tCommon("seeMore")}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </div>
      )}

      <div className="mb-8" />
    </main>
  )
}
