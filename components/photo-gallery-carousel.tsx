"use client"

import { useRef, useState, useEffect, useCallback, useMemo } from "react"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { ChevronLeft, ChevronRight, ZoomIn, MessageSquare, Play, Lock } from "lucide-react"
import { useSubscription } from "@/hooks/use-subscription"
import { useAuthModal } from "@/components/auth/auth-modal-provider"
import {
  InteractiveGalleryLightbox,
  type GalleryLightboxItem,
} from "@/components/interactive-gallery-lightbox"
import { useTranslations } from "@/components/locale-provider"

interface PhotoGalleryCarouselProps {
  items: GalleryLightboxItem[]
  performerName: string
}

export function PhotoGalleryCarousel({ items, performerName }: PhotoGalleryCarouselProps) {
  const router = useRouter()
  const tVideos = useTranslations("videos")
  const tPerformers = useTranslations("performers")
  const { isAuthenticated, canExpandGalleries, isLoading: authLoading } = useSubscription()
  const { openAuthModal } = useAuthModal()

  const sectionRef = useRef<HTMLElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  const [sourceFilter, setSourceFilter] = useState<"all" | "performer" | "video">("all")
  const [visibleRange, setVisibleRange] = useState<[number, number] | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const hasDragged = useRef(false)
  const dragStartX = useRef(0)
  const dragScrollLeft = useRef(0)

  const performerPhotosCount = useMemo(
    () => items.filter((i) => i.source === "performer").length,
    [items]
  )
  const videoPhotosCount = useMemo(
    () => items.filter((i) => i.source === "video").length,
    [items]
  )
  const hasMultipleSources = performerPhotosCount > 0 && videoPhotosCount > 0

  const filteredItems = useMemo(() => {
    if (sourceFilter === "all") return items
    return items.filter((item) => item.source === sourceFilter)
  }, [items, sourceFilter])

  const photoCount = filteredItems.length

  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(photoCount > 1)
  const [scrollProgress, setScrollProgress] = useState(0)
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const deepLinkHandledRef = useRef(false)

  // Deep-link ?photo=<id> auto-open on page load
  useEffect(() => {
    if (authLoading || deepLinkHandledRef.current || items.length === 0) return
    if (typeof window === "undefined") return
    const photoParam = new URLSearchParams(window.location.search).get("photo")
    if (!photoParam) return

    const matchIndex = items.findIndex((item) => item.id === photoParam)
    if (matchIndex === -1) return

    deepLinkHandledRef.current = true
    if (canExpandGalleries) {
      setSourceFilter("all")
      setLightboxIndex(matchIndex)
    } else if (!isAuthenticated) {
      openAuthModal({
        view: "register",
        callbackUrl: `${window.location.pathname}?photo=${encodeURIComponent(photoParam)}`,
      })
    } else {
      toast.info(tVideos("galleryUpgradeToast"), {
        action: {
          label: tVideos("upgradePlanCta"),
          onClick: () => router.push("/my-account/subscription"),
        },
      })
    }
  }, [authLoading, isAuthenticated, canExpandGalleries, items, openAuthModal, router, tVideos])

  // Reset horizontal scroll smoothly when switching filter
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollLeft = 0
    }
  }, [sourceFilter])

  const computeVisibility = useCallback(() => {
    const sectionEl = sectionRef.current
    const el = scrollRef.current
    if (!sectionEl || !el || photoCount === 0) return

    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth)
    setCanScrollLeft(el.scrollLeft > 4)
    setCanScrollRight(maxScroll > 4 && el.scrollLeft < maxScroll - 4)
    setScrollProgress(maxScroll > 0 ? Math.min(1, Math.max(0, el.scrollLeft / maxScroll)) : 0)

    const secRect = sectionEl.getBoundingClientRect()
    const verticalBuffer = 120
    const isVerticallyVisible =
      secRect.height > 0 &&
      secRect.bottom >= -verticalBuffer &&
      secRect.top <= window.innerHeight + verticalBuffer

    if (!isVerticallyVisible) {
      setVisibleRange((prev) => (prev === null ? prev : null))
      return
    }

    const horizontalBuffer = 120
    const viewLeft = el.scrollLeft - horizontalBuffer
    const viewRight = el.scrollLeft + el.clientWidth + horizontalBuffer

    let start = -1
    let end = -1
    const children = el.children
    for (let i = 0; i < children.length; i++) {
      const child = children[i] as HTMLElement
      const left = child.offsetLeft
      const right = left + child.offsetWidth
      if (right >= viewLeft && left <= viewRight) {
        if (start === -1) start = i
        end = i
      } else if (left > viewRight) {
        break
      }
    }

    if (start === -1 || end === -1) {
      setVisibleRange((prev) => (prev === null ? prev : null))
      return
    }

    setVisibleRange((prev) => {
      if (prev && prev[0] === start && prev[1] === end) return prev
      return [start, end]
    })
  }, [photoCount])

  useEffect(() => {
    const sectionEl = sectionRef.current
    const el = scrollRef.current
    if (!sectionEl || !el || photoCount === 0) return

    let rafId: number | null = null
    const scheduleCompute = () => {
      if (rafId !== null) return
      rafId = requestAnimationFrame(() => {
        rafId = null
        computeVisibility()
      })
    }

    scheduleCompute()
    el.addEventListener("scroll", scheduleCompute, { passive: true })
    window.addEventListener("scroll", scheduleCompute, { passive: true })
    window.addEventListener("resize", scheduleCompute, { passive: true })

    const io =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(() => scheduleCompute(), { rootMargin: "120px 0px" })
        : null
    io?.observe(sectionEl)

    const ro =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => scheduleCompute()) : null
    ro?.observe(el)

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId)
      el.removeEventListener("scroll", scheduleCompute)
      window.removeEventListener("scroll", scheduleCompute)
      window.removeEventListener("resize", scheduleCompute)
      io?.disconnect()
      ro?.disconnect()
    }
  }, [photoCount, computeVisibility, sourceFilter])

  const scroll = (direction: "left" | "right") => {
    const el = scrollRef.current
    if (!el) return
    const scrollAmount = el.clientWidth * 0.8
    el.scrollBy({
      left: direction === "left" ? -scrollAmount : scrollAmount,
      behavior: "smooth",
    })
  }

  const handleDragStart = (clientX: number) => {
    const el = scrollRef.current
    if (!el) return
    setIsDragging(true)
    hasDragged.current = false
    dragStartX.current = clientX
    dragScrollLeft.current = el.scrollLeft
  }

  const handleDragMove = (clientX: number) => {
    if (!isDragging) return
    const el = scrollRef.current
    if (!el) return
    const dx = clientX - dragStartX.current
    if (Math.abs(dx) > 5) hasDragged.current = true
    el.scrollLeft = dragScrollLeft.current - dx
  }

  const handleDragEnd = () => setIsDragging(false)

  const handlePhotoClick = (index: number) => {
    if (hasDragged.current) return
    const clicked = filteredItems[index]
    if (!clicked) return

    if (!isAuthenticated) {
      toast.info(tVideos("galleryAuthToast"))
      openAuthModal({
        view: "register",
        callbackUrl:
          typeof window !== "undefined"
            ? `${window.location.pathname}?photo=${encodeURIComponent(clicked.id)}`
            : "/",
      })
      return
    }

    if (!canExpandGalleries) {
      toast.info(tVideos("galleryUpgradeToast"), {
        action: {
          label: tVideos("upgradePlanCta"),
          onClick: () => router.push("/my-account/subscription"),
        },
      })
      return
    }

    setLightboxIndex(index)
  }

  const arrowStyle: React.CSSProperties = {
    width: "var(--carousel-arrow-size, 44px)",
    height: "var(--carousel-arrow-size, 44px)",
    backgroundColor: "var(--carousel-arrow-bg, #1A1A1A)",
    borderColor: "var(--carousel-arrow-border, #FA4860)",
    borderWidth: "var(--carousel-arrow-border-width, 2px)",
    borderStyle: "solid",
    borderRadius: "var(--carousel-arrow-radius, 50%)",
    color: "var(--carousel-arrow-icon, #FFFFFF)",
  }

  if (items.length === 0) return null

  return (
    <>
      {hasMultipleSources && (
        <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
          <div
            className="inline-flex items-center gap-1 p-1 border"
            style={{
              backgroundColor: "var(--surface-bg, #141416)",
              borderColor: "var(--border-color, #27272A)",
            }}
          >
            <button
              type="button"
              onClick={() => setSourceFilter("all")}
              className="px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor:
                  sourceFilter === "all" ? "var(--brand-color, #FA4860)" : "transparent",
                color: sourceFilter === "all" ? "#FFFFFF" : "var(--text-muted, #999999)",
              }}
            >
              {tVideos("allCount", { count: items.length })}
            </button>
            <button
              type="button"
              onClick={() => setSourceFilter("performer")}
              className="px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor:
                  sourceFilter === "performer" ? "var(--brand-color, #FA4860)" : "transparent",
                color: sourceFilter === "performer" ? "#FFFFFF" : "var(--text-muted, #999999)",
              }}
            >
              {tVideos("portfolioCount", { count: performerPhotosCount })}
            </button>
            <button
              type="button"
              onClick={() => setSourceFilter("video")}
              className="px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor:
                  sourceFilter === "video" ? "var(--brand-color, #FA4860)" : "transparent",
                color: sourceFilter === "video" ? "#FFFFFF" : "var(--text-muted, #999999)",
              }}
            >
              {tPerformers("fromVideosCount", { count: videoPhotosCount })}
            </button>
          </div>

          <span
            className="text-xs tabular-nums"
            style={{ color: "var(--text-muted, #999999)" }}
          >
            {canExpandGalleries
              ? tVideos("galleryZoomHint")
              : isAuthenticated
                ? tVideos("galleryUpgradeHint")
                : tVideos("gallerySignInHint")}
          </span>
        </div>
      )}

      <section ref={sectionRef} className="w-full relative group/carousel">
        {/* Left arrow */}
        {canScrollLeft && (
          <button
            type="button"
            onClick={() => scroll("left")}
            className="absolute left-2 sm:left-3 top-1/2 -translate-y-1/2 z-10 flex items-center justify-center backdrop-blur-sm transition-all cursor-pointer hover:scale-110"
            style={arrowStyle}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = "var(--carousel-arrow-hover-bg, #000000)"
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = "var(--carousel-arrow-bg, #1A1A1A)"
            }}
            aria-label={tPerformers("prevPhotosAria")}
          >
            <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" />
          </button>
        )}

        {/* Right arrow */}
        {canScrollRight && (
          <button
            type="button"
            onClick={() => scroll("right")}
            className="absolute right-2 sm:right-3 top-1/2 -translate-y-1/2 z-10 flex items-center justify-center backdrop-blur-sm transition-all cursor-pointer hover:scale-110"
            style={arrowStyle}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = "var(--carousel-arrow-hover-bg, #000000)"
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = "var(--carousel-arrow-bg, #1A1A1A)"
            }}
            aria-label={tPerformers("nextPhotosAria")}
          >
            <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6" />
          </button>
        )}

        {/* Scrollable container */}
        <div
          ref={scrollRef}
          className="relative flex gap-3 sm:gap-4 overflow-x-auto select-none"
          style={{
            scrollbarWidth: "none",
            msOverflowStyle: "none",
            cursor: isDragging ? "grabbing" : "grab",
            WebkitOverflowScrolling: "touch",
          }}
          onMouseDown={(e) => {
            e.preventDefault()
            handleDragStart(e.clientX)
          }}
          onMouseMove={(e) => handleDragMove(e.clientX)}
          onMouseUp={handleDragEnd}
          onMouseLeave={handleDragEnd}
          onTouchStart={(e) => handleDragStart(e.touches[0].clientX)}
          onTouchMove={(e) => handleDragMove(e.touches[0].clientX)}
          onTouchEnd={handleDragEnd}
        >
          {filteredItems.map((photo, index) => {
            const shouldMountImage =
              visibleRange !== null && index >= visibleRange[0] && index <= visibleRange[1]
            const cCount = photo.video?.commentCount ?? photo.commentCount ?? 0

            return (
              <div
                key={photo.id}
                data-photo-index={index}
                className="flex-shrink-0 w-[60vw] sm:w-[42vw] md:w-[32vw] lg:w-[25vw] xl:w-[20vw] 2xl:w-[17vw]"
                onClick={() => handlePhotoClick(index)}
              >
                <div
                  className="relative w-full aspect-[9/16] overflow-hidden group cursor-pointer"
                  style={{ backgroundColor: "var(--surface-bg, #1a1a1a)" }}
                >
                  {shouldMountImage && (
                    <Image
                      src={photo.imageUrl}
                      alt={photo.alt || `${performerName} photo ${index + 1}`}
                      fill
                      loading="eager"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="object-cover transition-transform duration-300 group-hover:scale-105"
                      sizes="(max-width: 768px) 60vw, (max-width: 1200px) 32vw, 20vw"
                    />
                  )}

                  {/* Hover scrim + affordance icon */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-between p-3 pointer-events-none">
                    <div className="flex justify-end">
                      {!canExpandGalleries && (
                        <span className="inline-flex items-center gap-1 px-2 py-1 bg-black/75 text-white text-[11px] font-medium">
                          <Lock className="w-3 h-3" />
                          {tVideos("membersBadge")}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-center flex-1">
                      {canExpandGalleries ? (
                        <ZoomIn className="w-7 h-7 text-white/95" />
                      ) : (
                        <Lock className="w-6 h-6 text-white/95" />
                      )}
                    </div>
                    {photo.video ? (
                      <div className="flex items-center gap-1.5 text-white text-xs font-medium min-w-0">
                        <Play className="w-3.5 h-3.5 fill-current text-[#FA4860] shrink-0" />
                        <span className="truncate">{photo.video.title}</span>
                      </div>
                    ) : (
                      <div className="h-4" />
                    )}
                  </div>

                  {/* Subtle bottom-right comment indicator when comments exist */}
                  {cCount > 0 && (
                    <div className="absolute bottom-2 right-2 px-2 py-0.5 bg-black/75 backdrop-blur-sm text-white text-[11px] font-medium flex items-center gap-1 pointer-events-none tabular-nums group-hover:opacity-0 transition-opacity">
                      <MessageSquare className="w-3 h-3" />
                      {cCount}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        {/* Hairline scroll progress bar & photo count */}
        {(canScrollLeft || canScrollRight) && (
          <div className="mt-3 flex items-center gap-3">
            <div
              className="flex-1 h-[2px] overflow-hidden"
              style={{ backgroundColor: "var(--border-color, #262626)" }}
            >
              <div
                className="h-full transition-all duration-150"
                style={{
                  width: `${Math.max(8, scrollProgress * 100)}%`,
                  backgroundColor: "var(--brand-color, #FA4860)",
                }}
              />
            </div>
            <span
              className="text-xs font-medium tabular-nums flex-shrink-0"
              style={{ color: "var(--text-muted, #999999)" }}
            >
              {tPerformers("photosCount", { count: photoCount })}
            </span>
          </div>
        )}
      </section>

      <InteractiveGalleryLightbox
        items={filteredItems}
        activeIndex={lightboxIndex}
        onClose={() => setLightboxIndex(null)}
        onChangeIndex={setLightboxIndex}
      />
    </>
  )
}
