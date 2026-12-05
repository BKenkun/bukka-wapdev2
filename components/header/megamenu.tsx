"use client"

import { useEffect, useRef, useState } from "react"
import type { MegamenuData, MegamenuPerformer, MegamenuProduct } from "@/types/megamenu"
import { MegamenuPerformerCard } from "./megamenu-performer-card"
import { MegamenuProductCard } from "./megamenu-product-card"
import { MegamenuVideoCard } from "./megamenu-video-card"
import { MegamenuLinkItem } from "./megamenu-link-item"

type FeaturedItem =
  | { type: "performer"; data: MegamenuPerformer }
  | { type: "product"; data: MegamenuProduct }

interface MegamenuProps {
  data: MegamenuData
}

export function Megamenu({ data }: MegamenuProps) {
  const {
    performers,
    products,
    videos,
    primaryVideoTitle,
    secondaryVideos,
    secondaryVideoTitle,
    links,
    linksSectionTitle,
  } = data

  const hasPerformers = performers.length > 0
  const hasProducts = (products ?? []).length > 0
  const hasFeatured = hasPerformers || hasProducts
  const hasPrimaryVideos = videos.length > 0
  const hasSecondaryVideos = (secondaryVideos ?? []).length > 0
  const hasVideos = hasPrimaryVideos || hasSecondaryVideos
  const hasLinks = links.length > 0
  const resolvedPrimaryVideoTitle = primaryVideoTitle || "Featured Videos"
  const resolvedSecondaryVideoTitle = secondaryVideoTitle || "Discover More"

  // Build combined featured items list (performers first, then products)
  const featuredItems: FeaturedItem[] = [
    ...performers.map((p): FeaturedItem => ({ type: "performer", data: p })),
    ...(products ?? []).map((p): FeaturedItem => ({ type: "product", data: p })),
  ]

  if (!hasFeatured && !hasVideos && !hasLinks) {
    return (
      <div className="w-full px-8 py-8 text-center" style={{ color: "var(--text-muted)" }}>
        <p className="text-sm">Configure the megamenu from the admin panel</p>
      </div>
    )
  }

  // Determine featured section title
  const featuredTitle = hasPerformers && hasProducts
    ? "Featured"
    : hasProducts
      ? "Products"
      : performers.length === 1
        ? "Featured Performer"
        : "Performers"

  // CASE 1: Only featured (no videos, no links) - slider de 3 con flechas si hay 4+
  if (hasFeatured && !hasVideos && !hasLinks) {
    return (
      <div className="w-full px-8 py-6">
        <h3 className="font-bold text-sm mb-4" style={{ color: "var(--text-primary)" }}>{featuredTitle}</h3>
        <FeaturedSlider items={featuredItems} />
      </div>
    )
  }

  // CASE 2: Only links (no videos, no featured) - 4 balanced columns
  if (hasLinks && !hasVideos && !hasFeatured) {
    const totalLinks = links.length
    const basePerColumn = Math.floor(totalLinks / 4)
    const remainder = totalLinks % 4

    const col1Count = basePerColumn + (remainder >= 1 ? 1 : 0)
    const col2Count = basePerColumn + (remainder >= 2 ? 1 : 0)
    const col3Count = basePerColumn + (remainder >= 3 ? 1 : 0)

    const col1 = links.slice(0, col1Count)
    const col2 = links.slice(col1Count, col1Count + col2Count)
    const col3 = links.slice(col1Count + col2Count, col1Count + col2Count + col3Count)
    const col4 = links.slice(col1Count + col2Count + col3Count)

    return (
      <div className="w-full px-8 py-6">
        {linksSectionTitle && (
          <h3 className="font-bold text-sm mb-4" style={{ color: "var(--text-primary)" }}>{linksSectionTitle}</h3>
        )}
        <div className="grid grid-cols-4 gap-8">
          <nav className="space-y-1">{col1.map((link) => <MegamenuLinkItem key={link.id} link={link} />)}</nav>
          <nav className="space-y-1">{col2.map((link) => <MegamenuLinkItem key={link.id} link={link} />)}</nav>
          <nav className="space-y-1">{col3.map((link) => <MegamenuLinkItem key={link.id} link={link} />)}</nav>
          <nav className="space-y-1">{col4.map((link) => <MegamenuLinkItem key={link.id} link={link} />)}</nav>
        </div>
      </div>
    )
  }

  const renderVideoColumn = () => {
    const isDualRow = hasPrimaryVideos && hasSecondaryVideos
    return (
      <div className={isDualRow ? "space-y-4" : undefined}>
        {hasPrimaryVideos && (
          <div>
            <h3
              className={`font-bold text-sm ${isDualRow ? "mb-2.5" : "mb-4"}`}
              style={{ color: "var(--text-primary)" }}
            >
              {resolvedPrimaryVideoTitle}
            </h3>
            <VideoSlider videos={videos} compact={isDualRow} subtleArrows={isDualRow} />
          </div>
        )}
        {hasSecondaryVideos && secondaryVideos && (
          <div>
            <h3
              className={`font-bold text-sm ${isDualRow ? "mb-2.5" : "mb-4"}`}
              style={{ color: "var(--text-primary)" }}
            >
              {resolvedSecondaryVideoTitle}
            </h3>
            <VideoSlider videos={secondaryVideos} compact={isDualRow} subtleArrows={isDualRow} />
          </div>
        )}
      </div>
    )
  }

  // CASE 3: Only videos
  if (hasVideos && !hasFeatured && !hasLinks) {
    return (
      <div className="w-full px-8 py-6">
        {renderVideoColumn()}
      </div>
    )
  }

  // CASE 4: Featured + Links (no videos)
  if (hasFeatured && hasLinks && !hasVideos) {
    return (
      <div className="w-full px-8 py-6">
        <div className="flex gap-8">
          <div className="w-44 flex-shrink-0">
            <h3 className="font-bold text-sm mb-4" style={{ color: "var(--text-primary)" }}>{linksSectionTitle}</h3>
            <nav className="space-y-1">
              {links.map((link) => <MegamenuLinkItem key={link.id} link={link} />)}
            </nav>
          </div>
          <div className="flex-1">
            <h3 className="font-bold text-sm mb-4" style={{ color: "var(--text-primary)" }}>{featuredTitle}</h3>
            <FeaturedSlider items={featuredItems} />
          </div>
        </div>
      </div>
    )
  }

  // CASE 5: Featured + Videos (no links)
  if (hasFeatured && hasVideos && !hasLinks) {
    const featuredColWidth =
      hasPrimaryVideos && hasSecondaryVideos && featuredItems.length === 1
        ? "w-[300px]"
        : "w-[360px]"
    return (
      <div className="w-full px-8 py-6">
        <div className="flex gap-8">
          <div className="flex-1 min-w-0">
            {renderVideoColumn()}
          </div>
          <div className={`${featuredColWidth} flex-shrink-0`}>
            <h3
              className={`font-bold text-sm ${hasPrimaryVideos && hasSecondaryVideos ? "mb-2.5" : "mb-4"}`}
              style={{ color: "var(--text-primary)" }}
            >
              {featuredTitle}
            </h3>
            <FeaturedSlider items={featuredItems} visible={2} />
          </div>
        </div>
      </div>
    )
  }

  // CASE 6: Links + Videos (no featured)
  if (hasLinks && hasVideos && !hasFeatured) {
    return (
      <div className="w-full px-8 py-6">
        <div className="flex gap-8">
          <div className="w-44 flex-shrink-0">
            <h3 className="font-bold text-sm mb-4" style={{ color: "var(--text-primary)" }}>{linksSectionTitle}</h3>
            <nav className="space-y-1">
              {links.map((link) => <MegamenuLinkItem key={link.id} link={link} />)}
            </nav>
          </div>
          <div className="flex-1 min-w-0">
            {renderVideoColumn()}
          </div>
        </div>
      </div>
    )
  }

  // CASE 7: All three - Links, Videos, Featured
  const isDualVideoLayout = hasPrimaryVideos && hasSecondaryVideos
  const case7FeaturedWidth =
    isDualVideoLayout && featuredItems.length === 1 ? "w-[290px]" : "w-[340px]"

  return (
    <div className="w-full px-8 py-6">
      <div className="flex gap-6">
        <div className="w-44 flex-shrink-0">
          <h3
            className={`font-bold text-sm ${isDualVideoLayout ? "mb-2.5" : "mb-4"}`}
            style={{ color: "var(--text-primary)" }}
          >
            {linksSectionTitle}
          </h3>
          <nav className="space-y-1">
            {links.map((link) => <MegamenuLinkItem key={link.id} link={link} />)}
          </nav>
        </div>
        <div className="flex-1 min-w-0">
          {renderVideoColumn()}
        </div>
        <div className={`${case7FeaturedWidth} flex-shrink-0`}>
          <h3
            className={`font-bold text-sm ${isDualVideoLayout ? "mb-2.5" : "mb-4"}`}
            style={{ color: "var(--text-primary)" }}
          >
            {featuredTitle}
          </h3>
          <FeaturedSlider items={featuredItems} visible={2} />
        </div>
      </div>
    </div>
  )
}

