import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import { releaseDuePerformers } from "@/lib/performer-release"
import { isPerformerNew, isPerformerScheduled } from "@/lib/performer-status"
import {
  buildDeterministicPerformerMix,
  dedupeSecondaryVideos,
  getDefaultPrimaryVideoTitle,
  getDefaultSecondaryVideoTitle,
  isPerformersMegamenuItem,
  isProductAvailableInStock,
  isShopMegamenuItem,
  isVideosMegamenuItem,
  MAX_INFINITE_CAROUSEL_ITEMS,
  normalizeFreshnessRule,
  normalizePerformerMixCount,
  normalizePerformerSource,
  normalizeProductAutoCount,
  normalizeProductSource,
  normalizeSecondaryVideoSource,
  resolveAutoMegamenuPerformer,
} from "@/lib/megamenu-performer"
import type {
  NavItemWithMegamenu,
  MegamenuData,
  MegamenuPerformer,
  MegamenuPerformerMixBuckets,
  MegamenuPerformerMode,
  MegamenuProduct,
  MegamenuProductMode,
  MegamenuSecondaryVideoMode,
  MegamenuVideo,
  MegamenuLinkResolved,
  MegamenuLink,
} from "@/types/megamenu"

import type { AppLocale } from "@/lib/i18n/config"
import { getRequestLocale } from "@/lib/i18n/server"
import {
  getCachedTranslations,
  getCachedTranslationsBatch,
  pickBatchTranslation,
} from "@/lib/i18n/content-translation"

interface GetHeaderMenuOptions {
  userTierLevel: number | null
  locale?: AppLocale
}

const DEFAULT_NAV_LINKS: NavItemWithMegamenu[] = [
  { id: "default-1", label: "Videos", url: "/videos", hasMegamenu: false },
  { id: "default-2", label: "Models", url: "/performers", hasMegamenu: false },
  { id: "default-3", label: "Categories", url: "#", hasMegamenu: false },
  { id: "default-4", label: "Shop Live", url: "/shop", hasMegamenu: false },
  { id: "default-5", label: "Casting", url: "/casting", hasMegamenu: false },
  { id: "default-6", label: "News", url: "/news", hasMegamenu: false },
]

export async function getHeaderMenu({
  userTierLevel,
  locale,
}: GetHeaderMenuOptions): Promise<NavItemWithMegamenu[]> {
  try {
    await ensureDbSchemaSynced()
    await releaseDuePerformers()
    const activeLocale = locale ?? (await getRequestLocale())
    const menu = await prisma.menu.findUnique({
      where: { slug: "header-main" },
      include: {
        items: {
          where: { isVisible: true, parentId: null },
          orderBy: { order: "asc" },
          include: {
            megamenuConfig: true,
          },
        },
      },
    })

    if (!menu || menu.items.length === 0) {
      return DEFAULT_NAV_LINKS
    }

    // Filter items by subscription level (deslogueado = Visitante, level 0)
    const filteredItems = menu.items.filter((item) => {
      if (item.minTierLevel === null) return true
      return (userTierLevel ?? 0) >= item.minTierLevel
    })

    if (filteredItems.length === 0) {
      return DEFAULT_NAV_LINKS
    }

    const itemTranslationsMap = await getCachedTranslationsBatch(
      "MENU_ITEM",
      filteredItems.map((i) => i.id),
      activeLocale,
      ["label"]
    )

    // Process items and hydrate megamenu data
    const itemsWithMegamenu: NavItemWithMegamenu[] = await Promise.all(
      filteredItems.map(async (item): Promise<NavItemWithMegamenu> => {
        // Resolve page URL if needed
        let url = (item.url || "#").trim()
        if (item.pageId) {
          const page = await prisma.page.findUnique({
            where: { id: item.pageId, status: "PUBLISHED" },
            select: { slug: true },
          })
          url = page ? `/p/${page.slug}` : "#"
        }

        // If item has megamenu, hydrate the data (pass untranslated item.label for source matching)
        let megamenu: MegamenuData | null = null
        if (item.hasMegamenu && item.megamenuConfig) {
          megamenu = await hydrateMegamenuData(
            item.megamenuConfig,
            {
              label: item.label,
              url,
            },
            activeLocale
          )
        }

        return {
          id: item.id,
          label: pickBatchTranslation(itemTranslationsMap, item.id, "label", item.label),
          url,
          openInNewTab: item.openInNewTab,
          highlight: item.highlight,
          highlightColor: item.highlightColor,
          hasMegamenu: item.hasMegamenu,
          megamenu,
        }
      })
    )

    return itemsWithMegamenu
  } catch (error) {
    console.error("Error fetching header menu:", error)
    return DEFAULT_NAV_LINKS
  }
}

