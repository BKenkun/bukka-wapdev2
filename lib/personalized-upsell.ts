import { prisma } from "@/lib/prisma"
import type { AppLocale } from "@/lib/i18n/config"
import { getRequestLocale, getTranslations } from "@/lib/i18n/server"
import { getCachedTranslations } from "@/lib/i18n/content-translation"
import type { Translator } from "@/lib/i18n/translate"

export interface PersonalizedUpsellOffer {
  kicker: string
  title: string
  description: string
  highlights: string[]
  ctaLabel: string
  ctaHref: string
  backgroundImage: string | null
  targetPlanSlug: string | null
  priceLabel: string | null
  isHighestTier: boolean
}

interface PlanLike {
  id: string
  slug: string
  name: string
  level: number
  monthlyPrice: unknown
  maxVideoQuality: string
  canAccessForum: boolean
  canDownload: boolean
  canAccessExclusive: boolean
  canAccessLimitedEdition: boolean
  shopDiscount: number
  isFree: boolean
}

function buildPlanHighlights(plan: PlanLike, t: Translator): string[] {
  const highlights: string[] = []
  if (plan.maxVideoQuality) {
    highlights.push(t("upsell.streamingHighlight", { quality: plan.maxVideoQuality }))
  }
  if (plan.canAccessExclusive) {
    highlights.push(t("upsell.exclusiveReleases"))
  } else if (plan.canAccessLimitedEdition) {
    highlights.push(t("upsell.limitedEdition"))
  }
  if (plan.canDownload) {
    highlights.push(t("upsell.videoDownloads"))
  }
  if (plan.canAccessForum) {
    highlights.push(t("upsell.communityForum"))
  }
  if (plan.shopDiscount > 0) {
    highlights.push(t("upsell.shopDiscount", { percent: plan.shopDiscount }))
  }
  return highlights.slice(0, 4)
}

/**
 * Generates an automated, data-driven upsell banner tailored to the user's
 * favorite performers, liked/favorited videos, recent watch history, and
 * active subscription tier.
 */
