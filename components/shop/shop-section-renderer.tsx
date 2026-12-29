import { Prisma, ShopSectionType } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { releaseDueProducts } from "@/lib/product-release"
import {
  getProductReleaseDateIso,
  isProductInUpcomingPool,
  isProductNew,
} from "@/lib/product-status"
import { ShopHero } from "./shop-hero"
import { ShopTrustIcons } from "./shop-trust-icons"
import { ShopFeaturedCollections } from "./shop-featured-collections"
import { ShopReviews } from "./shop-reviews"
import { ShopFaq } from "./shop-faq"
import { ProductCard, type ProductCardItem } from "./product-card"
import { CmsContent } from "@/components/cms-content"
import {
  extractCalendarCardMetaFromProductMeta,
  isCampaignCurrentlyActive,
} from "@/lib/calendar-config"
import {
  buildCalendarStudioUrlFromMeta,
  getActiveCalendarShopCard,
  getCalendarCampaignConfig,
  isPdfCalendarProductMetadata,
} from "@/lib/calendar-server"
import Link from "next/link"
import Image from "next/image"
import { ArrowRight } from "lucide-react"
import { BannerKicker } from "@/components/banner-kicker"
import { sanitizeBannerUrl } from "@/lib/banner-utils"
import type { AppLocale } from "@/lib/i18n/config"
import { getRequestLocale, getTranslations } from "@/lib/i18n/server"
import {
  getCachedTranslations,
  getCachedTranslationsBatch,
  pickBatchTranslation,
} from "@/lib/i18n/content-translation"

interface ShopSection {
  id: string
  type: ShopSectionType
  title: string | null
  enabled: boolean
  order: number
  config: Record<string, unknown> | null
}

interface ShopSectionRendererProps {
  section: ShopSection
  locale?: AppLocale
}

export async function ShopSectionRenderer({ section, locale }: ShopSectionRendererProps) {
  if (!section.enabled) return null
  const activeLocale = locale ?? (await getRequestLocale())
  const t = await getTranslations("shop", activeLocale)
  const config = section.config || {}

  switch (section.type) {
    case "HERO": {
      return (
        <ShopHeroSection config={config} title={section.title} defaultTitle={t("discoverOurShop")} />
      )
    }

    case "TRUST_ICONS": {
      const items = (config.items as Array<{ icon: string; label: string }>) || []
      return (
        <ShopTrustIcons enabled={true} items={items} />
      )
    }

    case "FEATURED_COLLECTIONS": {
      const categoryIds = (config.categoryIds as string[]) || []
      let categoriesRaw: Array<{ id: string; name: string; slug: string; imageUrl: string | null; description: string | null }> = []

      if (categoryIds.length > 0) {
        categoriesRaw = await prisma.shopCategory.findMany({
          where: { id: { in: categoryIds } },
          select: { id: true, name: true, slug: true, imageUrl: true, description: true },
        })
      } else {
        categoriesRaw = await prisma.shopCategory.findMany({
          where: { parentId: null, imageUrl: { not: null } },
          orderBy: { order: "asc" },
          take: 4,
          select: { id: true, name: true, slug: true, imageUrl: true, description: true },
        })
      }

      const categoryCache = await getCachedTranslationsBatch(
        "SHOP_CATEGORY",
        categoriesRaw.map((c) => c.id),
        activeLocale,
        ["name", "description"]
      )
      const categories = categoriesRaw.map((cat) => ({
        ...cat,
        name: pickBatchTranslation(categoryCache, cat.id, "name", cat.name),
        description: pickBatchTranslation(categoryCache, cat.id, "description", cat.description),
      }))

      return (
        <ShopFeaturedCollections
          enabled={true}
          title={section.title || t("featuredCollections")}
          subtitle={(config.subtitle as string) || ""}
          categories={categories}
          viewCollectionLabel={t("viewCollection")}
        />
      )
    }

    case "PRODUCTS_GRID": {
      return (
        <ProductsGridSection
          config={config}
          title={section.title}
          locale={activeLocale}
          noProductsLabel={t("noProductsAvailable")}
          viewAllLabel={t("viewAllProducts")}
        />
      )
    }

    case "REVIEWS": {
      const items = (config.items as Array<{ name: string; rating: number; text: string }>) || []
      return (
        <ShopReviews
          enabled={true}
          title={section.title || t("whatCustomersSay")}
          items={items}
        />
      )
    }

    case "FAQ": {
      const items = (config.items as Array<{ question: string; answer: string }>) || []
      return (
        <ShopFaq
          enabled={true}
          title={section.title || t("faqTitle")}
          items={items}
          bgColor={(config.bgColor as string) || undefined}
          titleColor={(config.titleColor as string) || undefined}
        />
      )
    }

    case "CTA_BANNER": {
      return <CtaBannerSection config={config} />
    }

    case "VIDEO_GRID": {
      return <VideoGridSection config={config} title={section.title} locale={activeLocale} />
    }

    case "MODEL_PICKS": {
      return (
        <ModelPicksSection
          config={config}
          title={section.title}
          locale={activeLocale}
          shopHerPickLabel={t("shopHerPick")}
        />
      )
    }

    case "PRODUCT_VIDEOS": {
      return (
        <ProductVideosSection
          config={config}
          title={section.title}
          locale={activeLocale}
          featuredProductLabel={t("featuredProduct")}
        />
      )
    }

    case "PAGE": {
      const pageId = config.pageId as string
      if (!pageId) return null
      const page = await prisma.page.findUnique({
        where: { id: pageId, status: "PUBLISHED" },
        select: { id: true, title: true, content: true },
      })
      if (!page) return null
      const pageTrans = await getCachedTranslations("PAGE", page.id, activeLocale, {
        title: page.title,
        content: page.content,
      })
      return (
        <section className="py-16">
          <div className="max-w-7xl mx-auto px-6">
            {(section.title || pageTrans.fields.title) && (
              <h2
                className="text-3xl md:text-4xl font-bold mb-8"
                style={{ color: "var(--text-primary, #000)" }}
              >
                {section.title || pageTrans.fields.title}
              </h2>
            )}
            <CmsContent content={pageTrans.fields.content || page.content} />
          </div>
        </section>
      )
    }

    default:
      return null
  }
}

