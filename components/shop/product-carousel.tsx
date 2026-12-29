"use client"

import { useRef, useState, useEffect, useCallback } from "react"
import { ProductCard, type ProductCardItem } from "@/components/shop/product-card"
import { useTranslations } from "@/components/locale-provider"

interface ProductCarouselProps {
  products: ProductCardItem[]
}

export function ProductCarousel({ products }: ProductCarouselProps) {
  const tCommon = useTranslations("common")
  const scrollRef = useRef<HTMLDivElement>(null)
  const [isDragging, setIsDragging] = useState(false)
  const hasDragged = useRef(false)
  const dragStartX = useRef(0)
  const dragScrollLeft = useRef(0)
  const isResetting = useRef(false)

  const items = products.length > 0 ? products : []
  const shouldLoop = items.length >= 4
  const renderedItems = shouldLoop ? [...items, ...items, ...items] : items

  const getSetWidth = useCallback(() => {
    const el = scrollRef.current
    if (!el || !shouldLoop || items.length === 0) return 0
    return el.scrollWidth / 3
  }, [items.length, shouldLoop])

  useEffect(() => {
    const el = scrollRef.current
    if (!el || !shouldLoop || items.length === 0) return
    requestAnimationFrame(() => {
      const setWidth = el.scrollWidth / 3
      el.scrollLeft = setWidth
    })
  }, [items.length, shouldLoop])

  const handleScroll = useCallback(() => {
    if (!shouldLoop || isResetting.current) return
    const el = scrollRef.current
    if (!el || items.length === 0) return

    const setWidth = getSetWidth()
    if (setWidth === 0) return

    if (el.scrollLeft >= setWidth * 2) {
      isResetting.current = true
      el.style.scrollBehavior = "auto"
      el.scrollLeft = el.scrollLeft - setWidth
      el.style.scrollBehavior = ""
      isResetting.current = false
    } else if (el.scrollLeft <= 0) {
      isResetting.current = true
      el.style.scrollBehavior = "auto"
      el.scrollLeft = el.scrollLeft + setWidth
      el.style.scrollBehavior = ""
      isResetting.current = false
    }
  }, [getSetWidth, items.length, shouldLoop])

  useEffect(() => {
    const el = scrollRef.current
    if (!el || !shouldLoop) return

    el.addEventListener("scroll", handleScroll, { passive: true })
    return () => {
      el.removeEventListener("scroll", handleScroll)
    }
  }, [handleScroll, shouldLoop])

  const scroll = (direction: "left" | "right") => {
    const el = scrollRef.current
    if (!el) return
    const scrollAmount = el.clientWidth * 0.75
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

  const handleDragEnd = () => {
    setIsDragging(false)
  }

  const handleClickCapture = (e: React.MouseEvent) => {
    if (hasDragged.current) {
      e.preventDefault()
      e.stopPropagation()
    }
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
    <section className="w-full relative group/carousel px-4 md:px-8 py-6">
      {items.length > 1 && (
        <>
          <button
            type="button"
            onClick={() => scroll("left")}
            className="absolute left-2 sm:left-3 top-[40%] -translate-y-1/2 z-20 flex items-center justify-center backdrop-blur-sm transition-all cursor-pointer hover:scale-110"
            style={arrowStyle}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor =
                "var(--carousel-arrow-hover-bg, #000000)"
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor =
                "var(--carousel-arrow-bg, #1A1A1A)"
            }}
            aria-label={tCommon("previous")}
          >
            <svg
              className="w-5 h-5 sm:w-6 sm:h-6"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2.5}
                d="M15 19l-7-7 7-7"
              />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => scroll("right")}
            className="absolute right-2 sm:right-3 top-[40%] -translate-y-1/2 z-20 flex items-center justify-center backdrop-blur-sm transition-all cursor-pointer hover:scale-110"
            style={arrowStyle}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor =
                "var(--carousel-arrow-hover-bg, #000000)"
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor =
                "var(--carousel-arrow-bg, #1A1A1A)"
            }}
            aria-label={tCommon("next")}
          >
            <svg
              className="w-5 h-5 sm:w-6 sm:h-6"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2.5}
                d="M9 5l7 7-7 7"
              />
            </svg>
          </button>
        </>
      )}

      <div
        ref={scrollRef}
        className="flex gap-5 sm:gap-6 overflow-x-auto select-none"
        style={{
          scrollbarWidth: "none",
          msOverflowStyle: "none",
          cursor: isDragging ? "grabbing" : "grab",
          WebkitOverflowScrolling: "touch",
        }}
        onMouseDown={(e) => {
          if ((e.target as HTMLElement).closest("button, a")) return
          e.preventDefault()
          handleDragStart(e.clientX)
        }}
        onMouseMove={(e) => handleDragMove(e.clientX)}
        onMouseUp={handleDragEnd}
        onMouseLeave={handleDragEnd}
        onTouchStart={(e) => handleDragStart(e.touches[0].clientX)}
        onTouchMove={(e) => handleDragMove(e.touches[0].clientX)}
        onTouchEnd={handleDragEnd}
        onClickCapture={handleClickCapture}
      >
        {renderedItems.map((product, index) => (
          <div
            key={`${product.id}-${shouldLoop ? Math.floor(index / items.length) : index}`}
            className="flex-shrink-0 w-[72vw] sm:w-[44vw] md:w-[30vw] lg:w-[23vw] xl:w-[21vw]"
          >
            <ProductCard product={product} />
          </div>
        ))}
      </div>
    </section>
  )
}
