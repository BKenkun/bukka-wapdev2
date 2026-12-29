"use client"

import * as React from "react"
import MuxPlayer from "@mux/mux-player-react"
import Link from "next/link"
import { AlertCircle, ExternalLink, Film, Loader2, Play, RotateCcw } from "lucide-react"
import { useTranslations } from "@/components/locale-provider"
import {
  formatVideoDuration,
  type ProductGalleryVideoItem,
} from "@/lib/product-media"

export interface ResolvedProductGalleryVideoItem extends ProductGalleryVideoItem {
  /** Pre-signed Mux thumbnail or custom poster URL resolved server-side */
  resolvedPosterUrl?: string | null
}

interface ProductVideoSlideProps {
  item: ResolvedProductGalleryVideoItem
  productSlug: string
  productName: string
  /** Whether this slide is currently visible in the carousel */
  isActive: boolean
  /** Start playing immediately (e.g. when opened in lightbox after clicking play) */
  startPlaying?: boolean
  /** Optional callback whenever playing state changes */
  onPlayingChange?: (playing: boolean) => void
  /** Compact mode for lightbox vs main product stage */
  inLightbox?: boolean
}

interface CachedTokenEntry {
  token: string | null
  thumbnailToken: string | null
  configured: boolean
  expiresAt: number
}

const TOKEN_CACHE_TTL_MS = 20 * 60 * 1000
const tokenCache = new Map<string, CachedTokenEntry>()