// HERO with video/image support
function ShopHeroSection({
  config,
  title,
  defaultTitle,
}: {
  config: Record<string, unknown>
  title: string | null
  defaultTitle: string
}) {
  const videoUrl = config.videoUrl as string | undefined
  const backgroundImage = config.backgroundImage as string | undefined
  const badgeText = (config.badgeText as string) || ""
  const heroTitle = (config.title as string) || title || defaultTitle
  const subtitle = (config.subtitle as string) || ""
  const ctaPrimaryText = (config.ctaPrimaryText as string) || ""
  const ctaPrimaryUrl = (config.ctaPrimaryUrl as string) || "/shop#productos"
  const ctaSecondaryText = (config.ctaSecondaryText as string) || ""
  const ctaSecondaryUrl = (config.ctaSecondaryUrl as string) || ""
  const linkUrl = config.linkUrl as string | undefined

  const safePrimaryUrl = sanitizeBannerUrl(ctaPrimaryUrl) || "/shop#productos"
  const safeSecondaryUrl = sanitizeBannerUrl(ctaSecondaryUrl)
  const safeLinkUrl = sanitizeBannerUrl(linkUrl)

  const content = (
    <section className="relative w-full overflow-hidden bg-black" style={{ minHeight: "500px" }}>
      {/* Video background */}
      {videoUrl ? (
        <video
          autoPlay
          muted
          loop
          playsInline
          className="absolute inset-0 w-full h-full object-cover"
        >
          <source src={videoUrl} type="video/mp4" />
        </video>
      ) : backgroundImage ? (
        <div
          className="absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url(${backgroundImage})` }}
        />
      ) : (
        <div
          className="absolute inset-0"
          style={{ background: `linear-gradient(135deg, var(--brand-color, #E03E54) 0%, #000 100%)` }}
        />
      )}
      <div className="absolute inset-0 bg-black/50" />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-black/35 pointer-events-none"
      />
      <div className="relative z-10 max-w-7xl mx-auto px-6 sm:px-10 py-24 md:py-32 flex items-center min-h-[500px]">
        <div className="max-w-3xl">
          {badgeText && (
            <BannerKicker text={badgeText} align="left" className="mb-4" />
          )}
          <h1
            className="font-black uppercase tracking-[-0.02em] leading-[1.03] text-white [text-wrap:balance] drop-shadow-[0_6px_26px_rgba(0,0,0,0.6)]"
            style={{
              fontSize: "clamp(2.35rem, 6vw, 4.5rem)",
              fontFamily: "var(--global-font, var(--font-montserrat, Montserrat, sans-serif))",
            }}
          >
            {heroTitle}
          </h1>
          {subtitle && (
            <p className="mt-4 text-sm sm:text-base md:text-lg font-medium tracking-[0.03em] text-white/85 max-w-2xl leading-relaxed">
              {subtitle}
            </p>
          )}
          {(ctaPrimaryText || ctaSecondaryText) && (
            <div className="mt-8 flex flex-wrap gap-4">
              {ctaPrimaryText && (
                <Link
                  href={safePrimaryUrl}
                  className="inline-flex items-center gap-2.5 px-9 py-4 text-white font-extrabold text-xs sm:text-sm uppercase tracking-[0.2em] transition-opacity hover:opacity-90"
                  style={{ backgroundColor: "var(--brand-color, #E03E54)" }}
                >
                  <span>{ctaPrimaryText}</span>
                  <ArrowRight className="size-4" />
                </Link>
              )}
              {ctaSecondaryText && safeSecondaryUrl && (
                <Link
                  href={safeSecondaryUrl}
                  className="inline-flex items-center px-9 py-4 text-white font-extrabold text-xs sm:text-sm uppercase tracking-[0.2em] border border-white/40 transition-colors hover:bg-white/10"
                >
                  {ctaSecondaryText}
                </Link>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  )

  if (safeLinkUrl) {
    return <Link href={safeLinkUrl}>{content}</Link>
  }
  return content
}

// Products Grid with real data
async function ProductsGridSection({
  config,
  title,
  locale,
  noProductsLabel,
  viewAllLabel,
}: {
  config: Record<string, unknown>
  title: string | null
  locale: AppLocale
  noProductsLabel: string
  viewAllLabel: string
}) {
  const sort = (config.sort as string) || "newest"
  const limit = (config.limit as number) || 8
  const columns = (config.columns as number) || 4
  const showPagination = (config.showPagination as boolean) ?? true

  let orderBy: Record<string, string> = { createdAt: "desc" }
  switch (sort) {
    case "price_asc": orderBy = { price: "asc" }; break
    case "price_desc": orderBy = { price: "desc" }; break
    default: orderBy = { createdAt: "desc" }
  }

  await releaseDueProducts()
  const nowMs = Date.now()
  const includeUpcoming = sort === "newest" || sort === "popular"

  const [activeProducts, upcomingDrafts, calendarConfig] = await Promise.all([
    prisma.product.findMany({
      where: { status: "ACTIVE" },
      take: limit,
      orderBy,
      include: {
        performers: {
          include: {
            performer: { select: { name: true, slug: true } },
          },
        },
        variants: {
          where: { isActive: true },
          select: { stock: true },
        },
        ProductToCategory: {
          include: {
            ShopCategory: { select: { id: true, name: true } },
          },
          take: 1,
        },
      },
    }),
    includeUpcoming
      ? prisma.product.findMany({
          where: {
            status: "DRAFT",
            metadata: { not: Prisma.JsonNull },
          },
          orderBy: { createdAt: "desc" },
          include: {
            performers: {
              include: {
                performer: { select: { name: true, slug: true } },
              },
            },
            variants: {
              where: { isActive: true },
              select: { stock: true },
            },
            ProductToCategory: {
              include: {
                ShopCategory: { select: { id: true, name: true } },
              },
              take: 1,
            },
          },
        })
      : Promise.resolve([]),
    getCalendarCampaignConfig(),
  ])

  const calendarActive = isCampaignCurrentlyActive(calendarConfig)
  const visibleActiveProducts = calendarActive
    ? activeProducts
    : activeProducts.filter((p) => !isPdfCalendarProductMetadata(p.metadata))

  const upcomingProducts = upcomingDrafts
    .filter((p) => isProductInUpcomingPool(p, nowMs))
    .sort((a, b) => {
      const aTime = new Date(getProductReleaseDateIso(a) || 0).getTime()
      const bTime = new Date(getProductReleaseDateIso(b) || 0).getTime()
      return aTime - bTime
    })

  const products = [...upcomingProducts, ...visibleActiveProducts].slice(0, limit)
  const categoryIds = Array.from(
    new Set(
      products
        .map((p) => p.ProductToCategory[0]?.ShopCategory?.id)
        .filter((id): id is string => Boolean(id))
    )
  )

  const [productCache, categoryCache] = await Promise.all([
    getCachedTranslationsBatch(
      "PRODUCT",
      products.map((p) => p.id),
      locale,
      ["name"]
    ),
    categoryIds.length > 0
      ? getCachedTranslationsBatch("SHOP_CATEGORY", categoryIds, locale, ["name"])
      : Promise.resolve(new Map()),
  ])

  const productCards: ProductCardItem[] = products.map((product) => {
    const effectiveStock = product.productType === "VARIABLE"
      ? product.variants.reduce((sum, v) => sum + v.stock, 0)
      : product.stock
    const comingSoon = isProductInUpcomingPool(product, nowMs)
    const firstCat = product.ProductToCategory[0]?.ShopCategory
    const calendarStudioUrl = calendarActive
      ? buildCalendarStudioUrlFromMeta(product.metadata)
      : null
    const calendarCardMeta = calendarStudioUrl
      ? extractCalendarCardMetaFromProductMeta(product.metadata, calendarConfig.year)
      : null

    return {
      id: product.id,
      slug: product.slug,
      name: pickBatchTranslation(productCache, product.id, "name", product.name),
      price: Number(product.price),
      compareAtPrice: product.compareAtPrice ? Number(product.compareAtPrice) : null,
      images: product.images,
      stock: effectiveStock,
      trackInventory: product.trackInventory,
      productType: product.productType,
      performers: product.performers.map((pp) => pp.performer),
      createdAt: product.createdAt?.toISOString(),
      comingSoon,
      releaseDate: getProductReleaseDateIso(product),
      isNew: !comingSoon && isProductNew(product, nowMs),
      category: firstCat
        ? pickBatchTranslation(categoryCache, firstCat.id, "name", firstCat.name)
        : null,
      calendarStudioUrl,
      calendarBadgeLabel: calendarStudioUrl
        ? `PDF ${calendarCardMeta?.year ?? calendarConfig.year}`
        : null,
      calendarYear: calendarCardMeta?.year ?? null,
      calendarMode: calendarCardMeta?.mode ?? null,
    }
  })

  if (calendarActive && !productCards.some((card) => Boolean(card.calendarStudioUrl))) {
    const activeCalendarCard = await getActiveCalendarShopCard(calendarConfig)
    if (activeCalendarCard) {
      productCards.unshift(activeCalendarCard)
      if (productCards.length > limit) {
        productCards.pop()
      }
    }
  }

  const colsClass = columns === 2
    ? "grid-cols-1 md:grid-cols-2"
    : columns === 3
      ? "grid-cols-1 md:grid-cols-2 lg:grid-cols-3"
      : "grid-cols-1 md:grid-cols-2 lg:grid-cols-4"

  return (
    <section className="py-16" id="productos">
      <div className="max-w-7xl mx-auto px-6">
        {title && (
          <div className="mb-8">
            <h2
              className="text-3xl md:text-4xl font-bold"
              style={{ color: "var(--text-primary, #000)" }}
            >
              {title}
            </h2>
          </div>
        )}
        {productCards.length > 0 ? (
          <div className={`grid ${colsClass} gap-8`}>
            {productCards.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <div className="text-center py-12">
            <p style={{ color: "var(--text-muted)" }}>{noProductsLabel}</p>
          </div>
        )}

        {showPagination && (
          <div className="text-center mt-12">
            <Link
              href="/shop?page=1"
              className="inline-flex items-center px-8 py-3 font-bold text-white transition-opacity hover:opacity-90"
              style={{ backgroundColor: "var(--brand-color, #E03E54)" }}
            >
              {viewAllLabel}
            </Link>
          </div>
        )}
      </div>
    </section>
  )
}

// CTA Banner
function CtaBannerSection({ config }: { config: Record<string, unknown> }) {
  const videoUrl = config.videoUrl as string | undefined
  const backgroundImage = config.backgroundImage as string | undefined
  const kicker = (config.kicker as string) || (config.badgeText as string) || ""
  const bannerTitle = (config.bannerTitle as string) || ""
  const description = (config.bannerDescription as string) || ""
  const buttonText = (config.buttonText as string) || ""
  const buttonUrl = sanitizeBannerUrl(config.buttonUrl as string | undefined) || "#"

  return (
    <section className="relative overflow-hidden py-24 bg-black" style={{ minHeight: "360px" }}>
      {videoUrl ? (
        <video autoPlay muted loop playsInline className="absolute inset-0 w-full h-full object-cover">
          <source src={videoUrl} type="video/mp4" />
        </video>
      ) : backgroundImage ? (
        <div className="absolute inset-0">
          <Image src={backgroundImage} alt="" fill className="object-cover" referrerPolicy="no-referrer" />
        </div>
      ) : (
        <div className="absolute inset-0 bg-black" />
      )}
      <div className="absolute inset-0 bg-black/55" />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-black/35 pointer-events-none"
      />
      <div className="relative z-10 max-w-5xl mx-auto px-6 sm:px-10 text-center flex flex-col items-center">
        {kicker && <BannerKicker text={kicker} align="center" className="mb-4" />}
        {bannerTitle && (
          <h2
            className="font-black uppercase tracking-[-0.02em] leading-[1.03] text-white [text-wrap:balance] drop-shadow-[0_6px_26px_rgba(0,0,0,0.65)]"
            style={{
              fontSize: "clamp(2.1rem, 5.4vw, 4rem)",
              fontFamily: "var(--global-font, var(--font-montserrat, Montserrat, sans-serif))",
            }}
          >
            {bannerTitle}
          </h2>
        )}
        {description && (
          <p className="mt-4 text-sm sm:text-base md:text-lg font-medium tracking-[0.03em] text-white/85 max-w-2xl mx-auto leading-relaxed">
            {description}
          </p>
        )}
        {buttonText && (
          <Link
            href={buttonUrl}
            className="mt-8 inline-flex items-center gap-2.5 px-9 py-4 font-extrabold text-white text-xs sm:text-sm uppercase tracking-[0.2em] transition-opacity hover:opacity-90"
            style={{ backgroundColor: "var(--brand-color, #E03E54)" }}
          >
            <span>{buttonText}</span>
            <ArrowRight className="size-4" />
          </Link>
        )}
      </div>
    </section>
  )
}

// Video Grid - simplified version
async function VideoGridSection({
  config,
  title,
  locale,
}: {
  config: Record<string, unknown>
  title: string | null
  locale: AppLocale
}) {
  const limit = (config.limit as number) || 4

  const videosRaw = await prisma.video.findMany({
    where: { status: "PUBLISHED" },
    take: limit,
    orderBy: [{ releaseDate: "desc" }, { publishedAt: { sort: "desc", nulls: "last" } }],
    select: {
      id: true,
      slug: true,
      title: true,
      thumbnailUrl: true,
    },
  })

  if (videosRaw.length === 0) return null

  const videoCache = await getCachedTranslationsBatch(
    "VIDEO",
    videosRaw.map((v) => v.id),
    locale,
    ["title"]
  )
  const videos = videosRaw.map((v) => ({
    ...v,
    title: pickBatchTranslation(videoCache, v.id, "title", v.title),
  }))

  return (
    <section className="py-16">
      <div className="max-w-7xl mx-auto px-6">
        {title && (
          <h2
            className="text-2xl md:text-3xl font-bold mb-8"
            style={{ color: "var(--text-primary, #000)" }}
          >
            {title}
          </h2>
        )}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
          {videos.map((video) => (
            <Link key={video.id} href={`/videos/${video.slug}`} className="group">
              <div className="relative aspect-video overflow-hidden mb-3" style={{ backgroundColor: "var(--surface-bg, #f3f4f6)" }}>
                {video.thumbnailUrl && (
                  <Image
                    src={video.thumbnailUrl}
                    alt={video.title}
                    fill
                    className="object-cover group-hover:scale-105 transition-transform duration-300"
                    sizes="250px"
                  />
                )}
                <div className="absolute inset-0 bg-black/20 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                  <div className="w-12 h-12 bg-white/90 flex items-center justify-center">
                    <div className="w-0 h-0 ml-1" style={{ borderTop: "8px solid transparent", borderBottom: "8px solid transparent", borderLeft: "14px solid var(--brand-color, #E03E54)" }} />
                  </div>
                </div>
              </div>
              <p className="text-sm font-medium line-clamp-1" style={{ color: "var(--text-primary, #000)" }}>
                {video.title}
              </p>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}

// Model Picks — performers recommending products (fetches from DB)
async function ModelPicksSection({
  config,
  title,
  locale,
  shopHerPickLabel,
}: {
  config: Record<string, unknown>
  title: string | null
  locale: AppLocale
  shopHerPickLabel: string
}) {
  const subtitle = (config.subtitle as string) || ""
  const items = (config.items as Array<{
    performerId: string
    productId: string
    badge: string
    quote: string
    rating: number
  }>) || []

  if (items.length === 0) return null

  // Fetch all referenced performers and products in bulk
  const performerIds = items.map(i => i.performerId).filter(Boolean)
  const productIds = items.map(i => i.productId).filter(Boolean)

  const [performersData, productsData, productCache] = await Promise.all([
    performerIds.length > 0
      ? prisma.performer.findMany({
          where: { id: { in: performerIds } },
          select: { id: true, name: true, slug: true, profileImage: true },
        })
      : [],
    productIds.length > 0
      ? prisma.product.findMany({
          where: { id: { in: productIds } },
          select: { id: true, name: true, slug: true, images: true, price: true },
        })
      : [],
    productIds.length > 0
      ? getCachedTranslationsBatch("PRODUCT", productIds, locale, ["name"])
      : Promise.resolve(new Map()),
  ])

  const performerMap = new Map(performersData.map(p => [p.id, p]))
  const productMap = new Map(productsData.map(p => [p.id, p]))

  // Filter out items with missing performer or product
  const validItems = items.filter(item => performerMap.has(item.performerId) && productMap.has(item.productId))
  if (validItems.length === 0) return null

  return (
    <section className="py-20" style={{ backgroundColor: "var(--surface-bg, #f9fafb)" }}>
      <div className="max-w-7xl mx-auto px-6">
        <div className="text-center mb-12">
          {title && (
            <h2 className="text-3xl md:text-4xl font-bold mb-4" style={{ color: "var(--text-primary, #000)" }}>
              {title}
            </h2>
          )}
          {subtitle && (
            <p className="text-lg" style={{ color: "var(--text-muted, #6b7280)" }}>{subtitle}</p>
          )}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {validItems.map((item, i) => {
            const performer = performerMap.get(item.performerId)!
            const product = productMap.get(item.productId)!
            const translatedProductName = pickBatchTranslation(
              productCache,
              product.id,
              "name",
              product.name
            )
            const productImage = product.images[0] || ""
            const productPrice = Number(product.price)

            return (
              <div
                key={i}
                className="p-8 border shadow-lg hover:shadow-xl transition-shadow"
                style={{ backgroundColor: "var(--card-bg, #fff)", borderColor: "var(--border-color, #e5e7eb)" }}
              >
                <div className="flex gap-6 mb-6">
                  {performer.profileImage && (
                    <Image
                      src={performer.profileImage}
                      alt={performer.name}
                      width={96}
                      height={96}
                      className="w-24 h-24 object-cover ring-4"
                      style={{ "--tw-ring-color": "var(--brand-color, #E03E54)" } as React.CSSProperties}
                    />
                  )}
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      <h3 className="text-xl font-bold" style={{ color: "var(--text-primary, #000)" }}>
                        {performer.name}
                      </h3>
                      {item.badge && (
                        <span
                          className="text-xs px-3 py-1 font-bold text-white"
                          style={{ backgroundColor: "var(--brand-color, #E03E54)" }}
                        >
                          {item.badge}
                        </span>
                      )}
                    </div>
                    {item.quote && (
                      <p className="italic mb-4" style={{ color: "var(--text-muted, #6b7280)" }}>
                        &ldquo;{item.quote}&rdquo;
                      </p>
                    )}
                    <div className="flex items-center gap-2">
                      <div className="flex gap-0.5">
                        {[...Array(item.rating || 5)].map((_, j) => (
                          <svg key={j} className="w-4 h-4 fill-yellow-400 text-yellow-400" viewBox="0 0 20 20">
                            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                          </svg>
                        ))}
                      </div>
                      <span className="text-sm" style={{ color: "var(--text-muted, #6b7280)" }}>
                        {item.rating || 5}.0
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex gap-4 items-center">
                  {productImage && (
                    <Image
                      src={productImage}
                      alt={translatedProductName}
                      width={128}
                      height={128}
                      className="w-32 h-32 object-cover"
                    />
                  )}
                  <div className="flex-1">
                    <h4 className="font-bold text-lg mb-2" style={{ color: "var(--text-primary, #000)" }}>
                      {translatedProductName}
                    </h4>
                    <p className="font-bold text-2xl mb-3" style={{ color: "var(--brand-color, #E03E54)" }}>
                      {productPrice.toFixed(2)}&euro;
                    </p>
                    <Link
                      href={`/tienda/${product.slug}`}
                      className="inline-flex items-center justify-center w-full px-6 py-3 font-bold text-white transition-opacity hover:opacity-90"
                      style={{ backgroundColor: "var(--brand-color, #E03E54)" }}
                    >
                      {shopHerPickLabel}
                    </Link>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}

// Product Videos — pinned videos first, then fill with latest
async function ProductVideosSection({
  config,
  title,
  locale,
  featuredProductLabel,
}: {
  config: Record<string, unknown>
  title: string | null
  locale: AppLocale
  featuredProductLabel: string
}) {
  const subtitle = (config.subtitle as string) || ""
  const limit = (config.limit as number) || 4
  const pinnedIds = (config.pinnedVideoIds as string[]) || []

  const videoSelect = {
    id: true,
    slug: true,
    title: true,
    thumbnailUrl: true,
    performers: {
      include: { performer: { select: { name: true } } },
      take: 1,
    },
  } as const

  // Fetch pinned videos first
  let pinned: Array<{ id: string; slug: string; title: string; thumbnailUrl: string | null; performers: Array<{ performer: { name: string } }> }> = []
  if (pinnedIds.length > 0) {
    pinned = await prisma.video.findMany({
      where: { id: { in: pinnedIds }, status: "PUBLISHED" },
      select: videoSelect,
    })
    // Preserve pin order
    pinned = pinnedIds
      .map(id => pinned.find(v => v.id === id))
      .filter((v): v is NonNullable<typeof v> => v != null)
  }

  // Fill remaining slots with latest (excluding pinned)
  const remaining = limit - pinned.length
  let latest: typeof pinned = []
  if (remaining > 0) {
    latest = await prisma.video.findMany({
      where: {
        status: "PUBLISHED",
        ...(pinnedIds.length > 0 ? { id: { notIn: pinnedIds } } : {}),
      },
      take: remaining,
      orderBy: [{ releaseDate: "desc" }, { publishedAt: { sort: "desc", nulls: "last" } }],
      select: videoSelect,
    })
  }

  const videosRaw = [...pinned, ...latest]
  if (videosRaw.length === 0) return null

  const videoCache = await getCachedTranslationsBatch(
    "VIDEO",
    videosRaw.map((v) => v.id),
    locale,
    ["title"]
  )
  const videos = videosRaw.map((v) => ({
    ...v,
    title: pickBatchTranslation(videoCache, v.id, "title", v.title),
  }))

  return (
    <section className="py-20">
      <div className="max-w-7xl mx-auto px-6">
        <div className="text-center mb-12">
          {title && (
            <h2 className="text-3xl md:text-4xl font-bold mb-4" style={{ color: "var(--text-primary, #000)" }}>
              {title}
            </h2>
          )}
          {subtitle && (
            <p className="text-lg" style={{ color: "var(--text-muted, #6b7280)" }}>{subtitle}</p>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {videos.map((video) => (
            <Link key={video.id} href={`/videos/${video.slug}`} className="group">
              <div className="relative overflow-hidden mb-4">
                <div className="aspect-video" style={{ backgroundColor: "var(--surface-bg, #f3f4f6)" }}>
                  {video.thumbnailUrl && (
                    <Image
                      src={video.thumbnailUrl}
                      alt={video.title}
                      fill
                      className="object-cover group-hover:scale-110 transition-transform duration-500"
                      sizes="300px"
                    />
                  )}
                </div>
                <div className="absolute inset-0 bg-black/40 group-hover:bg-black/60 transition-colors" />
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="bg-white/90 group-hover:bg-[var(--brand-color,#E03E54)] w-16 h-16 flex items-center justify-center transition-colors">
                    <div className="w-0 h-0 ml-1" style={{ borderTop: "8px solid transparent", borderBottom: "8px solid transparent", borderLeft: "14px solid var(--brand-color, #E03E54)" }} />
                  </div>
                </div>
                <div
                  className="absolute top-3 left-3 text-white text-xs px-3 py-1.5 font-bold"
                  style={{ backgroundColor: "var(--brand-color, #E03E54)" }}
                >
                  {featuredProductLabel}
                </div>
              </div>
              <div className="px-2">
                <p className="font-bold mb-1" style={{ color: "var(--text-primary, #000)" }}>
                  {video.performers[0]?.performer.name || video.title}
                </p>
                <p className="text-sm mb-2" style={{ color: "var(--text-muted, #6b7280)" }}>
                  {video.title}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  )
}
