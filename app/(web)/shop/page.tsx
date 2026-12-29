import Link from "next/link"
import { prisma } from "@/lib/prisma"
import { ProductCard, type ProductCardItem } from "@/components/shop/product-card"
import { ShopSectionRenderer } from "@/components/shop/shop-section-renderer"
import { CalendarCampaignBanner } from "@/components/calendar/calendar-campaign-banner"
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
import { getRequestLocale, getTranslations } from "@/lib/i18n/server"
import { formatLocaleNumber } from "@/lib/i18n/format"
import { getCachedTranslationsBatch, pickBatchTranslation } from "@/lib/i18n/content-translation"
import { Prisma } from "@prisma/client"
import {
  SHOP_SECTION_FIELD_SPECS,
  applyShopSectionTranslations,
} from "@/lib/i18n/section-fields"
import { releaseDueProducts } from "@/lib/product-release"
import {
  getProductReleaseDateIso,
  isProductInUpcomingPool,
  isProductNew,
} from "@/lib/product-status"

interface SearchParams {
  page?: string
  sort?: string
}

async function getShopSections() {
  try {
    const sections = await prisma.shopSection.findMany({
      where: { enabled: true },
      orderBy: { order: "asc" },
    })
    return sections
  } catch (error) {
    console.error("Error fetching shop sections:", error)
    return null
  }
}

