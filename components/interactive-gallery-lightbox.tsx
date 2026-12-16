"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import Image from "next/image"
import Link from "next/link"
import { useSession } from "next-auth/react"
import { motion, AnimatePresence } from "motion/react"
import { toast } from "sonner"
import {
  X,
  ChevronLeft,
  ChevronRight,
  Heart,
  Share2,
  Check,
  Play,
  MessageSquare,
  Send,
  Lock,
  Loader2,
  BadgeCheck,
  Eye,
} from "lucide-react"
import { useSubscription } from "@/hooks/use-subscription"
import { useAuthModal } from "@/components/auth/auth-modal-provider"
import {
  CommunityAuthorHeader,
  getHighlightedCommentSurfaceStyle,
} from "@/components/user-badge-strip"
import type { CommunityAuthor } from "@/lib/user-badges"
import { useLocale } from "@/components/locale-provider"
import { formatLocaleDate } from "@/lib/i18n/format"

export interface GalleryPerformerRef {
  id: string
  name: string
  slug: string
  verified?: boolean
}

export interface GalleryVideoContext {
  id: string
  slug: string
  title: string
  viewCount?: number
  favoriteCount?: number
  commentCount?: number
}

export interface GalleryLightboxItem {
  id: string
  imageUrl: string
  alt: string
  caption?: string | null
  source: "video" | "performer"
  performerPhotoId?: string | null
  performers: GalleryPerformerRef[]
  video?: GalleryVideoContext | null
  suggestedVideo?: {
    slug: string
    title: string
    isOnlyVideo: boolean
  } | null
  commentCount?: number
}

export interface LightboxCommentItem {
  id: string
  content: string
  likeCount?: number
  createdAt: string
  author: CommunityAuthor
  replies?: Array<{
    id: string
    content: string
    likeCount?: number
    createdAt: string
    author: CommunityAuthor
  }>
}

interface InteractiveGalleryLightboxProps {
  items: GalleryLightboxItem[]
  activeIndex: number | null
  onClose: () => void
  onChangeIndex: (nextIndex: number) => void
  /** When opened inside a video page, pass its slug so "Watch Video" scrolls to player & shares live comments */
  currentVideoSlug?: string
  /** Live comments from the parent video page so gallery & video comments stay in instant sync */
  sharedVideoComments?: LightboxCommentItem[]
  onVideoCommentAdded?: (comment: LightboxCommentItem) => void
}

