"use client"

import MuxPlayer from "@mux/mux-player-react"
import Link from "next/link"
import { useEffect, useState, useCallback, useRef, type ComponentRef } from "react"
import { useSession } from "next-auth/react"
import { useTranslations } from "@/components/locale-provider"
import { Loader2, Lock, AlertCircle, RotateCcw, X, ArrowRight } from "lucide-react"
import { useAuthModal } from "@/components/auth/auth-modal-provider"
import { useSubscription } from "@/hooks/use-subscription"
import type { VideoAccessLockConfig } from "@/lib/get-video-access-settings"

interface Subtitle {
  language: string
  label: string
  src: string
}

interface MuxVideoPlayerProps {
  videoId: string
  videoSlug: string
  playbackId: string
  title: string
  thumbnailUrl?: string
  subtitles?: Subtitle[]
  onProgress?: (seconds: number) => void
  onEnded?: () => void
  autoPlay?: boolean
  muted?: boolean
  loop?: boolean
  startTime?: number
  previewMode?: boolean
  previewDuration?: number
  locked?: boolean
  lockedMessage?: string
  requiredTier?: string
  viewerId?: string
  lockConfig?: VideoAccessLockConfig
  /** Show a subscription CTA overlay when the video finishes playing (for non-subscribers) */
  showEndScreenCta?: boolean
}

interface PlaybackTokenResponse {
  token: string | null
  configured?: boolean
  code?: string
  error?: string
}

async function fetchJsonWithRetry<T>(
  url: string,
  retries = 1
): Promise<{ ok: boolean; status: number; data: T | null; nonJson: boolean }> {
  let lastStatus = 0
  for (let attempt = 0; attempt <= retries; attempt++) {
    const response = await fetch(url, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    })
    lastStatus = response.status
    const contentType = response.headers.get("content-type") || ""

    if (contentType.includes("application/json")) {
      try {
        const data = (await response.json()) as T
        return { ok: response.ok, status: response.status, data, nonJson: false }
      } catch {
        // Fall through to retry if JSON body was truncated
      }
    }

    if (attempt < retries) {
      await new Promise((resolve) => setTimeout(resolve, 650))
    }
  }

  return { ok: false, status: lastStatus, data: null, nonJson: true }
}

