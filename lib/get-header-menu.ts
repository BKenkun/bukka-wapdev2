import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import { releaseDuePerformers } from "@/lib/performer-release"
import { isPerformerNew, isPerformerScheduled } from "@/lib/performer-status"
import {
  isVideosMegamenuItem,
  normalizeFreshnessRule,
  normalizePerformerSource,
  resolveAutoMegamenuPerformer,
} from "@/lib/megamenu-performer"
import type {
  NavItemWithMegamenu,
  MegamenuData,
  MegamenuPerformer,
  MegamenuPerformerMode,
  MegamenuProduct,
  MegamenuVideo,
  MegamenuLinkResolved,
  MegamenuLink,
} from "@/types/megamenu"

interface GetHeaderMenuOptions {
  userTierLevel: number | null
}

const DEFAULT_NAV_LINKS: NavItemWithMegamenu[] = [
  { id: "default-1", label: "Videos", url: "/videos", hasMegamenu: false },
  { id: "default-2", label: "Models", url: "/performers", hasMegamenu: false },
  { id: "default-3", label: "Categories", url: "#", hasMegamenu: false },
  { id: "default-4", label: "Shop Live", url: "/shop", hasMegamenu: false },
  { id: "default-5", label: "Casting", url: "/casting", hasMegamenu: false },
  { id: "default-6", label: "News", url: "/news", hasMegamenu: false },
]

export async function getHeaderMenu({ userTierLevel }: GetHeaderMenuOptions): Promise<NavItemWithMegamenu[]> {
  try {
    await ensureDbSchemaSynced()
    await releaseDuePerformers()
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

        // If item has megamenu, hydrate the data
        let megamenu: MegamenuData | null = null
        if (item.hasMegamenu && item.megamenuConfig) {
          megamenu = await hydrateMegamenuData(item.megamenuConfig, {
            label: item.label,
            url,
          })
        }

        return {
          id: item.id,
          label: item.label,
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
    featuredPerformerIds: string[]
    performerSource?: string | null
    performerFreshnessRule?: string | null
    featuredProductIds: string[]
    videoSource: string
    videoIds: string[]
    videoCategoryId: string | null
    links: unknown
    linksSectionTitle: string
  },
  menuItemContext: { label: string; url: string }
): Promise<MegamenuData> {
  const nowMs = Date.now()
  const performerSource = normalizePerformerSource(config.performerSource)
  const freshnessRule = normalizeFreshnessRule(config.performerFreshnessRule)
  const useAutoPerformer =
    isVideosMegamenuItem(menuItemContext) && performerSource === "AUTO_RECENT_OR_RANDOM"

  let sortedPerformers: MegamenuPerformer[] = []
  let performerMode: MegamenuPerformerMode = "manual"
  let performerPool: MegamenuPerformer[] | undefined

  if (useAutoPerformer) {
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

  // Fetch videos based on source type
  let videos: MegamenuVideo[] = []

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
          take: 4,
        })
        // Sort by the order in videoIds
        videos = config.videoIds
          .map(id => fetchedVideos.find(v => v.id === id))
          .filter((v): v is MegamenuVideo => v !== undefined)
      }
      break

    case "CATEGORY":
      if (config.videoCategoryId) {
        videos = await prisma.video.findMany({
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
          take: 4,
        })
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
        take: 4,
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
        take: 4,
      })
      break
  }

  // Fetch products
  const productIds = config.featuredProductIds || []
  let sortedProducts: MegamenuProduct[] = []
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
      .map(id => fetchedProducts.find(p => p.id === id))
      .filter((p): p is NonNullable<typeof p> => p !== undefined)
      .map(p => ({
        id: p.id,
        slug: p.slug,
        name: p.name,
        price: Number(p.price),
        compareAtPrice: p.compareAtPrice ? Number(p.compareAtPrice) : null,
        images: p.images,
      }))
  }

  // Process links
  const rawLinks = (config.links || []) as MegamenuLink[]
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
        label: link.label,
        url,
        openInNewTab: link.openInNewTab,
      }
    })
  )

  return {
    performers: sortedPerformers,
    performerMode,
    performerPool,
    products: sortedProducts,
    videos,
    links,
    linksSectionTitle: config.linksSectionTitle || "Discover",
  }
}