export default async function TiendaPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>
}) {
  const params = await searchParams
  const page = Number(params.page) || 1
  const pageSize = 12
  const skip = (page - 1) * pageSize

  const sortOption = params.sort || "newest"
  let orderBy: Record<string, string> = { createdAt: "desc" }

  switch (sortOption) {
    case "popular":
      orderBy = { createdAt: "desc" }
      break
    case "price_asc":
      orderBy = { price: "asc" }
      break
    case "price_desc":
      orderBy = { price: "desc" }
      break
    case "newest":
    default:
      orderBy = { createdAt: "desc" }
  }

  await releaseDueProducts()
  const nowMs = Date.now()
  const includeUpcomingOnPage = page === 1 && (sortOption === "newest" || sortOption === "popular")

  const [sections, productsRaw, upcomingDraftsRaw, totalCount, locale, calendarConfig] = await Promise.all([
    getShopSections(),
    prisma.product.findMany({
      where: { status: "ACTIVE" },
      skip,
      take: pageSize,
      orderBy,
      include: {
        performers: {
          include: {
            performer: {
              select: { name: true, slug: true },
            },
          },
        },
        variants: {
          where: { isActive: true },
          select: { stock: true },
        },
        ProductToCategory: {
          include: {
            ShopCategory: {
              select: { id: true, name: true },
            },
          },
          take: 1,
        },
      },
    }),
    includeUpcomingOnPage
      ? prisma.product.findMany({
          where: {
            status: "DRAFT",
            metadata: { not: Prisma.JsonNull },
          },
          orderBy: { createdAt: "desc" },
          include: {
            performers: {
              include: {
                performer: {
                  select: { name: true, slug: true },
                },
              },
            },
            variants: {
              where: { isActive: true },
              select: { stock: true },
            },
            ProductToCategory: {
              include: {
                ShopCategory: {
                  select: { id: true, name: true },
                },
              },
              take: 1,
            },
          },
        })
      : Promise.resolve([]),
    prisma.product.count({ where: { status: "ACTIVE" } }),
    getRequestLocale(),
    getCalendarCampaignConfig(),
  ])

  const calendarActive = isCampaignCurrentlyActive(calendarConfig)
  const visibleProductsRaw = calendarActive
    ? productsRaw
    : productsRaw.filter((p) => !isPdfCalendarProductMetadata(p.metadata))

  const upcomingProductsRaw = upcomingDraftsRaw
    .filter((p) => isProductInUpcomingPool(p, nowMs))
    .sort((a, b) => {
      const aTime = new Date(getProductReleaseDateIso(a) || 0).getTime()
      const bTime = new Date(getProductReleaseDateIso(b) || 0).getTime()
      return aTime - bTime
    })

  const combinedRaw = [...upcomingProductsRaw, ...visibleProductsRaw]
  const categoryIds = Array.from(
    new Set(
      combinedRaw
        .map((p) => p.ProductToCategory[0]?.ShopCategory?.id)
        .filter((id): id is string => Boolean(id))
    )
  )

  const [t, tCommon, productNameCache, categoryNameCache, sectionCache] = await Promise.all([
    getTranslations("shop", locale),
    getTranslations("common", locale),
    getCachedTranslationsBatch("PRODUCT", combinedRaw.map((p) => p.id), locale, ["name"]),
    categoryIds.length > 0
      ? getCachedTranslationsBatch("SHOP_CATEGORY", categoryIds, locale, ["name"])
      : Promise.resolve(new Map()),
    sections && sections.length > 0
      ? getCachedTranslationsBatch(
          "SHOP_SECTION",
          sections.map((s) => s.id),
          locale,
          Object.keys(SHOP_SECTION_FIELD_SPECS)
        )
      : Promise.resolve(new Map()),
  ])

  const localizedSections = sections
    ? sections.map((section) =>
        applyShopSectionTranslations(section, sectionCache.get(section.id), locale)
      )
    : null

  const productCards: ProductCardItem[] = combinedRaw.map((p) => {
    const effectiveStock = p.productType === "VARIABLE"
      ? p.variants.reduce((sum, v) => sum + v.stock, 0)
      : p.stock
    const comingSoon = isProductInUpcomingPool(p, nowMs)
    const firstCat = p.ProductToCategory[0]?.ShopCategory
    const calendarStudioUrl = calendarActive
      ? buildCalendarStudioUrlFromMeta(p.metadata)
      : null
    const calendarCardMeta = calendarStudioUrl
      ? extractCalendarCardMetaFromProductMeta(p.metadata, calendarConfig.year)
      : null

    return {
      id: p.id,
      slug: p.slug,
      name: pickBatchTranslation(productNameCache, p.id, "name", p.name),
      price: Number(p.price),
      compareAtPrice: p.compareAtPrice ? Number(p.compareAtPrice) : null,
      images: p.images,
      stock: effectiveStock,
      trackInventory: p.trackInventory,
      productType: p.productType,
      performers: p.performers.map((pp) => pp.performer),
      createdAt: p.createdAt?.toISOString(),
      comingSoon,
      releaseDate: getProductReleaseDateIso(p),
      isNew: !comingSoon && isProductNew(p, nowMs),
      category: firstCat
        ? pickBatchTranslation(categoryNameCache, firstCat.id, "name", firstCat.name)
        : null,
      calendarStudioUrl,
      calendarBadgeLabel: calendarStudioUrl
        ? `PDF ${calendarCardMeta?.year ?? calendarConfig.year}`
        : null,
      calendarYear: calendarCardMeta?.year ?? null,
      calendarMode: calendarCardMeta?.mode ?? null,
    }
  })

  // Guarantee an active Calendar product card in /shop whenever the campaign is active
  let injectedCalendarCard = false
  if (calendarActive && page === 1 && !productCards.some((card) => Boolean(card.calendarStudioUrl))) {
    const activeCalendarCard = await getActiveCalendarShopCard(calendarConfig)
    if (activeCalendarCard) {
      productCards.unshift(activeCalendarCard)
      injectedCalendarCard = true
    }
  }

  const displayTotalCount = injectedCalendarCard ? totalCount + 1 : totalCount
  const totalPages = Math.ceil(totalCount / pageSize)

  const buildUrl = (newPage: number) => {
    const urlParams = new URLSearchParams()
    urlParams.set("page", newPage.toString())
    if (sortOption !== "newest") urlParams.set("sort", sortOption)
    return `/tienda?${urlParams.toString()}`
  }

  const buildSortUrl = (sort: string) => {
    const urlParams = new URLSearchParams()
    urlParams.set("sort", sort)
    urlParams.set("page", "1")
    return `/tienda?${urlParams.toString()}`
  }

  // Separate sections: before PRODUCTS_GRID and after
  const sectionsBefore: NonNullable<typeof localizedSections> = []
  const sectionsAfter: NonNullable<typeof localizedSections> = []
  let foundProductsGrid = false

  if (localizedSections && localizedSections.length > 0) {
    for (const section of localizedSections) {
      if (section.type === "PRODUCTS_GRID") {
        foundProductsGrid = true
        continue // We render our own products grid with pagination
      }
      if (foundProductsGrid) {
        sectionsAfter.push(section)
      } else {
        sectionsBefore.push(section)
      }
    }
  }

  const hasSections = Boolean(localizedSections && localizedSections.length > 0)

  return (
    <main className="flex-1 flex flex-col">
      <CalendarCampaignBanner surface="shop" />
      {/* Sections BEFORE products grid */}
      {hasSections && sectionsBefore.map((section) => (
        <ShopSectionRenderer
          key={section.id}
          locale={locale}
          section={{
            ...section,
            config: section.config as Record<string, unknown> | null,
          }}
        />
      ))}

      {/* Products Section - always rendered with full pagination */}
      <section className="py-16" id="productos">
        <div className="max-w-7xl mx-auto px-6">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
            <div>
              <h2
                className="text-3xl md:text-4xl font-bold mb-2"
                style={{ color: "var(--text-primary, #000)", fontFamily: "var(--global-font)" }}
              >
                {t("allProducts")}
              </h2>
              <p
                className="text-sm"
                style={{ color: "var(--text-muted, #6b7280)", fontFamily: "var(--global-font)" }}
              >
                {t("showingRange", {
                  start: displayTotalCount > 0 ? skip + 1 : 0,
                  end: Math.min(skip + Math.max(pageSize, productCards.length), displayTotalCount),
                  total: formatLocaleNumber(displayTotalCount, locale),
                })}
              </p>
            </div>

            <div className="flex items-center gap-3">
              <span
                className="text-sm"
                style={{ color: "var(--text-muted, #6b7280)" }}
              >
                {tCommon("sortBy")}:
              </span>
              <div className="flex gap-2 flex-wrap">
                {[
                  { value: "newest", label: tCommon("newest") },
                  { value: "popular", label: tCommon("popular") },
                  { value: "price_asc", label: tCommon("priceUp") },
                  { value: "price_desc", label: tCommon("priceDown") },
                ].map((option) => (
                  <Link
                    key={option.value}
                    href={buildSortUrl(option.value)}
                    className="text-sm px-4 py-2 transition-all font-medium"
                    style={{
                      color: sortOption === option.value ? "#fff" : "var(--text-primary, #000)",
                      fontFamily: "var(--global-font)",
                      backgroundColor: sortOption === option.value
                        ? "var(--brand-color, #E03E54)"
                        : "var(--surface-bg, #f3f4f6)",
                    }}
                  >
                    {option.label}
                  </Link>
                ))}
              </div>
            </div>
          </div>

          {productCards.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
              {productCards.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          ) : (
            <div className="text-center py-20">
              <p
                className="text-lg"
                style={{ color: "var(--text-muted, #6b7280)" }}
              >
                {t("noProducts")}
              </p>
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex justify-center items-center gap-2 mt-12">
              {page > 1 && (
                <Link
                  href={buildUrl(page - 1)}
                  className="px-5 py-2.5 text-sm font-medium hover:opacity-90 transition-colors"
                  style={{
                    backgroundColor: "var(--surface-bg, #f3f4f6)",
                    color: "var(--text-primary, #000)",
                    fontFamily: "var(--global-font)",
                  }}
                >
                  {tCommon("previous")}
                </Link>
              )}

              <div className="flex gap-1">
                {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                  let pageNum: number
                  if (totalPages <= 5) {
                    pageNum = i + 1
                  } else if (page <= 3) {
                    pageNum = i + 1
                  } else if (page >= totalPages - 2) {
                    pageNum = totalPages - 4 + i
                  } else {
                    pageNum = page - 2 + i
                  }

                  return (
                    <Link
                      key={pageNum}
                      href={buildUrl(pageNum)}
                      className="w-10 h-10 flex items-center justify-center text-sm transition-colors font-medium"
                      style={{
                        fontFamily: "var(--global-font)",
                        color: page === pageNum ? "#fff" : "var(--text-primary, #000)",
                        backgroundColor: page === pageNum
                          ? "var(--brand-color, #E03E54)"
                          : "var(--surface-bg, #f3f4f6)",
                      }}
                    >
                      {pageNum}
                    </Link>
                  )
                })}
              </div>

              {page < totalPages && (
                <Link
                  href={buildUrl(page + 1)}
                  className="px-5 py-2.5 text-sm font-medium hover:opacity-90 transition-colors"
                  style={{
                    backgroundColor: "var(--surface-bg, #f3f4f6)",
                    color: "var(--text-primary, #000)",
                    fontFamily: "var(--global-font)",
                  }}
                >
                  {tCommon("next")}
                </Link>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Sections AFTER products grid */}
      {hasSections && sectionsAfter.map((section) => (
        <ShopSectionRenderer
          key={section.id}
          locale={locale}
          section={{
            ...section,
            config: section.config as Record<string, unknown> | null,
          }}
        />
      ))}
    </main>
  )
}