interface InfiniteCarouselProps<T> {
  items: T[]
  visible: number
  gapPx: number
  subtleArrows?: boolean
  getItemKey: (item: T) => string
  renderItem: (item: T) => React.ReactNode
}

// Carrusel infinito suave en ambas direcciones (← y →) sin salto visual ni teclas duplicadas
function InfiniteCarousel<T>({
  items,
  visible,
  gapPx,
  subtleArrows = false,
  getItemKey,
  renderItem,
}: InfiniteCarouselProps<T>) {
  const len = items.length
  const canScroll = len > visible
  const [state, setState] = useState<{ offset: number; shift: -1 | 0 | 1 }>({
    offset: 0,
    shift: 0,
  })
  const fallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingShiftRef = useRef<-1 | 0 | 1>(0)

  const clearFallbackTimer = () => {
    if (fallbackTimerRef.current) {
      clearTimeout(fallbackTimerRef.current)
      fallbackTimerRef.current = null
    }
  }

  useEffect(() => {
    return () => clearFallbackTimer()
  }, [])

  // Keep offset valid if the items array shrinks dynamically
  const safeOffset = len > 0 ? ((state.offset % len) + len) % len : 0

  if (!canScroll) {
    const cols = Math.max(1, Math.min(len, visible))
    return (
      <div
        className="grid"
        style={{
          gap: `${gapPx}px`,
          gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
        }}
      >
        {items.map((item) => (
          <div key={getItemKey(item)}>{renderItem(item)}</div>
        ))}
      </div>
    )
  }

  const commitSlide = () => {
    const activeShift = pendingShiftRef.current
    if (activeShift === 0) return
    pendingShiftRef.current = 0
    clearFallbackTimer()
    setState((prev) => ({
      offset: (prev.offset + activeShift + len) % len,
      shift: 0,
    }))
  }

  const triggerSlide = (direction: -1 | 1) => {
    if (pendingShiftRef.current !== 0) return
    pendingShiftRef.current = direction
    setState((prev) => ({
      offset: ((prev.offset % len) + len) % len,
      shift: direction,
    }))
    clearFallbackTimer()
    // Safety fallback if transitionend is skipped (e.g. prefers-reduced-motion)
    fallbackTimerRef.current = setTimeout(() => {
      commitSlide()
    }, 300)
  }

  const handleTransitionEnd = (e: React.TransitionEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || e.propertyName !== "transform") return
    commitSlide()
  }

  // Render 1 buffer slot on each side + `visible` visible slots = `visible + 2` slots
  const slotOffsets: number[] = []
  for (let s = -1; s <= visible; s++) {
    slotOffsets.push(s)
  }

  const slotWidthPercent = 100 / visible
  const translatePercent = -((1 + state.shift) * slotWidthPercent)
  const halfGap = gapPx / 2
  const arrowVisibilityClass = subtleArrows
    ? "opacity-70 group-hover/carousel:opacity-100"
    : "hover:opacity-90"

  return (
    <div className="relative group/carousel">
      <button
        type="button"
        onClick={() => triggerSlide(-1)}
        className={`absolute -left-3 top-1/2 -translate-y-1/2 z-10 w-7 h-7 flex items-center justify-center transition-opacity cursor-pointer ${arrowVisibilityClass}`}
        style={{ backgroundColor: "var(--brand-color)" }}
        aria-label="Previous"
      >
        <svg className="w-3 h-3" style={{ color: "var(--text-primary)" }} fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
        </svg>
      </button>

      <div className="overflow-hidden">
        <div style={{ marginLeft: `-${halfGap}px`, marginRight: `-${halfGap}px` }}>
          <div
            className="flex"
            onTransitionEnd={handleTransitionEnd}
            style={{
              transform: `translate3d(${translatePercent}%, 0, 0)`,
              transition:
                state.shift !== 0
                  ? "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)"
                  : "none",
              willChange: state.shift !== 0 ? "transform" : "auto",
            }}
          >
            {slotOffsets.map((slotOffset) => {
              const itemIndex = (safeOffset + slotOffset + len) % len
              const item = items[itemIndex]
              const baseKey = getItemKey(item)
              // When len === visible + 1, slot -1 and slot `visible` reference the same item
              const key =
                slotOffset === -1 && len <= visible + 1
                  ? `${baseKey}__clone-prev`
                  : baseKey

              return (
                <div
                  key={key}
                  className="shrink-0 box-border"
                  style={{
                    width: `${slotWidthPercent}%`,
                    paddingLeft: `${halfGap}px`,
                    paddingRight: `${halfGap}px`,
                  }}
                >
                  {renderItem(item)}
                </div>
              )
            })}
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => triggerSlide(1)}
        className={`absolute -right-3 top-1/2 -translate-y-1/2 z-10 w-7 h-7 flex items-center justify-center transition-opacity cursor-pointer ${arrowVisibilityClass}`}
        style={{ backgroundColor: "var(--brand-color)" }}
        aria-label="Next"
      >
        <svg className="w-3 h-3" style={{ color: "var(--text-primary)" }} fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
      </button>
    </div>
  )
}

// Video slider: 3 visibles a la vez, bucle infinito si hay 4+
function VideoSlider({
  videos,
  compact = false,
  subtleArrows = false,
}: {
  videos: MegamenuData["videos"]
  compact?: boolean
  subtleArrows?: boolean
}) {
  return (
    <InfiniteCarousel
      items={videos}
      visible={3}
      gapPx={16}
      subtleArrows={subtleArrows}
      getItemKey={(video) => video.id}
      renderItem={(video) => <MegamenuVideoCard video={video} compact={compact} />}
    />
  )
}

// Featured slider: muestra 2 o 3 a la vez según el ancho disponible, bucle infinito si hay más
function FeaturedSlider({ items, visible = 3 }: { items: FeaturedItem[]; visible?: number }) {
  return (
    <InfiniteCarousel
      items={items}
      visible={visible}
      gapPx={12}
      getItemKey={(item) => `${item.type}:${item.data.id}`}
      renderItem={(item) =>
        item.type === "performer" ? (
          <MegamenuPerformerCard performer={item.data} />
        ) : (
          <MegamenuProductCard product={item.data} />
        )
      }
    />
  )
}
