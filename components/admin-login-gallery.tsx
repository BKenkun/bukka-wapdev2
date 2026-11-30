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
}

export function AdminLoginGallery({
  candidates,
  className = "",
  showCaption = true,
  sizes = "(min-width: 1024px) 58vw, 100vw",
  priority = true,
}: AdminLoginGalleryProps) {
  const [activeIndex, setActiveIndex] = React.useState(0)

  const current = candidates[activeIndex] ?? null

  const handleImageError = () => {
    if (activeIndex < candidates.length - 1) {
      setActiveIndex((prev) => prev + 1)
    } else {
      setActiveIndex(candidates.length)
    }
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
            className="object-cover object-[50%_22%]"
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
                  <span className="text-white/75">Performer Gallery</span>
                </div>
              </div>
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