export async function getPersonalizedUpsellOffer(
  userId: string,
  locale?: AppLocale
): Promise<PersonalizedUpsellOffer | null> {
  try {
    const activeLocale = locale ?? (await getRequestLocale())
    const t = await getTranslations("subscriptions", activeLocale)
    const [user, activePlans, favorites, recentHistory] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        include: { SubscriptionPlan: true },
      }),
      prisma.subscriptionPlan.findMany({
        where: { isActive: true, isFree: false },
        orderBy: { level: "asc" },
      }),
      prisma.favorite.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: 25,
        include: {
          Performer: {
            select: {
              id: true,
              name: true,
              slug: true,
              coverImage: true,
              profileImage: true,
              videoCount: true,
            },
          },
          Video: {
            select: {
              id: true,
              title: true,
              thumbnailUrl: true,
              performers: {
                take: 1,
                include: {
                  performer: {
                    select: {
                      id: true,
                      name: true,
                      slug: true,
                      coverImage: true,
                      profileImage: true,
                      videoCount: true,
                    },
                  },
                },
              },
              categories: {
                take: 2,
                include: {
                  category: {
                    select: { id: true, name: true, slug: true },
                  },
                },
              },
            },
          },
        },
      }),
      prisma.watchHistory.findMany({
        where: { userId },
        orderBy: { lastWatchedAt: "desc" },
        take: 15,
        include: {
          video: {
            select: {
              id: true,
              thumbnailUrl: true,
              performers: {
                take: 1,
                include: {
                  performer: {
                    select: {
                      id: true,
                      name: true,
                      slug: true,
                      coverImage: true,
                      profileImage: true,
                      videoCount: true,
                    },
                  },
                },
              },
              categories: {
                take: 2,
                include: {
                  category: {
                    select: { id: true, name: true, slug: true },
                  },
                },
              },
            },
          },
        },
      }),
    ])

    if (!user) return null

    const currentPlan = user.SubscriptionPlan
    const currentLevel = currentPlan?.level ?? 0
    const higherPlans = activePlans.filter((p) => p.level > currentLevel)
    const isHighestTier =
      Boolean(currentPlan?.canAccessExclusive) || higherPlans.length === 0

    // Score performers & categories from favorites (weight 3) + watch history (weight 1)
    const performerScores = new Map<
      string,
      {
        id: string
        name: string
        slug: string
        coverImage: string | null
        profileImage: string | null
        videoCount: number
        sampleThumb: string | null
        score: number
      }
    >()

    const categoryScores = new Map<
      string,
      {
        id: string
        name: string
        slug: string
        sampleThumb: string | null
        score: number
      }
    >()

    const addPerformerScore = (
      p: {
        id: string
        name: string
        slug: string
        coverImage: string | null
        profileImage: string | null
        videoCount: number
      },
      weight: number,
      sampleThumb?: string | null
    ) => {
      const existing = performerScores.get(p.id)
      if (existing) {
        existing.score += weight
        if (!existing.sampleThumb && sampleThumb) existing.sampleThumb = sampleThumb
      } else {
        performerScores.set(p.id, {
          ...p,
          sampleThumb: sampleThumb || null,
          score: weight,
        })
      }
    }

    const addCategoryScore = (
      c: { id: string; name: string; slug: string },
      weight: number,
      sampleThumb?: string | null
    ) => {
      const existing = categoryScores.get(c.id)
      if (existing) {
        existing.score += weight
        if (!existing.sampleThumb && sampleThumb) existing.sampleThumb = sampleThumb
      } else {
        categoryScores.set(c.id, {
          ...c,
          sampleThumb: sampleThumb || null,
          score: weight,
        })
      }
    }

    for (const fav of favorites) {
      if (fav.Performer) {
        addPerformerScore(fav.Performer, 4)
      }
      if (fav.Video) {
        for (const vp of fav.Video.performers) {
          addPerformerScore(vp.performer, 2, fav.Video.thumbnailUrl)
        }
        for (const vc of fav.Video.categories) {
          addCategoryScore(vc.category, 3, fav.Video.thumbnailUrl)
        }
      }
    }

    for (const item of recentHistory) {
      for (const vp of item.video.performers) {
        addPerformerScore(vp.performer, 1, item.video.thumbnailUrl)
      }
      for (const vc of item.video.categories) {
        addCategoryScore(vc.category, 1, item.video.thumbnailUrl)
      }
    }

    const topPerformer = [...performerScores.values()].sort(
      (a, b) => b.score - a.score
    )[0]
    const topCategory = [...categoryScores.values()].sort(
      (a, b) => b.score - a.score
    )[0]

    // Resolve best widescreen backdrop image
    let backdropImage: string | null =
      topPerformer?.coverImage ||
      topPerformer?.sampleThumb ||
      topCategory?.sampleThumb ||
      topPerformer?.profileImage ||
      null

    if (!backdropImage && topPerformer) {
      const performerVideo = await prisma.video.findFirst({
        where: {
          status: "PUBLISHED",
          performers: { some: { performerId: topPerformer.id } },
        },
        orderBy: { releaseDate: "desc" },
        select: { thumbnailUrl: true },
      })
      backdropImage = performerVideo?.thumbnailUrl || null
    }

    if (!backdropImage) {
      const featuredVideo = await prisma.video.findFirst({
        where: { status: "PUBLISHED" },
        orderBy: [{ viewCount: "desc" }, { releaseDate: "desc" }],
        select: { thumbnailUrl: true },
      })
      backdropImage = featuredVideo?.thumbnailUrl || null
    }

    // Already on highest tier -> VIP retention / exclusive catalog banner
    if (isHighestTier && currentPlan) {
      return {
        kicker: t("upsell.vipKicker", { plan: currentPlan.name.toUpperCase() }),
        title: topPerformer
          ? t("upsell.vipPerformerTitle", { performer: topPerformer.name.toUpperCase() })
          : t("upsell.vipFullTitle", { plan: currentPlan.name.toUpperCase() }),
        description:
          currentPlan.shopDiscount > 0
            ? t("upsell.vipDescWithDiscount", {
                quality: currentPlan.maxVideoQuality,
                percent: currentPlan.shopDiscount,
              })
            : t("upsell.vipDescNoDiscount", {
                quality: currentPlan.maxVideoQuality,
              }),
        highlights: buildPlanHighlights(currentPlan, t),
        ctaLabel: topPerformer
          ? t("upsell.viewPerformer", { performer: topPerformer.name })
          : t("upsell.exploreExclusiveVideos"),
        ctaHref: topPerformer ? `/performers/${topPerformer.slug}` : "/videos",
        backgroundImage: backdropImage,
        targetPlanSlug: currentPlan.slug,
        priceLabel: null,
        isHighestTier: true,
      }
    }

    // Pick next recommended upgrade tier (next step up, or best-value middle/top plan)
    const targetPlan = higherPlans[0]
    if (!targetPlan) return null

    const monthlyPrice = Number(targetPlan.monthlyPrice)
    const priceLabel = `${monthlyPrice.toFixed(2)} € ${t("perMonthShort")}`
    const highlights = buildPlanHighlights(targetPlan, t)

    // 1. Performer-personalized upsell
    if (topPerformer) {
      const unlockedSceneCount = await prisma.video.count({
        where: {
          status: "PUBLISHED",
          performers: { some: { performerId: topPerformer.id } },
        },
      })

      const sceneText =
        unlockedSceneCount > 1
          ? t("upsell.allFullScenes", { count: unlockedSceneCount })
          : t("upsell.fullScenesAndGalleries")

      return {
        kicker: t("upsell.pickedKicker", { plan: targetPlan.name.toUpperCase() }),
        title: t("upsell.unlockPerformerTitle", { performer: topPerformer.name.toUpperCase() }),
        description: t("upsell.performerUpgradeDesc", {
          plan: targetPlan.name,
          scenes: sceneText,
          performer: topPerformer.name,
          quality: targetPlan.maxVideoQuality,
        }),
        highlights,
        ctaLabel: t("upsell.upgradeToPlan", { plan: targetPlan.name }),
        ctaHref: `/my-account/subscription?plan=${targetPlan.slug}`,
        backgroundImage: backdropImage,
        targetPlanSlug: targetPlan.slug,
        priceLabel,
        isHighestTier: false,
      }
    }

    // 2. Category-personalized upsell
    if (topCategory) {
      const catTrans = await getCachedTranslations("VIDEO_CATEGORY", topCategory.id, activeLocale, {
        name: topCategory.name,
      })
      const categoryName = catTrans.fields.name || topCategory.name

      return {
        kicker: t("upsell.tailoredKicker", { plan: targetPlan.name.toUpperCase() }),
        title: t("upsell.unlimitedCategoryTitle", {
          category: categoryName.toUpperCase(),
          quality: targetPlan.maxVideoQuality,
        }),
        description: t("upsell.categoryUpgradeDesc", {
          category: categoryName,
          plan: targetPlan.name,
        }),
        highlights,
        ctaLabel: t("upsell.upgradeToPlan", { plan: targetPlan.name }),
        ctaHref: `/my-account/subscription?plan=${targetPlan.slug}`,
        backgroundImage: backdropImage,
        targetPlanSlug: targetPlan.slug,
        priceLabel,
        isHighestTier: false,
      }
    }

    // 3. Clean automated catalog upsell for new accounts with no history yet
    return {
      kicker: t("upsell.recommendedKicker", { plan: targetPlan.name.toUpperCase() }),
      title: t("upsell.fullAccessTitle", { plan: targetPlan.name.toUpperCase() }),
      description:
        targetPlan.description ||
        t("upsell.catalogUpgradeDesc", { quality: targetPlan.maxVideoQuality }),
      highlights,
      ctaLabel: t("upsell.joinPlan", { plan: targetPlan.name }),
      ctaHref: `/my-account/subscription?plan=${targetPlan.slug}`,
      backgroundImage: backdropImage,
      targetPlanSlug: targetPlan.slug,
      priceLabel,
      isHighestTier: false,
    }
  } catch (error) {
    console.error("Error computing personalized upsell offer:", error)
    return null
  }
}
