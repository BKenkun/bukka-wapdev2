"use client"

import * as React from "react"
import Image from "next/image"

export interface AdminLoginGalleryCandidate {
  imageUrl: string
  performerName: string
  performerSlug?: string | null
  caption?: string | null
}

interface AdminLoginGalleryProps {
  candidates: AdminLoginGalleryCandidate[]
  className?: string
  showCaption?: boolean
  sizes?: string
  priority?: boolean
  autoRotateMs?: number
  galleryLabel?: string
}

export function AdminLoginGallery({
  candidates,
  className = "",
  showCaption = true,
  sizes = "(min-width: 1024px) 58vw, 100vw",
  priority = true,
  autoRotateMs = 0,
  galleryLabel = "Performer Gallery",
}: AdminLoginGalleryProps) {
  const [activeIndex, setActiveIndex] = React.useState(0)
  const [failedIndices, setFailedIndices] = React.useState<Set<number>>(() => new Set())

  const validIndices = React.useMemo(() => {
    const indices: number[] = []
    for (let i = 0; i < candidates.length; i++) {
      if (!failedIndices.has(i)) indices.push(i)
    }
    return indices
  }, [candidates.length, failedIndices])

  React.useEffect(() => {
    if (!autoRotateMs || autoRotateMs <= 0 || validIndices.length <= 1) return
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => {
        const pos = validIndices.indexOf(prev)
        if (pos === -1) return validIndices[0] ?? 0
        return validIndices[(pos + 1) % validIndices.length]
      })
    }, autoRotateMs)
    return () => window.clearInterval(timer)
  }, [autoRotateMs, validIndices])

  const current =
    validIndices.length > 0
      ? candidates[validIndices.includes(activeIndex) ? activeIndex : validIndices[0]]
      : null

  const currentIdx = current ? candidates.indexOf(current) : -1

  const handleImageError = () => {
    if (currentIdx === -1) return
    setFailedIndices((prev) => {
      const next = new Set(prev)
      next.add(currentIdx)
      return next
    })
  }

  return (
    <div
      className={`relative overflow-hidden select-none ${className}`}
      style={{ backgroundColor: "#0A0A0A" }}
    >
      {current ? (
        <>
          <Image
            key={current.imageUrl}
            src={current.imageUrl}
            alt={
              current.caption?.trim()
                ? `${current.performerName} — ${current.caption}`
                : `${current.performerName} gallery photograph`
            }
            fill
            priority={priority}
            sizes={sizes}
            referrerPolicy="no-referrer"
            onError={handleImageError}
            className="object-cover object-[50%_22%] transition-opacity duration-700"
          />

          {/* Measured scrim for photographic depth & caption legibility */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-black/10"
          />

          {/* Subtle editorial caption */}
          {showCaption && current.performerName && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-end justify-between px-6 pb-5 sm:px-8 sm:pb-7 lg:px-10 lg:pb-10">
              <div className="flex flex-col gap-1.5">
                <div
                  className="h-[2px] w-8"
                  style={{ backgroundColor: "var(--brand-color, #FA4860)" }}
                />
                <div className="flex items-center gap-2 text-xs tracking-wide text-white/85">
                  <span className="font-semibold text-white">
                    {current.performerName}
                  </span>
                  <span aria-hidden="true" className="text-white/50">
                    ·
                  </span>
                  <span className="text-white/75">{galleryLabel}</span>
                </div>
              </div>
              {validIndices.length > 1 && autoRotateMs > 0 && (
                <div className="hidden sm:flex items-center gap-1.5">
                  {validIndices.map((idx) => (
                    <span
                      key={idx}
                      aria-hidden="true"
                      className="h-1 transition-all duration-300"
                      style={{
                        width: idx === currentIdx ? "18px" : "6px",
                        backgroundColor:
                          idx === currentIdx
                            ? "var(--brand-color, #FA4860)"
                            : "rgba(255,255,255,0.35)",
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        /* Branded editorial fallback when no gallery images are available */
        <div
          className="absolute inset-0 flex flex-col justify-between p-10"
          style={{
            background:
              "radial-gradient(circle at 75% 25%, rgba(250, 72, 96, 0.16), transparent 55%), linear-gradient(135deg, #0D0D0F 0%, #17171A 100%)",
          }}
        >
          <div
            className="h-[2px] w-12"
            style={{ backgroundColor: "var(--sh-line-color, #00B1DE)" }}
          />
          <div className="space-y-2">
            <p className="text-xs font-medium tracking-widest uppercase text-white/60">
              Editorial Studio
            </p>
            <p
              className="text-3xl font-[900] tracking-tight text-white"
              style={{ fontFamily: "var(--global-font)" }}
            >
              BUKKAKERY
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