export function ProductVideoSlide({
  item,
  productSlug,
  productName,
  isActive,
  startPlaying = false,
  onPlayingChange,
  inLightbox = false,
}: ProductVideoSlideProps) {
  const tShop = useTranslations("shop")
  const [isPlaying, setIsPlaying] = React.useState(startPlaying)
  const [loadingToken, setLoadingToken] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [playbackToken, setPlaybackToken] = React.useState<string | null>(null)
  const [thumbnailToken, setThumbnailToken] = React.useState<string | null>(null)
  const [tokenReady, setTokenReady] = React.useState(item.source === "url")
  const [retryCount, setRetryCount] = React.useState(0)

  // Pause & reset when user navigates away from this slide
  React.useEffect(() => {
    if (!isActive && isPlaying) {
      setIsPlaying(false)
    }
  }, [isActive, isPlaying])

  React.useEffect(() => {
    onPlayingChange?.(isPlaying)
  }, [isPlaying, onPlayingChange])

  // Fetch signed Mux playback token lazily only when the user clicks Play
  React.useEffect(() => {
    if (!isPlaying || item.source !== "mux" || !item.muxPlaybackId) return

    let cancelled = false
    const playbackId = item.muxPlaybackId
    const cacheKey = `${productSlug}:${playbackId}`

    async function loadToken() {
      const cached = tokenCache.get(cacheKey)
      if (cached && cached.expiresAt > Date.now() && retryCount === 0) {
        setPlaybackToken(cached.token)
        setThumbnailToken(cached.thumbnailToken)
        setTokenReady(true)
        setError(null)
        return
      }

      setLoadingToken(true)
      setError(null)

      try {
        const res = await fetch(
          `/api/products/${encodeURIComponent(productSlug)}/media-token?playbackId=${encodeURIComponent(
            playbackId
          )}`,
          { cache: "no-store" }
        )
        const data = await res.json().catch(() => ({}))
        if (cancelled) return

        if (!res.ok) {
          throw new Error(data.error || tShop("videoUnavailable"))
        }

        const entry: CachedTokenEntry = {
          token: data.token ?? null,
          thumbnailToken: data.thumbnailToken ?? null,
          configured: Boolean(data.configured),
          expiresAt: Date.now() + TOKEN_CACHE_TTL_MS,
        }
        tokenCache.set(cacheKey, entry)
        setPlaybackToken(entry.token)
        setThumbnailToken(entry.thumbnailToken)
        setTokenReady(true)
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : tShop("videoUnavailable"))
        }
      } finally {
        if (!cancelled) {
          setLoadingToken(false)
        }
      }
    }

    loadToken()

    return () => {
      cancelled = true
    }
  }, [isPlaying, item.source, item.muxPlaybackId, productSlug, retryCount, tShop])

  const posterSrc = item.resolvedPosterUrl || item.posterUrl || undefined
  const durationLabel = formatVideoDuration(item.duration)
  const videoTitle = item.title || productName

  // Harmonious framing for vertical (9:16), horizontal (16:9), square, or auto videos
  const frameClassName = React.useMemo(() => {
    if (item.orientation === "vertical") {
      return inLightbox
        ? "h-full max-h-[82vh] aspect-[9/16] max-w-full mx-auto"
        : "h-full max-w-full aspect-[9/16] mx-auto"
    }
    if (item.orientation === "horizontal") {
      return inLightbox
        ? "w-full max-w-5xl aspect-video max-h-[82vh] my-auto mx-auto"
        : "w-full aspect-video max-h-full my-auto"
    }
    return "w-full h-full"
  }, [item.orientation, inLightbox])

  const handleStartPlay = (e: React.MouseEvent) => {
    e.stopPropagation()
    setError(null)
    setIsPlaying(true)
  }

  return (
    <div
      className="relative w-full h-full flex items-center justify-center overflow-hidden select-none"
      style={{ backgroundColor: "#0a0a0a" }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Subtle blurred ambient backdrop for vertical/horizontal letterboxing */}
      {posterSrc && !isPlaying && (
        <img
          src={posterSrc}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover scale-110 blur-2xl opacity-30 pointer-events-none"
        />
      )}

      <div className={`relative z-10 overflow-hidden bg-black flex items-center justify-center ${frameClassName}`}>
        {!isPlaying ? (
          <button
            type="button"
            onClick={handleStartPlay}
            className="group relative w-full h-full flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            aria-label={tShop("playVideo")}
          >
            {posterSrc ? (
              <img
                src={posterSrc}
                alt={videoTitle}
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-3 text-white/50">
                <Film className="w-12 h-12" />
              </div>
            )}

            {/* Subtle gradient scrim for legibility */}
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-black/20 transition-opacity duration-300 group-hover:from-black/80" />

            {/* Tactile Play CTA */}
            <div
              className="relative z-10 w-16 h-16 md:w-20 md:h-20 flex items-center justify-center transition-transform duration-200 group-hover:scale-105 shadow-2xl"
              style={{
                backgroundColor: "var(--brand-color, #FA4860)",
                color: "#FFFFFF",
              }}
            >
              <Play className="w-7 h-7 md:w-8 md:h-8 fill-current ml-1" />
            </div>

            {/* Clean unboxed bottom caption & duration */}
            {(item.title || durationLabel) && (
              <div className="absolute bottom-4 left-4 right-4 z-10 flex items-end justify-between gap-3 text-left pointer-events-none">
                {item.title ? (
                  <p className="text-sm font-medium text-white line-clamp-1 drop-shadow">
                    {item.title}
                  </p>
                ) : (
                  <span />
                )}
                {durationLabel && (
                  <span className="text-xs font-semibold text-white/90 tabular-nums shrink-0 drop-shadow">
                    {durationLabel}
                  </span>
                )}
              </div>
            )}
          </button>
        ) : loadingToken ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-3 bg-black text-white/80">
            <Loader2
              className="w-10 h-10 animate-spin"
              style={{ color: "var(--brand-color, #FA4860)" }}
            />
            <span className="text-xs font-medium tracking-wide">{tShop("loadingVideo")}</span>
          </div>
        ) : error ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-3 p-6 text-center bg-black text-white">
            <AlertCircle className="w-9 h-9 text-red-400" />
            <p className="text-sm text-white/85 max-w-xs">{error}</p>
            <button
              type="button"
              onClick={() => setRetryCount((c) => c + 1)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white cursor-pointer transition-opacity hover:opacity-90"
              style={{ backgroundColor: "var(--brand-color, #FA4860)" }}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {tShop("retryVideo")}
            </button>
          </div>
        ) : item.source === "mux" && item.muxPlaybackId && tokenReady ? (
          <MuxPlayer
            playbackId={item.muxPlaybackId}
            tokens={
              playbackToken
                ? thumbnailToken
                  ? { playback: playbackToken, thumbnail: thumbnailToken }
                  : { playback: playbackToken }
                : undefined
            }
            envKey={process.env.NEXT_PUBLIC_MUX_DATA_ENV_KEY}
            metadata={{
              video_id: item.linkedVideoId || item.id,
              video_title: videoTitle,
            }}
            poster={posterSrc}
            primaryColor="#FA4860"
            secondaryColor="#000000"
            accentColor="#FA4860"
            autoPlay
            playsInline
            streamType="on-demand"
            style={{
              width: "100%",
              height: "100%",
              ["--media-object-fit" as string]: "contain",
              ["--media-object-position" as string]: "center",
            }}
          />
        ) : item.source === "url" && item.videoUrl ? (
          <video
            src={item.videoUrl}
            poster={posterSrc}
            controls
            autoPlay
            playsInline
            className="w-full h-full object-contain bg-black"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-black text-white/60 text-sm">
            {tShop("videoUnavailable")}
          </div>
        )}
      </div>

      {/* Optional subtle link to full catalog video if linked */}
      {item.linkedVideoSlug && !isPlaying && (
        <Link
          href={`/videos/${item.linkedVideoSlug}`}
          onClick={(e) => e.stopPropagation()}
          className="absolute top-4 left-4 z-20 inline-flex items-center gap-1.5 text-xs font-medium text-white/90 hover:text-white bg-black/55 hover:bg-black/75 px-3 py-1.5 transition-colors"
        >
          <span>{tShop("watchFullVideo")}</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </Link>
      )}
    </div>
  )
}