async function hydrateMegamenuData(
  config: {
    id: string
    featuredPerformerIds: string[]
    performerSource?: string | null
    performerFreshnessRule?: string | null
    performerMixCount?: number | null
    featuredProductIds: string[]
    productSource?: string | null
    productAutoCount?: number | null
    videoSource: string
    videoIds: string[]
    videoCategoryId: string | null
    secondaryVideoSource?: string | null
    secondaryVideoTitle?: string | null
    secondaryVideoIds?: string[]
    secondaryVideoCategoryId?: string | null
    links: unknown
    linksSectionTitle: string
  },
  menuItemContext: { label: string; url: string },
  locale: AppLocale
): Promise<MegamenuData> {
  const nowMs = Date.now()
  const performerSource = normalizePerformerSource(config.performerSource)
  const freshnessRule = normalizeFreshnessRule(config.performerFreshnessRule)
  const mixCount = normalizePerformerMixCount(config.performerMixCount)
  const productSource = normalizeProductSource(config.productSource)
  const productAutoCount = normalizeProductAutoCount(config.productAutoCount)
  const secondaryVideoSource = normalizeSecondaryVideoSource(config.secondaryVideoSource)
  const isVideosItem = isVideosMegamenuItem(menuItemContext)
  const useAutoVideosPerformer = isVideosItem && performerSource === "AUTO_RECENT_OR_RANDOM"
  const useAutoPerformersMix =
    isPerformersMegamenuItem(menuItemContext) && performerSource === "AUTO_PERFORMERS_MIX"
  const useAutoShopProducts =
    isShopMegamenuItem(menuItemContext) && productSource === "AUTO_IN_STOCK_RANDOM"
  const useSecondaryVideoRow = isVideosItem && secondaryVideoSource !== "NONE"

  let sortedPerformers: MegamenuPerformer[] = []
  let performerMode: MegamenuPerformerMode = "manual"
  let performerPool: MegamenuPerformer[] | undefined
  let performerMixBuckets: MegamenuPerformerMixBuckets | undefined

  if (useAutoPerformersMix) {
    // Performers megamenu: hydrate scheduled (Coming Soon), NEW, and published buckets for rotating mix
    const allPerformers = await prisma.performer.findMany({
      select: {
        id: true,
        slug: true,
        name: true,
        profileImage: true,
        verified: true,
        comingSoon: true,
        comingSoonDate: true,
        releasedAt: true,
        VideoPerformer: {
          select: {
            video: {
              select: {
                viewCount: true,
              },
            },
          },
        },
        _count: {
          select: { VideoPerformer: true },
        },
      },
      orderBy: { name: "asc" },
    })

    const scheduled: MegamenuPerformer[] = []
    const newPublished: MegamenuPerformer[] = []
    const published: MegamenuPerformer[] = []

    for (const p of allPerformers) {
      const isScheduled = isPerformerScheduled(p, nowMs)
      const isNew = !isScheduled && isPerformerNew(p, nowMs)
      const mapped: MegamenuPerformer = {
        id: p.id,
        slug: p.slug,
        name: p.name,
        profileImage: p.profileImage,
        verified: p.verified,
        videoCount: p._count.VideoPerformer,
        totalViews: p.VideoPerformer.reduce((sum, vp) => sum + vp.video.viewCount, 0),
        comingSoon: isScheduled,
        comingSoonDate: p.comingSoonDate?.toISOString() ?? null,
        releasedAt: p.releasedAt?.toISOString() ?? null,
        isNew,
      }

      if (isScheduled) {
        scheduled.push(mapped)
      } else if (isNew) {
        newPublished.push(mapped)
      } else {
        published.push(mapped)
      }
    }

    // Order scheduled by nearest upcoming date first, and NEW by most recently released first
    scheduled.sort((a, b) => {
      const aMs = a.comingSoonDate ? new Date(a.comingSoonDate).getTime() : Number.POSITIVE_INFINITY
      const bMs = b.comingSoonDate ? new Date(b.comingSoonDate).getTime() : Number.POSITIVE_INFINITY
      return aMs - bMs
    })
    newPublished.sort((a, b) => {
      const aMs = a.releasedAt ? new Date(a.releasedAt).getTime() : 0
      const bMs = b.releasedAt ? new Date(b.releasedAt).getTime() : 0
      return bMs - aMs
    })

    performerMixBuckets = {
      scheduled,
      newPublished,
      published,
      totalCount: mixCount,
    }
    performerMode = "mix"
    sortedPerformers = buildDeterministicPerformerMix(performerMixBuckets)
  } else if (useAutoVideosPerformer) {
    // Only published performers (never Coming Soon) enter the automatic spotlight or random pool
    const allPublishedCandidates = await prisma.performer.findMany({
      where: { comingSoon: false },
      select: {
        id: true,
        slug: true,
        name: true,
        profileImage: true,
        verified: true,
        comingSoon: true,
        comingSoonDate: true,
        releasedAt: true,
        VideoPerformer: {
          select: {
            video: {
              select: {
                viewCount: true,
              },
            },
          },
        },
        _count: {
          select: { VideoPerformer: true },
        },
      },
      orderBy: { name: "asc" },
    })

    const publishedPerformers: MegamenuPerformer[] = allPublishedCandidates
      .filter((p) => !isPerformerScheduled(p, nowMs))
      .map((p) => ({
        id: p.id,
        slug: p.slug,
        name: p.name,
        profileImage: p.profileImage,
        verified: p.verified,
        videoCount: p._count.VideoPerformer,
        totalViews: p.VideoPerformer.reduce((sum, vp) => sum + vp.video.viewCount, 0),
        comingSoon: false,
        comingSoonDate: p.comingSoonDate?.toISOString() ?? null,
        releasedAt: p.releasedAt?.toISOString() ?? null,
        isNew: isPerformerNew(p, nowMs),
      }))

    let hasUpcomingScheduledPerformer = false
    if (freshnessRule === "UNTIL_NEXT_SCHEDULED") {
      const scheduledCount = await prisma.performer.count({
        where: {
          comingSoon: true,
          OR: [{ comingSoonDate: null }, { comingSoonDate: { gt: new Date(nowMs) } }],
        },
      })
      hasUpcomingScheduledPerformer = scheduledCount > 0
    }

    let latestRecentVideoPerformerId: string | null = null
    if (freshnessRule === "LATEST_VIDEO_3D") {
      const threeDaysAgo = new Date(nowMs - 3 * 24 * 60 * 60 * 1000)
      const latestVideo = await prisma.video.findFirst({
        where: {
          status: "PUBLISHED",
          releaseDate: { gte: threeDaysAgo, lte: new Date(nowMs) },
          performers: {
            some: {
              performer: { comingSoon: false },
            },
          },
        },
        orderBy: [{ releaseDate: "desc" }, { publishedAt: { sort: "desc", nulls: "last" } }],
        select: {
          performers: {
            select: {
              performerId: true,
              performer: { select: { comingSoon: true, comingSoonDate: true } },
            },
          },
        },
      })

      const eligibleVideoPerformer = latestVideo?.performers.find(
        (vp) => !isPerformerScheduled(vp.performer, nowMs)
      )
      latestRecentVideoPerformerId = eligibleVideoPerformer?.performerId ?? null
    }

    const resolution = resolveAutoMegamenuPerformer({
      publishedPerformers,
      hasUpcomingScheduledPerformer,
      latestRecentVideoPerformerId,
      rule: freshnessRule,
      nowMs,
    })

    performerMode = resolution.mode
    if (resolution.mode === "pinned" && resolution.pinnedPerformer) {
      sortedPerformers = [resolution.pinnedPerformer]
      performerPool = []
    } else if (resolution.pool.length > 0) {
      sortedPerformers = [resolution.pool[0]]
      performerPool = resolution.pool
    } else {
      sortedPerformers = []
      performerPool = []
    }
  } else {
    // Manual performer selection (default for all other megamenus, or if admin switched Videos to Manual)
    const performers =
      config.featuredPerformerIds.length > 0
        ? await prisma.performer.findMany({
            where: { id: { in: config.featuredPerformerIds } },
            select: {
              id: true,
              slug: true,
              name: true,
              profileImage: true,
              verified: true,
              comingSoon: true,
              comingSoonDate: true,
              releasedAt: true,
              VideoPerformer: {
                select: {
                  video: {
                    select: {
                      viewCount: true,
                    },
                  },
                },
              },
              _count: {
                select: { VideoPerformer: true },
              },
            },
          })
        : []

    const transformedPerformers: MegamenuPerformer[] = performers.map((p) => ({
      id: p.id,
      slug: p.slug,
      name: p.name,
      profileImage: p.profileImage,
      verified: p.verified,
      videoCount: p._count.VideoPerformer,
      totalViews: p.VideoPerformer.reduce((sum, vp) => sum + vp.video.viewCount, 0),
      comingSoon: isPerformerScheduled(p, nowMs),
      comingSoonDate: p.comingSoonDate?.toISOString() ?? null,
      releasedAt: p.releasedAt?.toISOString() ?? null,
      isNew: isPerformerNew(p, nowMs),
    }))

    sortedPerformers = config.featuredPerformerIds
      .map((id) => transformedPerformers.find((p) => p.id === id))
      .filter((p): p is MegamenuPerformer => p !== undefined)
  }

  // Fetch primary videos based on source type (up to 12 for automatic infinite carousels, up to 8 for manual)
  let videos: MegamenuVideo[] = []
  let primaryCategoryName: string | null = null

  switch (config.videoSource) {
    case "MANUAL":
      if (config.videoIds.length > 0) {
        const fetchedVideos = await prisma.video.findMany({
          where: {
            id: { in: config.videoIds },
            status: "PUBLISHED",
          },
          select: {
            id: true,
            slug: true,
            title: true,
            thumbnailUrl: true,
            duration: true,
          },
          take: 8,
        })
        // Sort by the order in videoIds
        videos = config.videoIds
          .map(id => fetchedVideos.find(v => v.id === id))
          .filter((v): v is MegamenuVideo => v !== undefined)
      }
      break

    case "CATEGORY":
      if (config.videoCategoryId) {
        const [categoryRecord, categoryVideos] = await Promise.all([
          prisma.videoCategory.findUnique({
            where: { id: config.videoCategoryId },
            select: { name: true },
          }),
          prisma.video.findMany({
            where: {
              status: "PUBLISHED",
              categories: {
                some: { categoryId: config.videoCategoryId },
              },
            },
            select: {
              id: true,
              slug: true,
              title: true,
              thumbnailUrl: true,
              duration: true,
            },
            orderBy: { releaseDate: "desc" },
            take: 12,
          }),
        ])
        primaryCategoryName = categoryRecord?.name ?? null
        videos = categoryVideos
      }
      break

    case "LATEST":
      videos = await prisma.video.findMany({
        where: { status: "PUBLISHED" },
        select: {
          id: true,
          slug: true,
          title: true,
          thumbnailUrl: true,
          duration: true,
        },
        orderBy: { releaseDate: "desc" },
        take: 12,
      })
      break

    case "POPULAR":
      videos = await prisma.video.findMany({
        where: { status: "PUBLISHED" },
        select: {
          id: true,
          slug: true,
          title: true,
          thumbnailUrl: true,
          duration: true,
        },
        orderBy: { viewCount: "desc" },
        take: 12,
      })
      break
  }

  const primaryVideoTitle = getDefaultPrimaryVideoTitle(config.videoSource, primaryCategoryName)

  // Fetch secondary video carousel (Video megamenu second row, deduplicated against top 3 visible primary videos)
  let secondaryVideos: MegamenuVideo[] = []
  let secondaryVideoTitle = ""
  let secondaryVideoMode: MegamenuSecondaryVideoMode = "none"
  let secondaryVideoPool: MegamenuVideo[] | undefined

  if (useSecondaryVideoRow) {
    let secondaryCategoryName: string | null = null

    switch (secondaryVideoSource) {
      case "RANDOM": {
        const candidates = await prisma.video.findMany({
          where: { status: "PUBLISHED" },
          select: {
            id: true,
            slug: true,
            title: true,
            thumbnailUrl: true,
            duration: true,
          },
          orderBy: { releaseDate: "desc" },
          take: 48,
        })
        const dedupedPool = dedupeSecondaryVideos(videos, candidates, 48)
        secondaryVideoMode = "random"
        secondaryVideoPool = dedupedPool
        secondaryVideos = dedupedPool.slice(0, 12)
        break
      }

      case "POPULAR": {
        const candidates = await prisma.video.findMany({
          where: { status: "PUBLISHED" },
          select: {
            id: true,
            slug: true,
            title: true,
            thumbnailUrl: true,
            duration: true,
          },
          orderBy: { viewCount: "desc" },
          take: 18,
        })
        secondaryVideoMode = "static"
        secondaryVideos = dedupeSecondaryVideos(videos, candidates, 12)
        break
      }

      case "LATEST": {
        const candidates = await prisma.video.findMany({
          where: { status: "PUBLISHED" },
          select: {
            id: true,
            slug: true,
            title: true,
            thumbnailUrl: true,
            duration: true,
          },
          orderBy: { releaseDate: "desc" },
          take: 18,
        })
        secondaryVideoMode = "static"
        secondaryVideos = dedupeSecondaryVideos(videos, candidates, 12)
        break
      }

      case "CATEGORY": {
        if (config.secondaryVideoCategoryId) {
          const [categoryRecord, candidates] = await Promise.all([
            prisma.videoCategory.findUnique({
              where: { id: config.secondaryVideoCategoryId },
              select: { name: true },
            }),
            prisma.video.findMany({
              where: {
                status: "PUBLISHED",
                categories: {
                  some: { categoryId: config.secondaryVideoCategoryId },
                },
              },
              select: {
                id: true,
                slug: true,
                title: true,
                thumbnailUrl: true,
                duration: true,
              },
              orderBy: { releaseDate: "desc" },
              take: 18,
            }),
          ])
          secondaryCategoryName = categoryRecord?.name ?? null
          secondaryVideoMode = "static"
          secondaryVideos = dedupeSecondaryVideos(videos, candidates, 12)
        }
        break
      }

      case "MANUAL": {
        const manualIds = config.secondaryVideoIds || []
        if (manualIds.length > 0) {
          const fetchedSecondary = await prisma.video.findMany({
            where: {
              id: { in: manualIds },
              status: "PUBLISHED",
            },
            select: {
              id: true,
              slug: true,
              title: true,
              thumbnailUrl: true,
              duration: true,
            },
            take: 8,
          })
          secondaryVideoMode = "static"
          secondaryVideos = manualIds
            .map((id) => fetchedSecondary.find((v) => v.id === id))
            .filter((v): v is MegamenuVideo => v !== undefined)
        }
        break
      }
    }

    const customTitle = (config.secondaryVideoTitle || "").trim()
    secondaryVideoTitle =
      customTitle || getDefaultSecondaryVideoTitle(secondaryVideoSource, secondaryCategoryName)
  }

  // Fetch products (automatic rotating in-stock catalog for Shop megamenu, or manual selection)
  let sortedProducts: MegamenuProduct[] = []
  let productMode: MegamenuProductMode = "manual"
  let productPool: MegamenuProduct[] | undefined
  let productDisplayCount: number | undefined

  if (useAutoShopProducts) {
    const activeProducts = await prisma.product.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true,
        slug: true,
        name: true,
        price: true,
        compareAtPrice: true,
        images: true,
        stock: true,
        trackInventory: true,
        productType: true,
        variants: {
          where: { isActive: true },
          select: { stock: true },
        },
      },
      orderBy: { createdAt: "desc" },
    })

    const availableProducts: MegamenuProduct[] = activeProducts
      .filter((p) =>
        isProductAvailableInStock({
          status: "ACTIVE",
          productType: p.productType,
          trackInventory: p.trackInventory,
          stock: p.stock,
          variants: p.variants,
        })
      )
      .map((p) => ({
        id: p.id,
        slug: p.slug,
        name: p.name,
        price: Number(p.price),
        compareAtPrice: p.compareAtPrice ? Number(p.compareAtPrice) : null,
        images: p.images,
      }))

    productMode = "random"
    productPool = availableProducts
    productDisplayCount = productAutoCount
    const ssrLimit =
      productAutoCount === 0
        ? Math.min(availableProducts.length, MAX_INFINITE_CAROUSEL_ITEMS)
        : productAutoCount
    sortedProducts = availableProducts.slice(0, ssrLimit)
  } else {
    const productIds = config.featuredProductIds || []
    if (productIds.length > 0) {
      const fetchedProducts = await prisma.product.findMany({
        where: { id: { in: productIds }, status: "ACTIVE" },
        select: {
          id: true,
          slug: true,
          name: true,
          price: true,
          compareAtPrice: true,
          images: true,
        },
      })
      sortedProducts = productIds
        .map((id) => fetchedProducts.find((p) => p.id === id))
        .filter((p): p is NonNullable<typeof p> => p !== undefined)
        .map((p) => ({
          id: p.id,
          slug: p.slug,
          name: p.name,
          price: Number(p.price),
          compareAtPrice: p.compareAtPrice ? Number(p.compareAtPrice) : null,
          images: p.images,
        }))
    }
  }

  // Process links
  const rawLinks = (config.links || []) as MegamenuLink[]
  const megamenuLinkEntityIds = rawLinks
    .filter((link) => Boolean(link?.id))
    .map((link) => `${config.id}:${link.id}`)

  const allVideoIds = Array.from(
    new Set([
      ...videos.map((v) => v.id),
      ...secondaryVideos.map((v) => v.id),
      ...(secondaryVideoPool ?? []).map((v) => v.id),
    ])
  )
  const allProductIds = Array.from(
    new Set([
      ...sortedProducts.map((p) => p.id),
      ...(productPool ?? []).map((p) => p.id),
    ])
  )

  const [megamenuTitlesCache, megamenuLinksCache, videoTitlesCache, productNamesCache] =
    await Promise.all([
      getCachedTranslations("MEGAMENU", config.id, locale, {
        linksSectionTitle: config.linksSectionTitle || "Discover",
        secondaryVideoTitle: config.secondaryVideoTitle || "",
      }),
      getCachedTranslationsBatch("MEGAMENU_LINK", megamenuLinkEntityIds, locale, ["label"]),
      getCachedTranslationsBatch("VIDEO", allVideoIds, locale, ["title"]),
      getCachedTranslationsBatch("PRODUCT", allProductIds, locale, ["name"]),
    ])

  const translatedVideos = videos.map((v) => ({
    ...v,
    title: pickBatchTranslation(videoTitlesCache, v.id, "title", v.title),
  }))
  const translatedSecondaryVideos = secondaryVideos.map((v) => ({
    ...v,
    title: pickBatchTranslation(videoTitlesCache, v.id, "title", v.title),
  }))
  const translatedSecondaryVideoPool = secondaryVideoPool?.map((v) => ({
    ...v,
    title: pickBatchTranslation(videoTitlesCache, v.id, "title", v.title),
  }))
  const translatedProducts = sortedProducts.map((p) => ({
    ...p,
    name: pickBatchTranslation(productNamesCache, p.id, "name", p.name),
  }))
  const translatedProductPool = productPool?.map((p) => ({
    ...p,
    name: pickBatchTranslation(productNamesCache, p.id, "name", p.name),
  }))

  const translatedCustomSecondaryTitle = (config.secondaryVideoTitle || "").trim()
    ? megamenuTitlesCache.fields.secondaryVideoTitle || config.secondaryVideoTitle || ""
    : ""
  const resolvedSecondaryVideoTitle = translatedCustomSecondaryTitle || secondaryVideoTitle

  const links: MegamenuLinkResolved[] = await Promise.all(
    rawLinks.map(async (link): Promise<MegamenuLinkResolved> => {
      let url = link.url || "#"
      if (link.systemCollectionSlug) {
        // Check if the system collection is enabled
        const collection = await prisma.systemCollection.findUnique({
          where: { slug: link.systemCollectionSlug },
          select: { slug: true, isEnabled: true },
        })
        url = collection?.isEnabled ? `/videos/${collection.slug}` : "#"
      } else if (link.categoryId) {
        const category = await prisma.videoCategory.findUnique({
          where: { id: link.categoryId },
          select: { slug: true },
        })
        url = category ? `/videos/${category.slug}` : "#"
      } else if (link.pageId) {
        const page = await prisma.page.findUnique({
          where: { id: link.pageId, status: "PUBLISHED" },
          select: { slug: true },
        })
        url = page ? `/p/${page.slug}` : "#"
      }
      return {
        id: link.id,
        label: pickBatchTranslation(
          megamenuLinksCache,
          `${config.id}:${link.id}`,
          "label",
          link.label
        ),
        url,
        openInNewTab: link.openInNewTab,
      }
    })
  )

  return {
    performers: sortedPerformers,
    performerMode,
    performerPool,
    performerMixBuckets,
    products: translatedProducts,
    productMode,
    productPool: translatedProductPool,
    productDisplayCount,
    videos: translatedVideos,
    primaryVideoTitle,
    secondaryVideos: translatedSecondaryVideos,
    secondaryVideoTitle: resolvedSecondaryVideoTitle,
    secondaryVideoMode,
    secondaryVideoPool: translatedSecondaryVideoPool,
    links,
    linksSectionTitle:
      megamenuTitlesCache.fields.linksSectionTitle || config.linksSectionTitle || "Discover",
  }
}
