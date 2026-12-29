"use client"

import * as React from "react"
import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useSession } from "next-auth/react"
import { ChevronLeft, ChevronRight, X, Plus, Minus, Package, Shield, Lock, RotateCcw, Truck, ShieldCheck, Heart, Star, Award, CheckCircle, Clock, Gift, CreditCard, Eye, EyeOff, Headphones, ThumbsUp, Zap, Share2, Play, Film, Maximize2, Bell, Calendar, Check, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { VariantSelector } from "@/components/shop/variant-selector"
import { StarRating } from "@/components/shop/star-rating"
import { useCountdown } from "@/components/coming-soon-card"
import { useAuthModal } from "@/components/auth/auth-modal-provider"
import { safeParseJson } from "@/lib/safe-json"
import { formatLocaleDate } from "@/lib/i18n/format"
import {
  ProductVideoSlide,
  type ResolvedProductGalleryVideoItem,
} from "@/components/shop/product-video-slide"
import {
  formatVideoDuration,
  type ProductGalleryImageItem,
} from "@/lib/product-media"
import {
  TranslatedHtml,
  TranslatedText,
  TranslationStatusToggle,
} from "@/components/i18n/entity-translation-provider"
import type { ShopSettingsTrustBadge, ShopSettingsCareInstruction, SectionStyles } from "@/lib/get-shop-settings"
import { useLocale, useTranslations } from "@/components/locale-provider"

type DisplayGalleryItem = ProductGalleryImageItem | ResolvedProductGalleryVideoItem

const ICON_MAP: Record<string, React.ComponentType<{ className?: string; style?: React.CSSProperties }>> = {
  Package, Shield, Lock, RotateCcw, Truck, ShieldCheck,
  Heart, Star, Award, CheckCircle, Clock, Gift,
  CreditCard, Eye, EyeOff, Headphones, ThumbsUp, Zap,
}

interface AttributeValue {
  id: string
  value: string
  slug: string
  colorHex: string | null
  imageUrl: string | null
}

interface Attribute {
  id: string
  name: string
  slug: string
  type: "SELECT" | "COLOR" | "IMAGE"
  values: AttributeValue[]
}

interface VariantInfo {
  id: string
  sku: string | null
  price: number
  compareAtPrice: number | null
  stock: number
  imageUrl: string | null
  isAvailable: boolean
}

interface ProductDetailClientProps {
  product: {
    id: string
    slug: string
    name: string
    sku: string | null
    description: string | null
    price: number
    compareAtPrice: number | null
    stock: number
    trackInventory: boolean
    images: string[]
    galleryMedia?: DisplayGalleryItem[]
    productType: "SIMPLE" | "VARIABLE"
    calendarStudioUrl?: string | null
    comingSoon?: boolean
    releaseDate?: string | null
  }
  attributes: Attribute[]
  trustBadges?: ShopSettingsTrustBadge[]
  trustBadgesStyles?: SectionStyles
  careInstructions?: ShopSettingsCareInstruction[]
}

function buildBaseGallery(
  images: string[],
  galleryMedia?: DisplayGalleryItem[]
): DisplayGalleryItem[] {
  if (galleryMedia && galleryMedia.length > 0) {
    return galleryMedia
  }
  if (images.length > 0) {
    return images.map((url, idx) => ({
      id: `img-${idx}`,
      type: "image" as const,
      url,
    }))
  }
  return [{ id: "placeholder", type: "image", url: "/images/placeholder-product.jpg" }]
}

export function ProductDetailClient({
  product,
  attributes,
  trustBadges = [],
  trustBadgesStyles,
}: ProductDetailClientProps) {
  const router = useRouter()
  const { status: sessionStatus } = useSession()
  const { locale } = useLocale()
  const { openAuthModal } = useAuthModal()
  const tShop = useTranslations("shop")
  const tVideos = useTranslations("videos")
  const tCommon = useTranslations("common")

  // Scheduled release state
  const [liveUnlocked, setLiveUnlocked] = React.useState(false)
  const isComingSoon = Boolean(product.comingSoon && !liveUnlocked)
  const [notifySubscribed, setNotifySubscribed] = React.useState(false)
  const [notifyLoading, setNotifyLoading] = React.useState(false)

  const handleReleaseExpire = React.useCallback(() => {
    setLiveUnlocked(true)
    fetch("/api/products/release", { method: "POST" }).catch(() => {})
    router.refresh()
  }, [router])

  const timeLeft = useCountdown(isComingSoon ? product.releaseDate : null, handleReleaseExpire)

  React.useEffect(() => {
    if (!isComingSoon || sessionStatus !== "authenticated") {
      setNotifySubscribed(false)
      return
    }
    let active = true
    fetch(`/api/products/${encodeURIComponent(product.id)}/notify`, {
      credentials: "include",
    })
      .then((r) => (r.ok ? safeParseJson<{ subscribed?: boolean }>(r) : null))
      .then((data) => {
        if (active && data) setNotifySubscribed(Boolean(data.subscribed))
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [isComingSoon, product.id, sessionStatus])

  const handleToggleNotify = async () => {
    setNotifyLoading(true)
    try {
      const res = await fetch(`/api/products/${encodeURIComponent(product.id)}/notify`, {
        method: "POST",
        credentials: "include",
      })
      if (res.status === 401) {
        openAuthModal({ view: "login" })
        return
      }
      if (!res.ok) return
      const data = await safeParseJson<{ subscribed?: boolean }>(res)
      if (!data) return
      const next = Boolean(data.subscribed)
      setNotifySubscribed(next)
      toast.success(next ? tShop("notifyProductConfirm") : tVideos("notificationRemoved"))
    } catch {
      // ignore network error
    } finally {
      setNotifyLoading(false)
    }
  }

  const formattedReleaseDate = React.useMemo(() => {
    if (!product.releaseDate) return null
    return formatLocaleDate(
      product.releaseDate,
      locale,
      {
        day: "2-digit",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      },
      true
    )
  }, [product.releaseDate, locale])

  const pad = (n: number) => n.toString().padStart(2, "0")

  const baseGallery = React.useMemo(
    () => buildBaseGallery(product.images, product.galleryMedia),
    [product.images, product.galleryMedia]
  )

  // Gallery state (images + videos)
  const [currentMediaIndex, setCurrentMediaIndex] = React.useState(0)
  const [displayMedia, setDisplayMedia] = React.useState<DisplayGalleryItem[]>(baseGallery)
  const [isVideoPlaying, setIsVideoPlaying] = React.useState(false)
  const [touchStart, setTouchStart] = React.useState(0)
  const [touchEnd, setTouchEnd] = React.useState(0)

  // Lightbox state
  const [lightboxOpen, setLightboxOpen] = React.useState(false)
  const [lightboxIndex, setLightboxIndex] = React.useState(0)

  // Variant and price state
  const [selectedVariant, setSelectedVariant] = React.useState<VariantInfo | null>(null)
  const [loading, setLoading] = React.useState(false)
  const [quantity, setQuantity] = React.useState(1)

  const isVariable = product.productType === "VARIABLE"

  // Current values based on selected variant or base product
  const currentPrice = Number(isVariable && selectedVariant ? selectedVariant.price : product.price)
  const currentCompareAtPrice = isVariable && selectedVariant
    ? (selectedVariant.compareAtPrice ? Number(selectedVariant.compareAtPrice) : null)
    : product.compareAtPrice
  const currentStock = isVariable && selectedVariant ? selectedVariant.stock : product.stock
  const currentSku = isVariable && selectedVariant ? selectedVariant.sku : product.sku

  const hasDiscount = currentCompareAtPrice && currentCompareAtPrice > currentPrice
  const discountPercent = hasDiscount
    ? Math.round((1 - currentPrice / currentCompareAtPrice) * 100)
    : 0

  const isOutOfStock = isVariable
    ? !selectedVariant || !selectedVariant.isAvailable
    : product.trackInventory && product.stock === 0
  const maxQuantity = product.trackInventory ? currentStock : 99

  const activeItem = displayMedia[currentMediaIndex] ?? displayMedia[0]
  const isActiveVideo = activeItem?.type === "video"

  // Handle variant change (keeps product videos intact in the gallery!)
  const handleVariantChange = React.useCallback((variant: VariantInfo | null) => {
    setSelectedVariant(variant)
    setQuantity(1)
    setIsVideoPlaying(false)

    if (variant?.imageUrl) {
      const variantSlide: DisplayGalleryItem = {
        id: `variant-${variant.id}`,
        type: "image",
        url: variant.imageUrl,
      }
      const rest = baseGallery.filter(
        (item) => !(item.type === "image" && item.url === variant.imageUrl)
      )
      setDisplayMedia([variantSlide, ...rest])
      setCurrentMediaIndex(0)
    } else {
      setDisplayMedia(baseGallery)
      setCurrentMediaIndex(0)
    }
  }, [baseGallery])

  // Media navigation
  const nextMedia = () => {
    setIsVideoPlaying(false)
    setCurrentMediaIndex((prev) => (prev + 1) % displayMedia.length)
  }

  const prevMedia = () => {
    setIsVideoPlaying(false)
    setCurrentMediaIndex((prev) => (prev - 1 + displayMedia.length) % displayMedia.length)
  }

  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchStart(e.targetTouches[0].clientX)
    setTouchEnd(e.targetTouches[0].clientX)
  }

  const handleTouchMove = (e: React.TouchEvent) => {
    setTouchEnd(e.targetTouches[0].clientX)
  }

  const handleTouchEnd = () => {
    if (isVideoPlaying) return
    if (touchStart - touchEnd > 75) nextMedia()
    if (touchStart - touchEnd < -75) prevMedia()
  }

  // Lightbox
  const openLightbox = (index: number) => {
    setIsVideoPlaying(false)
    setLightboxIndex(index)
    setLightboxOpen(true)
  }

  React.useEffect(() => {
    if (!lightboxOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxOpen(false)
      if (e.key === "ArrowRight") setLightboxIndex((prev) => (prev + 1) % displayMedia.length)
      if (e.key === "ArrowLeft") setLightboxIndex((prev) => (prev - 1 + displayMedia.length) % displayMedia.length)
    }
    document.body.style.overflow = "hidden"
    window.addEventListener("keydown", handleKeyDown)
    return () => {
      document.body.style.overflow = ""
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [lightboxOpen, displayMedia.length])

  // Add to cart
  const handleAddToCart = async () => {
    if (isVariable && !selectedVariant) {
      toast.error(tShop("selectVariantError"))
      return
    }

    setLoading(true)

    try {
      const res = await fetch("/api/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: product.id,
          quantity,
          variantId: selectedVariant?.id || null,
        }),
      })

      if (res.ok) {
        toast.success(tShop("addedToCart"))
        window.dispatchEvent(new CustomEvent("cart-updated"))
      } else {
        const error = await res.json()
        toast.error(error.error || tShop("addToCartError"))
      }
    } catch (error) {
      console.error("Error adding to cart:", error)
      toast.error(tShop("addToCartError"))
    } finally {
      setLoading(false)
    }
  }

  const handleShare = async () => {
    try {
      await navigator.share({
        title: product.name,
        url: window.location.href,
      })
    } catch {
      await navigator.clipboard.writeText(window.location.href)
      toast.success(tShop("linkCopied"))
    }
  }

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-16">
        {/* Left Side - Unified Image & Video Gallery */}
        <div className="space-y-4">
          {/* Main Stage */}
          <div
            className={`relative w-full aspect-square overflow-hidden ${
              isActiveVideo ? "" : "cursor-zoom-in"
            }`}
            style={{
              backgroundColor: isActiveVideo ? "#0a0a0a" : "var(--surface-bg, #f3f4f6)",
            }}
            onClick={() => {
              if (!isActiveVideo) openLightbox(currentMediaIndex)
            }}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
          >
            {activeItem?.type === "video" ? (
              <ProductVideoSlide
                key={activeItem.id}
                item={activeItem}
                productSlug={product.slug}
                productName={product.name}
                isActive={true}
                onPlayingChange={setIsVideoPlaying}
              />
            ) : (
              <Image
                src={activeItem?.url || "/images/placeholder-product.jpg"}
                alt={`${product.name} - Image ${currentMediaIndex + 1}`}
                fill
                className="object-contain p-6"
                sizes="(max-width: 1024px) 100vw, 50vw"
                priority
              />
            )}

            {/* Discount Badge (hide while video is actively playing so player stays clean) */}
            {hasDiscount && discountPercent > 0 && !isVideoPlaying && (
              <span
                className="absolute top-4 left-4 z-20 text-xs font-bold px-3 py-1.5 text-white pointer-events-none"
                style={{ backgroundColor: "var(--brand-color, #E03E54)" }}
              >
                {tShop("discountOffBadge", { percent: discountPercent })}
              </span>
            )}

            {/* Top-Right Controls: Expand (for video slides when not playing) + Share */}
            {!isVideoPlaying && (
              <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
                {isActiveVideo && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      openLightbox(currentMediaIndex)
                    }}
                    className="w-10 h-10 flex items-center justify-center transition-colors border cursor-pointer"
                    style={{
                      backgroundColor: "rgba(0,0,0,0.65)",
                      borderColor: "rgba(255,255,255,0.2)",
                      color: "#fff",
                    }}
                    aria-label={tShop("expandMedia")}
                  >
                    <Maximize2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); handleShare() }}
                  className="w-10 h-10 flex items-center justify-center transition-colors border cursor-pointer"
                  style={{
                    backgroundColor: "rgba(255,255,255,0.9)",
                    borderColor: "var(--border-color, #e5e7eb)",
                    color: "var(--text-primary, #000)",
                  }}
                  aria-label={tShop("share")}
                >
                  <Share2 className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Navigation Arrows */}
            {displayMedia.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); prevMedia() }}
                  className="absolute left-3 top-1/2 -translate-y-1/2 z-20 p-2.5 transition-all hover:scale-110 cursor-pointer"
                  style={{ backgroundColor: "rgba(0,0,0,0.55)", color: "#fff" }}
                  aria-label={tShop("prevImage")}
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); nextMedia() }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 z-20 p-2.5 transition-all hover:scale-110 cursor-pointer"
                  style={{ backgroundColor: "rgba(0,0,0,0.55)", color: "#fff" }}
                  aria-label={tShop("nextImage")}
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}
          </div>

          {/* Unified Thumbnails Strip (Images + Videos) */}
          {displayMedia.length > 1 && (
            <div className="grid grid-cols-4 gap-3">
              {displayMedia.map((item, index) => {
                const isSelected = index === currentMediaIndex
                const videoThumb = item.type === "video" ? (item.resolvedPosterUrl || item.posterUrl) : null
                const durationLabel = item.type === "video" ? formatVideoDuration(item.duration) : null

                return (
                  <button
                    key={`${item.id}-${index}`}
                    type="button"
                    onClick={() => {
                      setIsVideoPlaying(false)
                      setCurrentMediaIndex(index)
                    }}
                    className="relative aspect-square overflow-hidden transition-all cursor-pointer"
                    style={{
                      outline: isSelected
                        ? "3px solid var(--brand-color, #E03E54)"
                        : "2px solid var(--border-color, #e5e7eb)",
                      outlineOffset: "2px",
                      opacity: isSelected ? 1 : 0.65,
                      backgroundColor: item.type === "video" ? "#0a0a0a" : "var(--surface-bg, #f3f4f6)",
                    }}
                    aria-label={
                      item.type === "video"
                        ? `${product.name} - ${tShop("videoSlide")} ${index + 1}`
                        : `${product.name} - ${index + 1}`
                    }
                  >
                    {item.type === "video" ? (
                      <>
                        {videoThumb ? (
                          <img
                            src={videoThumb}
                            alt={item.title || `${product.name} - ${tShop("videoSlide")}`}
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-white/50">
                            <Film className="w-6 h-6" />
                          </div>
                        )}
                        <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                          <div
                            className="w-8 h-8 flex items-center justify-center shadow-md"
                            style={{
                              backgroundColor: isSelected
                                ? "var(--brand-color, #FA4860)"
                                : "rgba(0,0,0,0.7)",
                              color: "#FFFFFF",
                            }}
                          >
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          </div>
                        </div>
                        {durationLabel && (
                          <span className="absolute bottom-1 right-1.5 text-[10px] font-semibold text-white/95 tabular-nums drop-shadow">
                            {durationLabel}
                          </span>
                        )}
                      </>
                    ) : (
                      <Image
                        src={item.url}
                        alt={`${product.name} - Thumbnail ${index + 1}`}
                        fill
                        className="object-contain p-2 hover:opacity-100 transition-opacity"
                        sizes="100px"
                      />
                    )}
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* Right Side - Product Info */}
        <div className="flex flex-col">
          {/* Title */}
          <h1
            className="text-3xl md:text-4xl lg:text-5xl font-bold leading-tight"
            style={{
              color: "var(--text-primary, #000)",
              fontFamily: "var(--global-font)",
            }}
          >
            <TranslatedText field="name" fallback={product.name} />
          </h1>
          <TranslationStatusToggle className="mt-2" />

          {/* Rating */}
          <div className="flex items-center gap-3 mt-4">
            <StarRating rating={5} size={16} />
            <span
              className="text-sm font-medium"
              style={{ color: "var(--text-muted, #6b7280)" }}
            >
              (5.0)
            </span>
          </div>

          {/* SKU */}
          {currentSku && (
            <p
              className="mt-2 text-sm"
              style={{ color: "var(--text-muted, #6b7280)", fontFamily: "var(--global-font)" }}
            >
              SKU: {currentSku}
            </p>
          )}

          {/* Price */}
          <div className="mt-5 flex items-baseline gap-3 flex-wrap">
            <span
              className="text-4xl md:text-5xl font-bold"
              style={{
                color: "var(--brand-color, #E03E54)",
                fontFamily: "var(--global-font)",
              }}
            >
              {currentPrice.toFixed(2)}€
            </span>
            {hasDiscount && (
              <>
                <span
                  className="line-through text-xl"
                  style={{ color: "var(--text-muted, #9ca3af)" }}
                >
                  {currentCompareAtPrice?.toFixed(2)}€
                </span>
                <span
                  className="text-sm font-bold px-3 py-1.5"
                  style={{
                    backgroundColor: "color-mix(in srgb, var(--brand-color, #E03E54) 10%, transparent)",
                    color: "var(--brand-color, #E03E54)",
                  }}
                >
                  {tShop("savePercent", { percent: discountPercent })}
                </span>
              </>
            )}
          </div>

          {/* Stock Status (hidden while scheduled for future launch) */}
          {product.trackInventory && !isComingSoon && (
            <div
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium"
              style={{
                backgroundColor: currentStock > 0
                  ? "rgba(16, 185, 129, 0.1)"
                  : "rgba(239, 68, 68, 0.1)",
                color: currentStock > 0 ? "#10B981" : "#EF4444",
              }}
            >
              {currentStock > 0 && (
                <span
                  className="w-2 h-2 rounded-full animate-pulse"
                  style={{ backgroundColor: "#10B981" }}
                />
              )}
              {currentStock > 0
                ? currentStock <= 5
                  ? tShop("inStockLow", { count: currentStock })
                  : tShop("inStock")
                : tShop("soldOut")}
            </div>
          )}

          {/* Separator */}
          <div
            className="my-6"
            style={{ height: "1px", backgroundColor: "var(--border-color, #e5e7eb)" }}
          />

          {/* Short Description */}
          {product.description && (
            <TranslatedHtml
              field="description"
              fallback={product.description}
              className="mb-6 line-clamp-3"
              style={{
                color: "var(--text-muted, #6b7280)",
                fontFamily: "var(--global-font)",
                fontSize: "15px",
                lineHeight: "1.7",
              }}
            />
          )}

          {/* Variant Selector */}
          {isVariable && attributes.length > 0 && (
            <div className="mb-6">
              <VariantSelector
                productSlug={product.slug}
                attributes={attributes}
                basePrice={product.price}
                onVariantChange={handleVariantChange}
              />
            </div>
          )}

          {/* Scheduled Launch Countdown OR Quantity + Add to Cart */}
          {isComingSoon ? (
            <div
              className="mb-6 p-6 border space-y-5"
              style={{
                backgroundColor: "var(--surface-bg, #111113)",
                borderColor: "var(--border-color, #27272a)",
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className="text-xs font-bold uppercase tracking-[0.16em]"
                  style={{ color: "var(--brand-color, #E03E54)" }}
                >
                  {tShop("upcomingReleaseTitle")}
                </span>
                {formattedReleaseDate && (
                  <span
                    className="inline-flex items-center gap-1.5 text-xs font-medium"
                    style={{ color: "var(--text-muted, #9ca3af)" }}
                  >
                    <Calendar className="w-3.5 h-3.5 shrink-0" />
                    {tShop("availableOnDate", { date: formattedReleaseDate })}
                  </span>
                )}
              </div>

              {/* Tabular D / H / M / S Countdown */}
              <div className="grid grid-cols-4 gap-3">
                {[
                  { key: "d", value: timeLeft.days, label: tVideos("dayShort").toUpperCase() },
                  { key: "h", value: timeLeft.hours, label: tVideos("hourShort").toUpperCase() },
                  { key: "m", value: timeLeft.minutes, label: tVideos("minShort").toUpperCase() },
                  { key: "s", value: timeLeft.seconds, label: tVideos("secShort").toUpperCase() },
                ].map((unit) => (
                  <div
                    key={unit.key}
                    className="py-3.5 px-2 text-center border"
                    style={{
                      backgroundColor: "var(--global-bg, #0a0a0b)",
                      borderColor: "var(--border-color, #27272a)",
                    }}
                  >
                    <div
                      className="text-2xl sm:text-3xl font-bold tabular-nums leading-none"
                      style={{
                        color: "var(--text-primary, #ffffff)",
                        fontFamily: "var(--global-font)",
                      }}
                    >
                      {pad(unit.value)}
                    </div>
                    <div
                      className="text-[11px] font-semibold tracking-widest uppercase mt-1.5"
                      style={{ color: "var(--text-muted, #9ca3af)" }}
                    >
                      {unit.label}
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={handleToggleNotify}
                disabled={notifyLoading}
                className="w-full py-4 px-6 flex items-center justify-center gap-2.5 text-base font-bold uppercase tracking-wider text-white transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
                style={{
                  backgroundColor: notifySubscribed
                    ? "#1f2937"
                    : "var(--brand-color, #E03E54)",
                }}
              >
                {notifyLoading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : notifySubscribed ? (
                  <Check className="w-5 h-5" />
                ) : (
                  <Bell className="w-5 h-5" />
                )}
                <span>
                  {notifyLoading
                    ? "..."
                    : notifySubscribed
                      ? tVideos("subscribed")
                      : tVideos("notifyMe")}
                </span>
              </button>

              <p
                className="text-xs leading-relaxed"
                style={{ color: "var(--text-muted, #9ca3af)" }}
              >
                {tShop("releaseCountdownNotice")}
              </p>
            </div>
          ) : (
            <div className="space-y-4 mb-6">
              {/* Quantity Selector */}
              <div className="flex items-center gap-4">
                <span
                  className="text-sm font-medium"
                  style={{ color: "var(--text-primary, #000)" }}
                >
                  {tShop("quantity")}
                </span>
                <div
                  className="flex items-center overflow-hidden"
                  style={{ border: `1px solid var(--border-color, #e5e7eb)` }}
                >
                  <button
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    disabled={quantity <= 1}
                    className="w-14 h-14 flex items-center justify-center transition-colors disabled:opacity-30"
                    style={{ color: "var(--text-primary, #000)" }}
                    onMouseEnter={(e) => {
                      if (!e.currentTarget.disabled) {
                        e.currentTarget.style.backgroundColor = "var(--brand-color, #E03E54)"
                        e.currentTarget.style.color = "#fff"
                      }
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = "transparent"
                      e.currentTarget.style.color = "var(--text-primary, #000)"
                    }}
                    aria-label={tShop("decreaseQuantity")}
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span
                    className="w-14 h-14 flex items-center justify-center text-center font-bold text-lg"
                    style={{
                      color: "var(--text-primary, #000)",
                      fontFamily: "var(--global-font)",
                      borderLeft: `1px solid var(--border-color, #e5e7eb)`,
                      borderRight: `1px solid var(--border-color, #e5e7eb)`,
                    }}
                  >
                    {quantity}
                  </span>
                  <button
                    onClick={() => setQuantity((q) => Math.min(maxQuantity, q + 1))}
                    disabled={quantity >= maxQuantity}
                    className="w-14 h-14 flex items-center justify-center transition-colors disabled:opacity-30"
                    style={{ color: "var(--text-primary, #000)" }}
                    onMouseEnter={(e) => {
                      if (!e.currentTarget.disabled) {
                        e.currentTarget.style.backgroundColor = "var(--brand-color, #E03E54)"
                        e.currentTarget.style.color = "#fff"
                      }
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = "transparent"
                      e.currentTarget.style.color = "var(--text-primary, #000)"
                    }}
                    aria-label={tShop("increaseQuantity")}
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col gap-3">
                {product.calendarStudioUrl && (
                  <Link
                    href={product.calendarStudioUrl}
                    className="w-full py-4 text-center text-sm font-extrabold uppercase tracking-wider border transition-opacity hover:opacity-90"
                    style={{
                      backgroundColor: "var(--surface-bg, #1A1A1A)",
                      color: "var(--text-primary, #FFFFFF)",
                      borderColor: "var(--brand-color, #FA4860)",
                      borderRadius: "var(--btn-primary-radius, 0px)",
                      fontFamily: "var(--global-font)",
                    }}
                  >
                    {tShop("openCalendarStudio")}
                  </Link>
                )}
                {/* Add to Cart */}
                <button
                  onClick={handleAddToCart}
                  disabled={loading || isOutOfStock}
                  className="w-full py-5 text-lg font-bold text-white transition-all hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
                  style={{
                    backgroundColor: isOutOfStock
                      ? "var(--text-muted, #9ca3af)"
                      : "var(--brand-color, #E03E54)",
                  }}
                >
                  {loading
                    ? tShop("adding")
                    : isOutOfStock
                      ? isVariable && !selectedVariant
                        ? tShop("selectVariants")
                        : tShop("soldOut")
                      : tShop("addToCartWithPrice", { price: `${(currentPrice * quantity).toFixed(2)}€` })}
                </button>

                {/* Buy Now */}
                {!isOutOfStock && (
                  <button
                    onClick={handleAddToCart}
                    className="w-full py-5 text-lg font-bold transition-all hover:opacity-90 border-2"
                    style={{
                      color: "var(--text-primary, #000)",
                      borderColor: "var(--text-primary, #000)",
                      backgroundColor: "transparent",
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = "var(--text-primary, #000)"
                      e.currentTarget.style.color = "#fff"
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = "transparent"
                      e.currentTarget.style.color = "var(--text-primary, #000)"
                    }}
                  >
                    {tShop("buyNow")}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Trust Badges */}
          {trustBadges.length > 0 && (
            <div
              className="grid gap-4 pt-6"
              style={{
                gridTemplateColumns: `repeat(${Math.min(trustBadges.length, 4)}, 1fr)`,
                borderTop: `1px solid var(--border-color, #e5e7eb)`,
              }}
            >
              {trustBadges.map((badge, index) => {
                const IconComponent = ICON_MAP[badge.icon] || Shield
                return (
                  <div
                    key={index}
                    className="flex flex-col items-center gap-2 text-center p-4"
                    style={{ backgroundColor: trustBadgesStyles?.bgColor || "var(--surface-bg, #f9fafb)" }}
                  >
                    <div
                      className="w-10 h-10 flex items-center justify-center"
                      style={{
                        backgroundColor: trustBadgesStyles?.iconBgColor
                          || "color-mix(in srgb, var(--brand-color, #E03E54) 10%, transparent)",
                      }}
                    >
                      <IconComponent
                        className="w-5 h-5"
                        style={{ color: trustBadgesStyles?.iconColor || "var(--brand-color, #E03E54)" }}
                      />
                    </div>
                    <span
                      className="text-xs font-medium leading-tight"
                      style={{ color: "var(--text-muted, #6b7280)", fontFamily: "var(--global-font)" }}
                    >
                      {badge.label}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* Lightbox Modal (supports both images and vertical/horizontal videos) */}
      {lightboxOpen && (() => {
        const lightboxItem = displayMedia[lightboxIndex] ?? displayMedia[0]
        return (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center"
            style={{ backgroundColor: "rgba(0,0,0,0.95)" }}
            onClick={() => setLightboxOpen(false)}
          >
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              className="absolute top-4 right-4 p-3 transition-colors z-30 cursor-pointer"
              style={{ color: "#FFFFFF", backgroundColor: "rgba(255,255,255,0.1)" }}
              aria-label={tCommon("close")}
            >
              <X className="w-6 h-6" />
            </button>

            {displayMedia.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  setLightboxIndex((prev) => (prev - 1 + displayMedia.length) % displayMedia.length)
                }}
                className="absolute left-4 top-1/2 -translate-y-1/2 p-3 transition-colors z-30 cursor-pointer"
                style={{ color: "#FFFFFF", backgroundColor: "rgba(255,255,255,0.1)" }}
                aria-label={tCommon("previous")}
              >
                <ChevronLeft className="w-8 h-8" />
              </button>
            )}

            <div
              className="relative w-[90vw] h-[82vh] max-w-5xl flex items-center justify-center"
              onClick={(e) => e.stopPropagation()}
            >
              {lightboxItem?.type === "video" ? (
                <ProductVideoSlide
                  key={`lightbox-${lightboxItem.id}`}
                  item={lightboxItem}
                  productSlug={product.slug}
                  productName={product.name}
                  isActive={true}
                  inLightbox={true}
                />
              ) : (
                <Image
                  src={lightboxItem?.url || "/images/placeholder-product.jpg"}
                  alt={`${product.name} - Image ${lightboxIndex + 1}`}
                  fill
                  className="object-contain"
                  sizes="90vw"
                />
              )}
            </div>

            {displayMedia.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  setLightboxIndex((prev) => (prev + 1) % displayMedia.length)
                }}
                className="absolute right-4 top-1/2 -translate-y-1/2 p-3 transition-colors z-30 cursor-pointer"
                style={{ color: "#FFFFFF", backgroundColor: "rgba(255,255,255,0.1)" }}
                aria-label={tCommon("next")}
              >
                <ChevronRight className="w-8 h-8" />
              </button>
            )}

            {displayMedia.length > 1 && (
              <span
                className="absolute bottom-5 left-1/2 -translate-x-1/2 text-sm tabular-nums z-30"
                style={{ color: "rgba(255,255,255,0.75)" }}
              >
                {lightboxIndex + 1} / {displayMedia.length}
              </span>
            )}
          </div>
        )
      })()}
    </>
  )
}