export function MuxVideoPlayer({
  videoId,
  videoSlug,
  playbackId,
  title,
  thumbnailUrl,
  subtitles,
  onProgress,
  onEnded,
  autoPlay = false,
  muted = false,
  loop = false,
  startTime,
  previewMode = false,
  previewDuration = 30,
  locked = false,
  lockedMessage,
  requiredTier,
  viewerId,
  lockConfig,
  showEndScreenCta,
}: MuxVideoPlayerProps) {
  const [isHovering, setIsHovering] = useState(false)
  const [isEndCtaHovering, setIsEndCtaHovering] = useState(false)
  const [showEndedOverlay, setShowEndedOverlay] = useState(false)
  const playerRef = useRef<ComponentRef<typeof MuxPlayer>>(null)
  const { data: session } = useSession()
  const { openAuthModal } = useAuthModal()
  const { isPaidSubscriber, isAdmin } = useSubscription()
  const tVideos = useTranslations("videos")

  const shouldShowEndCta =
    !loop &&
    (showEndScreenCta !== undefined ? showEndScreenCta : !isPaidSubscriber && !isAdmin)

  // Use config values with fallbacks
  const config = {
    title: lockConfig?.title ?? "Access Denied",
    description: lockedMessage ?? lockConfig?.description ?? "This content requires a subscription",
    buttonText: lockConfig?.buttonText ?? "View Plans",
    buttonUrl: lockConfig?.buttonUrl ?? "/suscripciones",
    backgroundImage: lockConfig?.backgroundImage ?? null,
    overlaySize: lockConfig?.overlaySize ?? "normal",
    showTierBadge: lockConfig?.showTierBadge ?? true,
    // Title styling
    titleFontSize: lockConfig?.titleFontSize ?? "text-xl",
    titleFontWeight: lockConfig?.titleFontWeight ?? "font-bold",
    // Description styling
    descriptionFontSize: lockConfig?.descriptionFontSize ?? "text-base",
    descriptionFontWeight: lockConfig?.descriptionFontWeight ?? "font-normal",
    // Button styling
    buttonBgColor: lockConfig?.buttonBgColor ?? "#FA4860",
    buttonHoverBgColor: lockConfig?.buttonHoverBgColor ?? "#e03d53",
    buttonTextColor: lockConfig?.buttonTextColor ?? "#FFFFFF",
    buttonBorderRadius: lockConfig?.buttonBorderRadius ?? "rounded-none",
    buttonPaddingX: lockConfig?.buttonPaddingX ?? "px-6",
    buttonPaddingY: lockConfig?.buttonPaddingY ?? "py-3",
    // Tier badge — por defecto toma los colores definidos en Settings → Diseño → Videos
    tierBadgeTextColor: lockConfig?.tierBadgeTextColor ?? "var(--access-denied-text-color)",
    tierBadgeAccentColor: lockConfig?.tierBadgeAccentColor ?? "var(--access-denied-accent-color)",
  }
  const [playbackToken, setPlaybackToken] = useState<string>()
  const [thumbnailToken, setThumbnailToken] = useState<string>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string>()
  const [retryCount, setRetryCount] = useState(0)

  // Fetch playback tokens from server
  useEffect(() => {
    let cancelled = false

    async function fetchTokens() {
      try {
        setLoading(true)
        setError(undefined)

        const encodedSlug = encodeURIComponent(videoSlug)
        const streamResult = await fetchJsonWithRetry<PlaybackTokenResponse>(
          `/api/videos/${encodedSlug}/stream`,
          1
        )

        if (cancelled) return

        if (streamResult.nonJson || !streamResult.data) {
          throw new Error("Could not connect to the video server. Please try again.")
        }

        const data = streamResult.data

        if (!streamResult.ok || data.error || data.configured === false || !data.token) {
          throw new Error(data.error || "Failed to get playback token")
        }

        setPlaybackToken(data.token)

        // Fetch thumbnail token independently so a failure never breaks video playback
        try {
          const thumbResult = await fetchJsonWithRetry<{ token?: string | null }>(
            `/api/videos/${encodedSlug}/thumbnail-token`,
            0
          )
          if (!cancelled && thumbResult.ok && thumbResult.data?.token) {
            setThumbnailToken(thumbResult.data.token)
          }
        } catch {
          // Optional thumbnail token failed; poster fallback still works
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Error loading video")
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    if (!locked && playbackId) {
      fetchTokens()
    } else {
      setLoading(false)
    }

    return () => {
      cancelled = true
    }
  }, [videoSlug, playbackId, locked, retryCount])

  // Reset end-screen overlay whenever the video changes
  useEffect(() => {
    setShowEndedOverlay(false)
  }, [videoId, playbackId])

  const exitFullscreenIfNeeded = useCallback(() => {
    if (typeof document !== "undefined" && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {})
    }
  }, [])

  // Handle video ended: show subscription CTA for non-subscribers
  const handleEnded = useCallback(() => {
    if (shouldShowEndCta) {
      exitFullscreenIfNeeded()
      setShowEndedOverlay(true)
    }
    onEnded?.()
  }, [shouldShowEndCta, exitFullscreenIfNeeded, onEnded])

  const handlePlay = useCallback(() => {
    setShowEndedOverlay(false)
  }, [])

  const handleReplay = useCallback(() => {
    setShowEndedOverlay(false)
    const player = playerRef.current
    if (player) {
      try {
        player.currentTime = 0
        const playResult = player.play()
        if (playResult && typeof playResult.catch === "function") {
          playResult.catch(() => {})
        }
      } catch {
        // Ignore replay errors if browser blocks playback
      }
    }
  }, [])

  // Handle time update for progress tracking
  const handleTimeUpdate = useCallback(
    (event: Event) => {
      const target = event.target as HTMLVideoElement
      if (onProgress) {
        onProgress(target.currentTime)
      }

      // Preview mode: stop at preview duration
      if (previewMode && target.currentTime >= previewDuration) {
        target.pause()
        if (shouldShowEndCta) {
          exitFullscreenIfNeeded()
          setShowEndedOverlay(true)
        } else {
          target.currentTime = 0
        }
      }
    },
    [onProgress, previewMode, previewDuration, shouldShowEndCta, exitFullscreenIfNeeded]
  )

  // Loading state
  if (loading) {
    return (
      <div className="relative aspect-video bg-black flex items-center justify-center">
        <Loader2 className="w-12 h-12 animate-spin" style={{ color: "var(--brand-color)" }} />
      </div>
    )
  }

  // Locked state
  if (locked) {
    const bgImage = config.backgroundImage || thumbnailUrl
    return (
      <div className="relative aspect-video bg-black overflow-hidden">
        {bgImage && (
          <>
            <img
              src={bgImage}
              alt={title}
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-black/60" />
          </>
        )}
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center z-10">
          <div className="w-16 h-16 flex items-center justify-center" style={{ backgroundColor: "color-mix(in srgb, var(--brand-color) 20%, transparent)" }}>
            <Lock className="w-8 h-8" style={{ color: "var(--brand-color)" }} />
          </div>
          <div className="max-w-md space-y-4">
            <h3 className={`text-white ${config.titleFontSize} ${config.titleFontWeight}`}>
              {config.title}
            </h3>
            <p className={`text-white/80 ${config.descriptionFontSize} ${config.descriptionFontWeight}`}>
              {config.description}
            </p>
            {config.showTierBadge && requiredTier && (
              <p className="text-sm" style={{ color: config.tierBadgeTextColor }}>
                Requires a{" "}
                <span className="font-semibold" style={{ color: config.tierBadgeAccentColor }}>{requiredTier}</span>{" "}
                subscription or higher
              </p>
            )}
            {session?.user ? (
              <a
                href={config.buttonUrl}
                className={`inline-block mt-4 font-semibold transition-colors cursor-pointer ${config.buttonPaddingX} ${config.buttonPaddingY} ${config.buttonBorderRadius}`}
                style={{
                  backgroundColor: isHovering ? config.buttonHoverBgColor : config.buttonBgColor,
                  color: config.buttonTextColor,
                }}
                onMouseEnter={() => setIsHovering(true)}
                onMouseLeave={() => setIsHovering(false)}
              >
                {config.buttonText}
              </a>
            ) : (
              // Visitante sin cuenta: primero registro, después elegir plan
              <button
                type="button"
                onClick={() => openAuthModal({ view: "register", callbackUrl: config.buttonUrl })}
                className={`inline-block mt-4 font-semibold transition-colors cursor-pointer ${config.buttonPaddingX} ${config.buttonPaddingY} ${config.buttonBorderRadius}`}
                style={{
                  backgroundColor: isHovering ? config.buttonHoverBgColor : config.buttonBgColor,
                  color: config.buttonTextColor,
                }}
                onMouseEnter={() => setIsHovering(true)}
                onMouseLeave={() => setIsHovering(false)}
              >
                {config.buttonText}
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }

  // Error state
  if (error) {
    return (
      <div className="relative aspect-video bg-black flex flex-col items-center justify-center gap-4 p-6">
        <AlertCircle className="w-12 h-12 text-red-500" />
        <p className="text-white text-center">{error}</p>
        <button
          type="button"
          onClick={() => setRetryCount((c) => c + 1)}
          className="px-4 py-2 font-medium transition-colors cursor-pointer"
          style={{ backgroundColor: "var(--brand-color)", color: "var(--text-primary)" }}
        >
          Reintentar
        </button>
      </div>
    )
  }

  // No token available
  if (!playbackToken) {
    return (
      <div className="relative aspect-video bg-black flex items-center justify-center">
        <p style={{ color: "var(--text-muted)" }}>Video no disponible</p>
      </div>
    )
  }

  const endCtaHref =
    session?.user && config.buttonUrl === "/suscripciones"
      ? "/my-account/subscription"
      : config.buttonUrl

  return (
    <div className="relative aspect-video bg-black overflow-hidden">
      <style jsx global>{`
        mux-player::part(poster) {
          object-fit: cover !important;
        }
        mux-player::part(poster-layer) {
          background-size: cover !important;
          background-position: center !important;
        }
      `}</style>
      <MuxPlayer
        ref={playerRef}
        playbackId={playbackId}
        tokens={
          thumbnailToken
            ? { playback: playbackToken, thumbnail: thumbnailToken }
            : { playback: playbackToken }
        }
        envKey={process.env.NEXT_PUBLIC_MUX_DATA_ENV_KEY}
        metadata={{
          video_id: videoId,
          video_title: title,
          viewer_user_id: viewerId,
        }}
        poster={thumbnailUrl}
        primaryColor="#FA4860"
        secondaryColor="#000000"
        accentColor="#FA4860"
        autoPlay={autoPlay}
        muted={muted}
        loop={loop}
        startTime={startTime}
        onTimeUpdate={handleTimeUpdate}
        onPlay={handlePlay}
        onSeeking={handlePlay}
        onEnded={handleEnded}
        streamType="on-demand"
        style={{ width: "100%", height: "100%", ["--poster-object-fit" as string]: "cover" }}
      >
        {subtitles?.map((sub) => (
          <track
            key={sub.language}
            kind="subtitles"
            srcLang={sub.language}
            label={sub.label}
            src={sub.src}
          />
        ))}
      </MuxPlayer>

      {previewMode && !showEndedOverlay && (
        <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent p-4 pointer-events-none">
          <p className="text-white text-sm text-center">
            Vista previa - {previewDuration} segundos
          </p>
        </div>
      )}

      {/* Post-video subscription CTA overlay for non-subscribers */}
      {showEndedOverlay && shouldShowEndCta && (
        <div
          role="dialog"
          aria-modal="false"
          aria-label={tVideos("endCtaTitle")}
          className="absolute inset-0 z-20 flex flex-col items-center justify-center p-4 sm:p-6 md:p-8 text-center overflow-y-auto transition-opacity duration-200"
        >
          {thumbnailUrl && (
            <img
              src={thumbnailUrl}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover scale-105 blur-[3px] opacity-35 pointer-events-none"
            />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/85 to-black/75 pointer-events-none"
          />

          <button
            type="button"
            onClick={() => setShowEndedOverlay(false)}
            aria-label={tVideos("endCtaDismiss")}
            className="absolute top-3 right-3 z-20 w-10 h-10 flex items-center justify-center text-white/75 hover:text-white bg-black/50 hover:bg-black/80 border border-white/15 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="relative z-10 max-w-lg w-full flex flex-col items-center gap-2 sm:gap-3">
            <p
              className="text-xs sm:text-sm font-semibold tracking-wide"
              style={{ color: "var(--brand-color, #FA4860)" }}
            >
              {tVideos("endCtaKicker")}
            </p>
            <h3 className="text-base sm:text-xl md:text-2xl font-bold text-white leading-snug text-balance">
              {tVideos("endCtaTitle")}
            </h3>
            <p className="text-xs sm:text-sm text-white/80 max-w-md leading-relaxed line-clamp-2">
              {tVideos("endCtaDescription")}
            </p>

            <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 pt-1.5 sm:pt-2">
              <Link
                href={endCtaHref}
                className={`inline-flex items-center justify-center gap-2 px-4 py-2 sm:px-6 sm:py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${config.buttonBorderRadius}`}
                style={{
                  backgroundColor: isEndCtaHovering
                    ? config.buttonHoverBgColor
                    : config.buttonBgColor,
                  color: config.buttonTextColor,
                }}
                onMouseEnter={() => setIsEndCtaHovering(true)}
                onMouseLeave={() => setIsEndCtaHovering(false)}
              >
                <span>{tVideos("endCtaButton")}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </Link>

              <button
                type="button"
                onClick={handleReplay}
                className={`inline-flex items-center justify-center gap-2 px-3.5 py-2 sm:px-5 sm:py-2.5 text-xs sm:text-sm font-medium text-white bg-white/10 hover:bg-white/20 border border-white/25 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 ${config.buttonBorderRadius}`}
              >
                <RotateCcw className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span>{tVideos("endCtaReplay")}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// Componente simplificado para thumbnails
export function MuxThumbnail({
  playbackId,
  alt,
  className,
  time = 0,
}: {
  playbackId: string
  alt: string
  className?: string
  time?: number
}) {
  const thumbnailUrl = `https://image.mux.com/${playbackId}/thumbnail.jpg?time=${time}`

  return (
    <img
      src={thumbnailUrl}
      alt={alt}
      className={className}
      loading="lazy"
    />
  )
}

// Componente para GIF animado de preview
export function MuxAnimatedPreview({
  playbackId,
  alt,
  className,
  start = 0,
  end = 5,
}: {
  playbackId: string
  alt: string
  className?: string
  start?: number
  end?: number
}) {
  const gifUrl = `https://image.mux.com/${playbackId}/animated.gif?start=${start}&end=${end}`

  return (
    <img
      src={gifUrl}
      alt={alt}
      className={className}
      loading="lazy"
    />
  )
}