function formatCompactCount(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`
  return String(count)
}

function formatCommentDate(iso: string, locale: string): string {
  return formatLocaleDate(iso, locale, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  })
}

export function InteractiveGalleryLightbox({
  items,
  activeIndex,
  onClose,
  onChangeIndex,
  currentVideoSlug,
  sharedVideoComments,
  onVideoCommentAdded,
}: InteractiveGalleryLightboxProps) {
  const { data: session } = useSession()
  const { locale } = useLocale()
  const { canComment, isAuthenticated, canExpandGalleries, planName } = useSubscription()
  const { openAuthModal } = useAuthModal()

  const isAdmin = Boolean((session?.user as { isAdmin?: boolean } | undefined)?.isAdmin)
  const effectiveCanComment = isAuthenticated && (canComment || isAdmin)

  const isOpen = canExpandGalleries && activeIndex !== null && items[activeIndex] !== undefined
  const activeItem = isOpen ? items[activeIndex] : null
  const total = items.length

  // Double-tap / double-click burst state
  const [showHeartBurst, setShowHeartBurst] = useState(false)
  const lastTapRef = useRef<number>(0)
  const heartTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Touch swipe navigation on image stage
  const touchStartX = useRef<number | null>(null)
  const touchStartY = useRef<number | null>(null)

  // Mobile sidebar/comments drawer toggle
  const [mobilePanelOpen, setMobilePanelOpen] = useState(false)

  // Share button feedback
  const [copiedId, setCopiedId] = useState<string | null>(null)

  // Favorite state cache keyed by "video:<id>" or "performer:<id>"
  const [favoriteState, setFavoriteState] = useState<Record<string, boolean>>({})
  const [favoriteDelta, setFavoriteDelta] = useState<Record<string, number>>({})
  const [togglingFavKey, setTogglingFavKey] = useState<string | null>(null)

  // Comments cache keyed by "video:<slug>" or "photo:<photoId>"
  const [commentsCache, setCommentsCache] = useState<Record<string, LightboxCommentItem[]>>({})
  const [loadingCommentsKey, setLoadingCommentsKey] = useState<string | null>(null)
  const [newComment, setNewComment] = useState("")
  const [submittingComment, setSubmittingComment] = useState(false)

  const handlePrev = useCallback(() => {
    if (activeIndex === null || total <= 1) return
    onChangeIndex((activeIndex - 1 + total) % total)
  }, [activeIndex, total, onChangeIndex])

  const handleNext = useCallback(() => {
    if (activeIndex === null || total <= 1) return
    onChangeIndex((activeIndex + 1) % total)
  }, [activeIndex, total, onChangeIndex])

  // Determine favorite target key for the active item (video preferred, else primary performer)
  const favTarget = activeItem
    ? activeItem.video
      ? { type: "video" as const, id: activeItem.video.id, key: `video:${activeItem.video.id}` }
      : activeItem.performers[0]
        ? {
            type: "performer" as const,
            id: activeItem.performers[0].id,
            key: `performer:${activeItem.performers[0].id}`,
          }
        : null
    : null

  // Determine comment thread target (video unified comments if video exists, else standalone PerformerPhoto comments)
  const commentTarget = activeItem
    ? activeItem.video?.slug
      ? {
          mode: "video" as const,
          slug: activeItem.video.slug,
          key: `video:${activeItem.video.slug}`,
          usesShared: Boolean(
            currentVideoSlug &&
              activeItem.video.slug === currentVideoSlug &&
              sharedVideoComments !== undefined
          ),
        }
      : activeItem.performerPhotoId
        ? {
            mode: "photo" as const,
            photoId: activeItem.performerPhotoId,
            key: `photo:${activeItem.performerPhotoId}`,
            usesShared: false,
          }
        : null
    : null

  // Sync URL ?photo=<id> for smart deep-link sharing without scrolling/reloading
  useEffect(() => {
    if (typeof window === "undefined") return
    const url = new URL(window.location.href)
    if (activeItem) {
      if (url.searchParams.get("photo") !== activeItem.id) {
        url.searchParams.set("photo", activeItem.id)
        window.history.replaceState(null, "", url.toString())
      }
    } else if (url.searchParams.has("photo")) {
      url.searchParams.delete("photo")
      window.history.replaceState(null, "", url.toString())
    }
  }, [activeItem])

  // Lock body scroll & keyboard navigation when open
  useEffect(() => {
    if (!isOpen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)

      if (e.key === "Escape") {
        onClose()
        return
      }
      if (isTyping) return
      if (e.key === "ArrowLeft") handlePrev()
      if (e.key === "ArrowRight") handleNext()
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [isOpen, onClose, handlePrev, handleNext])

  // Clean up heart timeout on unmount
  useEffect(() => {
    return () => {
      if (heartTimeoutRef.current) clearTimeout(heartTimeoutRef.current)
    }
  }, [])

  // Check favorite status for active item target
  const favKey = favTarget?.key ?? null
  const favType = favTarget?.type ?? null
  const favId = favTarget?.id ?? null

  useEffect(() => {
    if (!isOpen || !isAuthenticated || !favKey || !favType || !favId) return
    if (favoriteState[favKey] !== undefined) return

    let cancelled = false
    const param = favType === "video" ? `videoId=${favId}` : `performerId=${favId}`
    fetch(`/api/favorites/check?${param}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data && typeof data.isFavorite === "boolean") {
          setFavoriteState((prev) => ({ ...prev, [favKey]: data.isFavorite }))
        }
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [isOpen, isAuthenticated, favKey, favType, favId, favoriteState])

  // Fetch comments for active item when not using shared video comments
  const commentKey = commentTarget?.key ?? null
  const commentMode = commentTarget?.mode ?? null
  const commentSlug = commentTarget?.mode === "video" ? commentTarget.slug : null
  const commentPhotoId = commentTarget?.mode === "photo" ? commentTarget.photoId : null
  const commentUsesShared = commentTarget?.usesShared ?? false

  useEffect(() => {
    if (!isOpen || !commentKey || commentUsesShared) return
    if (commentsCache[commentKey] !== undefined) return

    let cancelled = false
    setLoadingCommentsKey(commentKey)

    const endpoint =
      commentMode === "video" && commentSlug
        ? `/api/videos/${commentSlug}/comments?limit=30&sort=recent`
        : commentMode === "photo" && commentPhotoId
          ? `/api/performers/photos/${commentPhotoId}/comments`
          : null

    if (!endpoint) {
      setLoadingCommentsKey(null)
      return
    }

    fetch(endpoint)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return
        const list = Array.isArray(data?.comments) ? data.comments : []
        setCommentsCache((prev) => ({ ...prev, [commentKey]: list }))
      })
      .catch(() => {
        if (!cancelled) {
          setCommentsCache((prev) => ({ ...prev, [commentKey]: [] }))
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingCommentsKey((curr) => (curr === commentKey ? null : curr))
        }
      })

    return () => {
      cancelled = true
    }
  }, [
    isOpen,
    commentKey,
    commentMode,
    commentSlug,
    commentPhotoId,
    commentUsesShared,
    commentsCache,
  ])

  const triggerHeartBurst = () => {
    setShowHeartBurst(true)
    if (heartTimeoutRef.current) clearTimeout(heartTimeoutRef.current)
    heartTimeoutRef.current = setTimeout(() => {
      setShowHeartBurst(false)
    }, 680)
  }

  const handleToggleFavorite = async (onlyAdd = false) => {
    if (!favTarget) return

    if (!isAuthenticated) {
      openAuthModal({
        view: "login",
        callbackUrl:
          typeof window !== "undefined" ? window.location.pathname + window.location.search : "/",
      })
      return
    }

    const currentlyFav = Boolean(favoriteState[favTarget.key])
    if (onlyAdd && currentlyFav) {
      triggerHeartBurst()
      return
    }
    if (togglingFavKey === favTarget.key) return

    const nextFav = !currentlyFav
    setTogglingFavKey(favTarget.key)
    setFavoriteState((prev) => ({ ...prev, [favTarget.key]: nextFav }))
    setFavoriteDelta((prev) => ({
      ...prev,
      [favTarget.key]: (prev[favTarget.key] ?? 0) + (nextFav ? 1 : -1),
    }))

    if (nextFav) triggerHeartBurst()

    try {
      const paramName = favTarget.type === "video" ? "videoId" : "performerId"
      const res = nextFav
        ? await fetch("/api/favorites", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ [paramName]: favTarget.id }),
          })
        : await fetch(`/api/favorites?${paramName}=${favTarget.id}`, {
            method: "DELETE",
          })

      if (!res.ok && res.status !== 409) {
        throw new Error("Could not update favorites")
      }

      toast.success(
        nextFav
          ? favTarget.type === "video"
            ? "Video saved to favorites"
            : "Performer saved to favorites"
          : "Removed from favorites"
      )
    } catch {
      // Revert optimistic update
      setFavoriteState((prev) => ({ ...prev, [favTarget.key]: currentlyFav }))
      setFavoriteDelta((prev) => ({
        ...prev,
        [favTarget.key]: (prev[favTarget.key] ?? 0) - (nextFav ? 1 : -1),
      }))
      toast.error("Could not update favorites")
    } finally {
      setTogglingFavKey(null)
    }
  }

  const handleImageDoubleClick = () => {
    triggerHeartBurst()
    handleToggleFavorite(true)
  }

  const handleStageTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return
    touchStartX.current = e.touches[0].clientX
    touchStartY.current = e.touches[0].clientY
  }

  const handleStageTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || touchStartY.current === null) return
    const touch = e.changedTouches[0]
    const dx = touch.clientX - touchStartX.current
    const dy = touch.clientY - touchStartY.current
    touchStartX.current = null
    touchStartY.current = null

    // Horizontal swipe -> navigate slides
    if (Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx > 0) handlePrev()
      else handleNext()
      return
    }

    // Minimal movement -> detect double-tap to like
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12) {
      const now = Date.now()
      if (now - lastTapRef.current < 300) {
        lastTapRef.current = 0
        handleImageDoubleClick()
      } else {
        lastTapRef.current = now
      }
    }
  }

  const handleShare = async () => {
    if (!activeItem || typeof window === "undefined") return
    const shareUrl = new URL(window.location.href)
    shareUrl.searchParams.set("photo", activeItem.id)
    const fullUrl = shareUrl.toString()

    try {
      await navigator.clipboard.writeText(fullUrl)
      setCopiedId(activeItem.id)
      toast.success("Direct photo link copied")
      setTimeout(() => {
        setCopiedId((curr) => (curr === activeItem.id ? null : curr))
      }, 2000)
    } catch {
      toast.error("Could not copy link")
    }
  }

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!commentTarget || !newComment.trim() || submittingComment) return

    if (!isAuthenticated) {
      openAuthModal({ view: "login" })
      return
    }
    if (!effectiveCanComment) {
      toast.error("Comments require a Gold subscription or higher")
      return
    }

    setSubmittingComment(true)
    try {
      const endpoint =
        commentTarget.mode === "video"
          ? `/api/videos/${commentTarget.slug}/comments`
          : `/api/performers/photos/${commentTarget.photoId}/comments`

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: newComment.trim() }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.comment) {
        throw new Error(data?.error || "Could not post comment")
      }

      const created: LightboxCommentItem = data.comment

      if (commentTarget.usesShared && onVideoCommentAdded) {
        onVideoCommentAdded(created)
      } else {
        setCommentsCache((prev) => ({
          ...prev,
          [commentTarget.key]: [created, ...(prev[commentTarget.key] ?? [])],
        }))
      }
      setNewComment("")
      toast.success("Comment posted")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not post comment")
    } finally {
      setSubmittingComment(false)
    }
  }

  const handleWatchVideoSamePage = () => {
    onClose()
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" })
    }
  }

  if (!isOpen || !activeItem) return null

  const activeComments: LightboxCommentItem[] = commentTarget
    ? commentTarget.usesShared
      ? sharedVideoComments ?? []
      : commentsCache[commentTarget.key] ?? []
    : []

  const isLoadingActiveComments = Boolean(
    commentTarget && !commentTarget.usesShared && loadingCommentsKey === commentTarget.key
  )

  const isFav = favTarget ? Boolean(favoriteState[favTarget.key]) : false
  const baseFavoriteCount =
    activeItem.video?.favoriteCount !== undefined
      ? activeItem.video.favoriteCount
      : undefined
  const displayFavoriteCount =
    baseFavoriteCount !== undefined && favTarget
      ? Math.max(0, baseFavoriteCount + (favoriteDelta[favTarget.key] ?? 0))
      : undefined

  const isSameVideoPage = Boolean(
    currentVideoSlug && activeItem.video?.slug === currentVideoSlug
  )

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm lg:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={activeItem.alt}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full h-full lg:max-w-[1400px] lg:h-[90vh] flex flex-col lg:flex-row overflow-hidden lg:border shadow-2xl"
        style={{
          backgroundColor: "var(--global-bg)",
          borderColor: "var(--border-color)",
          color: "var(--text-primary)",
          fontFamily: "var(--global-font)",
        }}
      >
        {/* Left / Main Photography Stage */}
        <div
          className="relative flex-1 flex flex-col min-h-0 select-none"
          style={{ backgroundColor: "var(--surface-bg)" }}
          onTouchStart={handleStageTouchStart}
          onTouchEnd={handleStageTouchEnd}
        >
          {/* Minimal top bar on media stage */}
          <div
            className="flex items-center justify-between px-4 sm:px-6 py-3 z-20 border-b"
            style={{
              backgroundColor: "var(--global-bg)",
              borderColor: "var(--border-color)",
            }}
          >
            <div
              className="flex items-center gap-2.5 text-xs tabular-nums min-w-0"
              style={{ color: "var(--text-muted)" }}
            >
              <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
                {(activeIndex ?? 0) + 1} / {total}
              </span>
              <span aria-hidden="true">·</span>
              <span className="truncate">
                {activeItem.source === "video"
                  ? currentVideoSlug && activeItem.video && activeItem.video.slug !== currentVideoSlug
                    ? "From Another Video"
                    : "Scene Gallery"
                  : "Performer Portfolio"}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* Mobile drawer toggle */}
              <button
                type="button"
                onClick={() => setMobilePanelOpen((v) => !v)}
                className="lg:hidden inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border transition-opacity hover:opacity-80 cursor-pointer min-h-[40px]"
                style={{
                  backgroundColor: "var(--surface-bg)",
                  borderColor: "var(--border-color)",
                  color: "var(--text-primary)",
                }}
              >
                <MessageSquare className="w-4 h-4" />
                <span className="tabular-nums">
                  {activeComments.length > 0
                    ? activeComments.length
                    : activeItem.video?.commentCount ?? activeItem.commentCount ?? 0}
                </span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center justify-center w-10 h-10 border transition-opacity hover:opacity-75 cursor-pointer"
                style={{
                  backgroundColor: "var(--surface-bg)",
                  borderColor: "var(--border-color)",
                  color: "var(--text-primary)",
                }}
                aria-label="Close gallery"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Center High-Res Photo Frame */}
          <div
            className="relative flex-1 flex items-center justify-center p-3 sm:px-16 sm:py-6 min-h-0"
            onDoubleClick={handleImageDoubleClick}
          >
            {total > 1 && (
              <button
                type="button"
                onClick={handlePrev}
                className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 z-20 items-center justify-center w-11 h-11 rounded-full border shadow-sm transition-transform hover:scale-105 cursor-pointer"
                style={{
                  backgroundColor: "var(--global-bg)",
                  borderColor: "var(--border-color)",
                  color: "var(--text-primary)",
                }}
                aria-label="Previous photo"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}

            <div className="relative w-full h-full flex items-center justify-center">
              <Image
                key={activeItem.id}
                src={activeItem.imageUrl}
                alt={activeItem.alt}
                fill
                sizes="(max-width: 1024px) 100vw, 70vw"
                className="object-contain"
                referrerPolicy="no-referrer"
                priority
              />

              {/* Instagram-style Double-Tap Heart Burst */}
              <AnimatePresence>
                {showHeartBurst && (
                  <motion.div
                    key="heart-burst"
                    initial={{ scale: 0.4, opacity: 0 }}
                    animate={{ scale: 1.15, opacity: 1 }}
                    exit={{ scale: 1.45, opacity: 0 }}
                    transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                    className="pointer-events-none absolute inset-0 flex items-center justify-center z-30"
                  >
                    <Heart
                      className="w-24 h-24 drop-shadow-[0_12px_28px_rgba(0,0,0,0.45)]"
                      style={{ color: "var(--brand-color, #FA4860)" }}
                      fill="var(--brand-color, #FA4860)"
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {total > 1 && (
              <button
                type="button"
                onClick={handleNext}
                className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 z-20 items-center justify-center w-11 h-11 rounded-full border shadow-sm transition-transform hover:scale-105 cursor-pointer"
                style={{
                  backgroundColor: "var(--global-bg)",
                  borderColor: "var(--border-color)",
                  color: "var(--text-primary)",
                }}
                aria-label="Next photo"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Mobile quick nav + quick actions bar */}
          <div
            className="lg:hidden flex items-center justify-between gap-3 px-4 py-3 border-t"
            style={{
              backgroundColor: "var(--global-bg)",
              borderColor: "var(--border-color)",
            }}
          >
            <div className="flex items-center gap-2">
              {total > 1 && (
                <>
                  <button
                    type="button"
                    onClick={handlePrev}
                    className="inline-flex items-center justify-center w-10 h-10 border cursor-pointer"
                    style={{
                      backgroundColor: "var(--surface-bg)",
                      borderColor: "var(--border-color)",
                      color: "var(--text-primary)",
                    }}
                    aria-label="Previous photo"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNext}
                    className="inline-flex items-center justify-center w-10 h-10 border cursor-pointer"
                    style={{
                      backgroundColor: "var(--surface-bg)",
                      borderColor: "var(--border-color)",
                      color: "var(--text-primary)",
                    }}
                    aria-label="Next photo"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              {favTarget && (
                <button
                  type="button"
                  onClick={() => handleToggleFavorite(false)}
                  className="inline-flex items-center gap-1.5 px-3 h-10 border text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: isFav
                      ? "color-mix(in srgb, var(--brand-color, #FA4860) 10%, var(--global-bg))"
                      : "var(--surface-bg)",
                    borderColor: isFav ? "var(--brand-color, #FA4860)" : "var(--border-color)",
                    color: isFav ? "var(--brand-color, #FA4860)" : "var(--text-primary)",
                  }}
                  aria-label={isFav ? "Remove favorite" : "Save favorite"}
                >
                  <Heart
                    className="w-4 h-4"
                    style={{ color: isFav ? "var(--brand-color, #FA4860)" : undefined }}
                    fill={isFav ? "var(--brand-color, #FA4860)" : "none"}
                  />
                  {displayFavoriteCount !== undefined && (
                    <span className="tabular-nums">{formatCompactCount(displayFavoriteCount)}</span>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={handleShare}
                className="inline-flex items-center justify-center w-10 h-10 border cursor-pointer"
                style={{
                  backgroundColor: "var(--surface-bg)",
                  borderColor: "var(--border-color)",
                  color: "var(--text-primary)",
                }}
                aria-label="Copy direct link"
              >
                {copiedId === activeItem.id ? (
                  <Check className="w-4 h-4" style={{ color: "var(--success-color, #16A34A)" }} />
                ) : (
                  <Share2 className="w-4 h-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setMobilePanelOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 h-10 text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: "var(--btn-primary-bg, var(--brand-color, #FA4860))",
                  color: "var(--btn-primary-text, #FFFFFF)",
                }}
              >
                <span>Details</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right Smart Sidebar (always visible on lg+, slide-over sheet on mobile) */}
        <aside
          className={`${
            mobilePanelOpen ? "fixed inset-x-0 bottom-0 top-14 z-40 flex" : "hidden lg:flex"
          } lg:static lg:w-[400px] xl:w-[430px] lg:h-full flex-col border-t lg:border-t-0 lg:border-l overflow-hidden`}
          style={{
            backgroundColor: "var(--global-bg)",
            borderColor: "var(--border-color)",
          }}
        >
          {/* Mobile Sheet Header */}
          <div
            className="lg:hidden flex items-center justify-between px-4 py-3 border-b"
            style={{ borderColor: "var(--border-color)" }}
          >
            <span className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
              Photo Details &amp; Comments
            </span>
            <button
              type="button"
              onClick={() => setMobilePanelOpen(false)}
              className="inline-flex items-center justify-center w-9 h-9 cursor-pointer"
              style={{ color: "var(--text-muted)" }}
              aria-label="Close details"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Context Header: Video Title, Performers, Watch CTA */}
          <div className="p-5 border-b space-y-4" style={{ borderColor: "var(--border-color)" }}>
            <div className="space-y-1.5">
              {activeItem.video ? (
                <h2
                  className="text-base font-bold leading-snug line-clamp-2"
                  style={{ color: "var(--text-primary)" }}
                >
                  {activeItem.video.title}
                </h2>
              ) : activeItem.caption ? (
                <h2
                  className="text-base font-bold leading-snug"
                  style={{ color: "var(--text-primary)" }}
                >
                  {activeItem.caption}
                </h2>
              ) : (
                <h2
                  className="text-base font-bold leading-snug"
                  style={{ color: "var(--text-primary)" }}
                >
                  {activeItem.performers[0]?.name || "Gallery Photo"}
                </h2>
              )}

              {/* Performers links */}
              {activeItem.performers.length > 0 && (
                <div
                  className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"
                  style={{ color: "var(--text-muted)" }}
                >
                  {activeItem.performers.map((performer, idx) => (
                    <span key={performer.id} className="inline-flex items-center gap-1">
                      <Link
                        href={`/performers/${performer.slug}`}
                        onClick={onClose}
                        className="inline-flex items-center gap-1 font-medium hover:underline transition-opacity hover:opacity-85"
                        style={{ color: "var(--link-color, var(--brand-color, #FA4860))" }}
                      >
                        <span>{performer.name}</span>
                        {performer.verified && (
                          <BadgeCheck
                            className="w-3.5 h-3.5 shrink-0"
                            style={{ color: "var(--pc-verified-color, #00aaff)" }}
                          />
                        )}
                      </Link>
                      {idx < activeItem.performers.length - 1 && (
                        <span aria-hidden="true">·</span>
                      )}
                    </span>
                  ))}
                </div>
              )}

              {/* Quiet unboxed metadata line */}
              <div
                className="flex items-center flex-wrap gap-2 pt-1 text-xs tabular-nums"
                style={{ color: "var(--text-muted)" }}
              >
                {activeItem.video?.viewCount !== undefined && (
                  <>
                    <span className="inline-flex items-center gap-1">
                      <Eye className="w-3.5 h-3.5" />
                      {formatCompactCount(activeItem.video.viewCount)} views
                    </span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span>
                  {activeComments.length > 0
                    ? activeComments.length
                    : activeItem.video?.commentCount ?? activeItem.commentCount ?? 0}{" "}
                  comments
                </span>
                {activeItem.caption && activeItem.video && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="truncate max-w-[180px]">{activeItem.caption}</span>
                  </>
                )}
              </div>
            </div>

            {/* Primary Conversion CTA: Watch Video (exact linked video or performer's video fallback) */}
            {activeItem.video ? (
              isSameVideoPage ? (
                <button
                  type="button"
                  onClick={handleWatchVideoSamePage}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold tracking-wide transition-opacity hover:opacity-90 cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: "var(--btn-primary-bg, var(--brand-color, #FA4860))",
                    color: "var(--btn-primary-text, #FFFFFF)",
                  }}
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Watch Video</span>
                </button>
              ) : (
                <Link
                  href={`/videos/${activeItem.video.slug}`}
                  onClick={onClose}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold tracking-wide transition-opacity hover:opacity-90 whitespace-nowrap"
                  style={{
                    backgroundColor: "var(--btn-primary-bg, var(--brand-color, #FA4860))",
                    color: "var(--btn-primary-text, #FFFFFF)",
                  }}
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Watch Video</span>
                </Link>
              )
            ) : activeItem.suggestedVideo ? (
              <div className="space-y-1.5">
                <Link
                  href={`/videos/${activeItem.suggestedVideo.slug}`}
                  onClick={onClose}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold tracking-wide transition-opacity hover:opacity-90 whitespace-nowrap"
                  style={{
                    backgroundColor: "var(--btn-primary-bg, var(--brand-color, #FA4860))",
                    color: "var(--btn-primary-text, #FFFFFF)",
                  }}
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>
                    {activeItem.suggestedVideo.isOnlyVideo ? "Watch Video" : "Watch Latest Video"}
                  </span>
                </Link>
                <p
                  className="text-[11px] truncate"
                  style={{ color: "var(--text-muted)" }}
                >
                  {activeItem.suggestedVideo.title}
                </p>
              </div>
            ) : null}

            {/* Action Bar: Favorite (Double-Tap synced) · Share Deep Link */}
            <div className={`grid gap-2 pt-1 ${favTarget ? "grid-cols-2" : "grid-cols-1"}`}>
              {favTarget && (
                <button
                  type="button"
                  onClick={() => handleToggleFavorite(false)}
                  disabled={togglingFavKey === favTarget.key}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border transition-opacity hover:opacity-85 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  style={{
                    borderColor: isFav ? "var(--brand-color, #FA4860)" : "var(--border-color)",
                    backgroundColor: isFav
                      ? "color-mix(in srgb, var(--brand-color, #FA4860) 10%, var(--global-bg))"
                      : "var(--surface-bg)",
                    color: isFav ? "var(--brand-color, #FA4860)" : "var(--text-primary)",
                  }}
                  title={
                    favTarget.type === "video"
                      ? "Save video to favorites (or double-tap photo)"
                      : "Save performer to favorites (or double-tap photo)"
                  }
                >
                  <Heart
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: isFav ? "var(--brand-color, #FA4860)" : undefined }}
                    fill={isFav ? "var(--brand-color, #FA4860)" : "none"}
                  />
                  <span className="tabular-nums">
                    {displayFavoriteCount !== undefined
                      ? formatCompactCount(displayFavoriteCount)
                      : isFav
                        ? "Saved"
                        : "Save"}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={handleShare}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border transition-opacity hover:opacity-85 cursor-pointer whitespace-nowrap"
                style={{
                  borderColor: "var(--border-color)",
                  backgroundColor: "var(--surface-bg)",
                  color: "var(--text-primary)",
                }}
                title="Copy direct link to this photo"
              >
                {copiedId === activeItem.id ? (
                  <>
                    <Check
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ color: "var(--success-color, #16A34A)" }}
                    />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Share</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Comments Header */}
          <div
            className="px-5 py-3 border-b flex items-center justify-between"
            style={{
              backgroundColor: "var(--surface-bg)",
              borderColor: "var(--border-color)",
            }}
          >
            <div
              className="flex items-center gap-2 text-xs font-semibold"
              style={{ color: "var(--text-primary)" }}
            >
              <MessageSquare className="w-3.5 h-3.5" style={{ color: "var(--text-muted)" }} />
              <span>
                {commentTarget?.mode === "video" ? "Video Comments" : "Photo Comments"}
              </span>
              <span className="font-normal tabular-nums" style={{ color: "var(--text-muted)" }}>
                ({activeComments.length})
              </span>
            </div>
            {commentTarget?.mode === "video" && (
              <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                Synced with video
              </span>
            )}
          </div>

          {/* Comments Scrollable Feed */}
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5 min-h-0">
            {!commentTarget ? (
              <p className="text-xs text-center py-8" style={{ color: "var(--text-muted)" }}>
                Comments are not available for this image.
              </p>
            ) : isLoadingActiveComments ? (
              <div className="py-10 flex justify-center">
                <Loader2 className="w-5 h-5 animate-spin" style={{ color: "var(--text-muted)" }} />
              </div>
            ) : activeComments.length === 0 ? (
              <div className="py-10 text-center space-y-1">
                <p className="text-xs font-medium" style={{ color: "var(--text-primary)" }}>
                  No comments yet.
                </p>
                <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                  {commentTarget.mode === "video"
                    ? "Start the conversation — your comment will also appear below the video."
                    : "Be the first to comment on this photo."}
                </p>
              </div>
            ) : (
              activeComments.map((comment) => {
                const highlightStyle = getHighlightedCommentSurfaceStyle(comment.author, false)
                return (
                  <div
                    key={comment.id}
                    className="p-3.5"
                    style={
                      highlightStyle ?? {
                        backgroundColor: "var(--surface-bg)",
                        border: "1px solid var(--border-color)",
                      }
                    }
                  >
                    <CommunityAuthorHeader
                      author={comment.author}
                      timestamp={formatCommentDate(comment.createdAt, locale)}
                      size="xs"
                      darkSurface={false}
                    />
                    <p
                      className="text-xs mt-2 leading-relaxed whitespace-pre-wrap break-words"
                      style={{
                        color: "color-mix(in srgb, var(--text-primary) 88%, transparent)",
                      }}
                    >
                      {comment.content}
                    </p>
                  </div>
                )
              })
            )}
          </div>

          {/* Comment Composer / Tier Gate */}
          {commentTarget && (
            <div
              className="p-4 border-t"
              style={{
                backgroundColor: "var(--global-bg)",
                borderColor: "var(--border-color)",
              }}
            >
              {effectiveCanComment ? (
                <form onSubmit={handleSubmitComment} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    placeholder={
                      commentTarget.mode === "video"
                        ? "Add a comment to this video..."
                        : "Add a comment..."
                    }
                    maxLength={1500}
                    className="flex-1 px-3 py-2.5 text-xs outline-none border"
                    style={{
                      backgroundColor: "var(--form-input-bg)",
                      borderColor: "var(--form-input-border)",
                      color: "var(--form-input-text)",
                    }}
                  />
                  <button
                    type="submit"
                    disabled={submittingComment || !newComment.trim()}
                    className="inline-flex items-center justify-center px-3.5 py-2.5 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-40 cursor-pointer"
                    style={{
                      backgroundColor: "var(--btn-primary-bg, var(--brand-color, #FA4860))",
                      color: "var(--btn-primary-text, #FFFFFF)",
                    }}
                    aria-label="Send comment"
                  >
                    {submittingComment ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                  </button>
                </form>
              ) : isAuthenticated ? (
                <div
                  className="flex items-center justify-between gap-3 p-3 border"
                  style={{
                    backgroundColor: "var(--surface-bg)",
                    borderColor: "var(--border-color)",
                  }}
                >
                  <div className="min-w-0">
                    <div
                      className="flex items-center gap-1.5 text-xs font-medium"
                      style={{ color: "var(--text-primary)" }}
                    >
                      <Lock
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: "var(--brand-color, #FA4860)" }}
                      />
                      <span>Gold+ required to comment</span>
                    </div>
                    <p className="text-[11px] mt-0.5 truncate" style={{ color: "var(--text-muted)" }}>
                      Current plan: {planName}
                    </p>
                  </div>
                  <Link
                    href="/suscripciones"
                    onClick={onClose}
                    className="px-3 py-1.5 text-xs font-semibold shrink-0 whitespace-nowrap transition-opacity hover:opacity-90"
                    style={{
                      backgroundColor: "var(--btn-primary-bg, var(--brand-color, #FA4860))",
                      color: "var(--btn-primary-text, #FFFFFF)",
                    }}
                  >
                    Upgrade
                  </Link>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    openAuthModal({
                      view: "register",
                      callbackUrl:
                        typeof window !== "undefined"
                          ? window.location.pathname + window.location.search
                          : "/",
                    })
                  }
                  className="w-full py-2.5 px-4 text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90"
                  style={{
                    backgroundColor: "var(--btn-primary-bg, var(--brand-color, #FA4860))",
                    color: "var(--btn-primary-text, #FFFFFF)",
                  }}
                >
                  Sign in to join the conversation
                </button>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
