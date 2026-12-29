"use client"

import * as React from "react"
import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Calendar, ShoppingCart } from "lucide-react"
import { AddToCartButton } from "@/components/cart/add-to-cart-button"
import { StarRating } from "@/components/shop/star-rating"
import { ProductComingSoonCard } from "@/components/shop/product-coming-soon-card"
import { useLocale, useTranslations } from "@/components/locale-provider"
import { isDefaultSpanishCampaignTitle } from "@/lib/calendar-config"

export interface ProductCardItem {
  id: string
  slug: string
  name: string
  price: number
  compareAtPrice: number | null
  images: string[]
  stock: number
  trackInventory: boolean
  productType?: "SIMPLE" | "VARIABLE"
  performers?: {
    name: string
    slug: string
  }[]
  category?: string | null
  createdAt?: string | Date
  comingSoon?: boolean
  releaseDate?: string | null
  isNew?: boolean
  calendarStudioUrl?: string | null
  calendarBadgeLabel?: string | null
  calendarYear?: number | null
  calendarMode?: "curated" | "performer" | "custom" | "campaign" | null
}

interface ProductCardProps {
  product: ProductCardItem
}

type BadgeType = "Sale" | "New" | "Calendar" | null

export function ProductCard({ product }: ProductCardProps) {
  const router = useRouter()
  const { locale } = useLocale()
  const t = useTranslations("shop")
  const tCalendar = useTranslations("calendar")
  const [liveUnlocked, setLiveUnlocked] = React.useState(false)

  React.useEffect(() => {
    setLiveUnlocked(false)
  }, [product.comingSoon, product.releaseDate])

  const handleComingSoonExpire = () => {
    setLiveUnlocked(true)
    fetch("/api/products/release", { method: "POST" })
      .catch(() => {})
      .finally(() => {
        router.refresh()
      })
  }

  const hasDiscount =
    product.compareAtPrice && Number(product.compareAtPrice) > Number(product.price)
  const discountPercent = hasDiscount
    ? Math.round((1 - Number(product.price) / Number(product.compareAtPrice)) * 100)
    : 0

  const [computedNew, setComputedNew] = React.useState(Boolean(product.isNew))

  React.useEffect(() => {
    if (product.isNew !== undefined) {
      setComputedNew(Boolean(product.isNew))
      return
    }
    if (!hasDiscount && product.createdAt) {
      const created = new Date(product.createdAt)
      const daysSinceCreation = (Date.now() - created.getTime()) / (1000 * 60 * 60 * 24)
      setComputedNew(daysSinceCreation < 14)
    } else {
      setComputedNew(false)
    }
  }, [hasDiscount, product.createdAt, product.isNew])

  if (product.comingSoon && !liveUnlocked) {
    return (
      <ProductComingSoonCard
        productId={product.id}
        slug={product.slug}
        name={product.name}
        price={Number(product.price)}
        imageUrl={product.images?.[0]?.trim() || null}
        releaseDate={product.releaseDate}
        category={product.category}
        onExpire={handleComingSoonExpire}
      />
    )
  }

  const isCalendar = Boolean(product.calendarStudioUrl)
  const cardHref = product.calendarStudioUrl || `/shop/${product.slug}`
  const isNew = computedNew || liveUnlocked
  const badge: BadgeType = isCalendar
    ? "Calendar"
    : hasDiscount
    ? "Sale"
    : isNew
    ? "New"
    : null

  const inferredCalendarYear = React.useMemo(() => {
    if (product.calendarYear) return product.calendarYear
    const match = `${product.calendarBadgeLabel || ""} ${product.name}`.match(/\b(20\d{2})\b/)
    return match ? Number(match[1]) : new Date().getFullYear()
  }, [product.calendarYear, product.calendarBadgeLabel, product.name])

  const localizedCalendarBadge = isCalendar
    ? tCalendar("shopCardBadge", { year: inferredCalendarYear })
    : null

  const displayName = React.useMemo(() => {
    if (!isCalendar || locale === "es") return product.name
    const lowerName = product.name.trim().toLowerCase()
    const isCustomCard =
      product.calendarMode === "custom" ||
      lowerName.startsWith("calendario personalizado")
    if (isCustomCard) {
      return tCalendar("shopCardCustomTitle", { year: inferredCalendarYear })
    }
    if (product.calendarMode === "performer") {
      const performerName =
        product.performers?.[0]?.name ||
        product.name
          .replace(/^calendario\s+/i, "")
          .replace(/\s*\(pdf\)\s*$/i, "")
          .replace(/\b20\d{2}\b/g, "")
          .replace(/^[\s—–-]+|[\s—–-]+$/g, "")
          .trim()
      if (performerName) {
        return tCalendar("shopCardPerformerTitle", {
          name: performerName,
          year: inferredCalendarYear,
        })
      }
    }
    if (
      product.calendarMode === "campaign" ||
      isDefaultSpanishCampaignTitle(product.name) ||
      lowerName.startsWith("calendario ")
    ) {
      return tCalendar("shopCardOfficialTitle", { year: inferredCalendarYear })
    }
    return product.name
  }, [
    inferredCalendarYear,
    isCalendar,
    locale,
    product.calendarMode,
    product.name,
    product.performers,
    tCalendar,
  ])

  return (
    <div className="group">
      {/* Image Container */}
      <div
        className="relative overflow-hidden mb-4"
        style={{ backgroundColor: "var(--surface-bg, #f3f4f6)" }}
      >
        {/* Single subtle tag */}
        {badge && (
          <div
            className="absolute top-3 left-3 z-10 text-xs font-bold px-3 py-1.5 text-white uppercase tracking-wider"
            style={{
              backgroundColor:
                badge === "Sale" || badge === "Calendar"
                  ? "var(--brand-color, #E03E54)"
                  : "#000",
              border: badge === "New" ? "1px solid rgba(255,255,255,0.3)" : "none",
              fontFamily: "var(--global-font)",
            }}
          >
            {badge === "Calendar"
              ? localizedCalendarBadge || product.calendarBadgeLabel || "PDF"
              : badge === "Sale"
              ? `-${discountPercent}%`
              : t("new")}
          </div>
        )}

        {/* Product Image */}
        <Link href={cardHref} className="block aspect-[4/5] relative">
          {product.images?.[0]?.trim() ? (
            <Image
              src={product.images[0].trim()}
              alt={displayName}
              fill
              className="object-cover group-hover:scale-105 transition-transform duration-300"
              sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 25vw"
            />
          ) : (
            <div
              className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center"
              style={{
                backgroundColor: "var(--surface-bg, #1A1A1A)",
                border: "1px solid var(--border-color, #262626)",
              }}
            >
              {isCalendar ? (
                <>
                  <Calendar
                    className="w-10 h-10"
                    style={{ color: "var(--brand-color, #FA4860)" }}
                  />
                  <span
                    className="text-xs font-extrabold uppercase tracking-widest"
                    style={{
                      color: "var(--text-primary, #FFFFFF)",
                      fontFamily: "var(--global-font)",
                    }}
                  >
                    {localizedCalendarBadge || product.calendarBadgeLabel || "PDF"}
                  </span>
                </>
              ) : (
                <div className="w-[60%] h-[50%] bg-gray-300/50" />
              )}
            </div>
          )}
        </Link>
      </div>

      {/* Product Info */}
      <div className="px-1">
        {/* Name */}
        <Link href={cardHref}>
          <h3
            className="font-bold mb-1 line-clamp-1 transition-colors"
            style={{
              color: "var(--text-primary, #000)",
              fontFamily: "var(--global-font)",
            }}
          >
            <span className="hover:opacity-70 transition-opacity">
              {displayName}
            </span>
          </h3>
        </Link>

        {/* Rating */}
        <div className="flex items-center gap-2 mb-3">
          <StarRating rating={5} size={14} />
          <span
            className="text-xs tabular-nums"
            style={{ color: "var(--text-muted, #6b7280)" }}
          >
            (5.0)
          </span>
        </div>

        {/* Price */}
        <div className="flex items-center gap-3 mb-4">
          <span
            className="font-bold text-xl tabular-nums"
            style={{
              color: "var(--text-primary, #000)",
              fontFamily: "var(--global-font)",
            }}
          >
            {Number(product.price).toFixed(2)}€
          </span>
          {hasDiscount && (
            <>
              <span
                className="line-through text-sm tabular-nums"
                style={{ color: "var(--text-muted, #9ca3af)" }}
              >
                {Number(product.compareAtPrice).toFixed(2)}€
              </span>
              <span
                className="text-sm font-bold tabular-nums"
                style={{ color: "var(--brand-color, #E03E54)" }}
              >
                -{discountPercent}%
              </span>
            </>
          )}
        </div>

        {/* Primary CTA: Calendar Studio / Select Variants / Add to Cart */}
        {isCalendar && product.calendarStudioUrl ? (
          <Link
            href={product.calendarStudioUrl}
            className="w-full flex items-center justify-center gap-2 py-3 font-bold text-sm transition-opacity hover:opacity-90"
            style={{
              backgroundColor: "var(--btn-primary-bg, var(--brand-color, #E03E54))",
              color: "var(--btn-primary-text, #FFFFFF)",
              borderRadius: "var(--btn-primary-radius, 0px)",
              fontFamily: "var(--global-font)",
            }}
          >
            <Calendar className="w-4 h-4 shrink-0" />
            <span className="truncate">{t("customizeCalendar")}</span>
          </Link>
        ) : product.productType === "VARIABLE" ? (
          <Link
            href={`/shop/${product.slug}`}
            className="w-full flex items-center justify-center gap-2 py-3 font-bold text-white text-sm transition-opacity hover:opacity-90"
            style={{ backgroundColor: "var(--brand-color, #E03E54)" }}
          >
            <ShoppingCart className="w-4 h-4" />
            {t("selectVariants")}
          </Link>
        ) : (
          <AddToCartButton
            productId={product.id}
            stock={product.stock}
            trackInventory={product.trackInventory}
            className="w-full"
          />
        )}
      </div>
    </div>
  )
}
