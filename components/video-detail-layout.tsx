"use client"

import { useState, useEffect, useMemo, useRef } from "react"
import { useSession } from "next-auth/react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import Image from "next/image"
import { toast } from "sonner"
import { Lock, ChevronDown, ThumbsUp, ZoomIn, Play } from "lucide-react"
import { VideoGrid } from "./video-grid"
import { useSubscription } from "@/hooks/use-subscription"
import { useAuthModal } from "@/components/auth/auth-modal-provider"
import {
  InteractiveGalleryLightbox,
  type GalleryLightboxItem,
  type LightboxCommentItem,
} from "@/components/interactive-gallery-lightbox"
import {
  CommunityAuthorHeader,
  getHighlightedCommentSurfaceStyle,
} from "@/components/user-badge-strip"
import type { CommunityAuthor } from "@/lib/user-badges"
import { useLocale, useTranslations } from "@/components/locale-provider"
import { UgcTranslateButton } from "@/components/i18n/ugc-translate-button"
import { formatLocaleDate } from "@/lib/i18n/format"
import type { Translator } from "@/lib/i18n/translate"
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselPrevious,
  CarouselNext,
} from "@/components/ui/carousel"

type Author = CommunityAuthor

interface Reply {
  id: string
  content: string
  likeCount: number
  createdAt: string
  author: Author
}

interface Comment {
  id: string
  content: string
  likeCount: number
  createdAt: string
  author: Author
  replies: Reply[]
}

interface RelatedVideo {
  id: string
  slug: string
  title: string
  subtitle: string
  views: string
  likes: string
  imageUrl: string
  previewUrl?: string
  previewStartTime?: number
  previewEndTime?: number
  isVerified: boolean
  category?: string
  performers?: Array<{ name: string; slug: string }>
  publishedAt?: string
  comingSoon?: boolean
  releaseDate?: string | null
  isNew?: boolean
  minTierLevel?: number | null
  isDiamondExclusive?: boolean
  isLimitedEdition?: boolean
  limitedAccessUntil?: string | null
}

interface VideoDetailLayoutProps {
  galleryItems: GalleryLightboxItem[]
  videoId: string
  videoSlug: string
  comments: Comment[]
  commentCount: number
  categoryIds: string[]
}

type GalleryFilter = "all" | "this-video" | "other-videos" | "portfolio"

function formatTimeAgo(
  dateString: string,
  useRelative: boolean,
  locale: string,
  tCommon: Translator
): string {
  const date = new Date(dateString)
  if (Number.isNaN(date.getTime())) return ""
  if (!useRelative) {
    return formatLocaleDate(date, locale, {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    })
  }
  const now = new Date()
  const diffInSeconds = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 1000))

  if (diffInSeconds < 60) return tCommon("fewSecondsAgo")
  if (diffInSeconds < 3600) return tCommon("minAgo", { count: Math.floor(diffInSeconds / 60) })
  if (diffInSeconds < 86400) return tCommon("hoursAgo", { count: Math.floor(diffInSeconds / 3600) })
  if (diffInSeconds < 604800) return tCommon("daysAgo", { count: Math.floor(diffInSeconds / 86400) })
  return tCommon("weeksAgo", { count: Math.floor(diffInSeconds / 604800) })
}

function formatViews(views: number): string {
  if (views >= 1000000) return `${(views / 1000000).toFixed(1)}M`
  if (views >= 1000) return `${(views / 1000).toFixed(0)}K`
  return views.toString()
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="w-full py-2 my-8" style={{ backgroundColor: "var(--sh-bg)" }}>
      <div className="flex items-center gap-4">
        <div className="flex-1" style={{ height: "var(--sh-line-height)", backgroundColor: "var(--sh-line-color)" }} />
        <h2
          className="whitespace-nowrap leading-6"
          style={{
            color: "var(--sh-text)",
            fontSize: "var(--sh-font-size)",
            fontWeight: "var(--sh-font-weight)" as React.CSSProperties["fontWeight"],
            fontFamily: "var(--global-font)",
            textTransform: "var(--sh-text-transform)" as React.CSSProperties["textTransform"],
            letterSpacing: "var(--sh-letter-spacing)",
          }}
        >
          {children}
        </h2>
        <div className="flex-1" style={{ height: "var(--sh-line-height)", backgroundColor: "var(--sh-line-color)" }} />
      </div>
    </div>
  )
}

export function VideoDetailLayout({
  galleryItems,
  videoId,
  videoSlug,
  comments: initialComments,
  commentCount: _initialCommentCount,
  categoryIds,
}: VideoDetailLayoutProps) {
  const { data: session } = useSession()
  const router = useRouter()
  const { locale } = useLocale()
  const t = useTranslations("videos")
  const tCommon = useTranslations("common")
  const { canComment, canExpandGalleries, isAuthenticated, isLoading: authLoading, planName } = useSubscription()
  const { openAuthModal } = useAuthModal()
  const isAdmin = Boolean((session?.user as { isAdmin?: boolean } | undefined)?.isAdmin)
  const effectiveCanComment = isAuthenticated && (canComment || isAdmin)

  const [galleryFilter, setGalleryFilter] = useState<GalleryFilter>("all")
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const deepLinkHandledRef = useRef(false)

  const [commentFilter, setCommentFilter] = useState<"popular" | "new">("popular")
  const [comments, setComments] = useState<Comment[]>(initialComments)
  const [visibleCommentCount, setVisibleCommentCount] = useState(5)
  const [relatedVideos, setRelatedVideos] = useState<RelatedVideo[]>([])
  const [loadingVideos, setLoadingVideos] = useState(false)
  const [newComment, setNewComment] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [visibleVideoCount, setVisibleVideoCount] = useState(6)
  const [hasMounted, setHasMounted] = useState(false)
  const [translatedComments, setTranslatedComments] = useState<
    Record<string, { content: string; showingOriginal: boolean }>
  >({})

  useEffect(() => {
    setTranslatedComments({})
  }, [locale])

  const galleryCounts = useMemo(() => {
    let thisVideo = 0
    let otherVideos = 0
    let portfolio = 0
    for (const item of galleryItems) {
      if (item.source === "video" && item.video?.slug === videoSlug) {
        thisVideo++
      } else if (item.source === "video" && item.video && item.video.slug !== videoSlug) {
        otherVideos++
      } else {
        portfolio++
      }
    }
    return { thisVideo, otherVideos, portfolio }
  }, [galleryItems, videoSlug])

  const activeGroupsCount =
    (galleryCounts.thisVideo > 0 ? 1 : 0) +
    (galleryCounts.otherVideos > 0 ? 1 : 0) +
    (galleryCounts.portfolio > 0 ? 1 : 0)

  const filteredGalleryItems = useMemo(() => {
    if (galleryFilter === "all") return galleryItems
    if (galleryFilter === "this-video") {
      return galleryItems.filter(
        (item) => item.source === "video" && item.video?.slug === videoSlug
      )
    }
    if (galleryFilter === "other-videos") {
      return galleryItems.filter(
        (item) => item.source === "video" && item.video && item.video.slug !== videoSlug
      )
    }
    return galleryItems.filter((item) => item.source === "performer")
  }, [galleryItems, galleryFilter, videoSlug])

  useEffect(() => {
    setHasMounted(true)
  }, [])

  // Handle smart deep link ?photo=<id> on initial visit
  useEffect(() => {
    if (authLoading || deepLinkHandledRef.current || galleryItems.length === 0) return
    if (typeof window === "undefined") return
    const photoParam = new URLSearchParams(window.location.search).get("photo")
    if (!photoParam) return

    const matchIndex = galleryItems.findIndex((item) => item.id === photoParam)
    if (matchIndex === -1) return

    deepLinkHandledRef.current = true
    if (canExpandGalleries) {
      setGalleryFilter("all")
      setLightboxIndex(matchIndex)
    } else if (!isAuthenticated) {
      openAuthModal({
        view: "register",
        callbackUrl: `${window.location.pathname}?photo=${encodeURIComponent(photoParam)}`,
      })
    } else {
      toast.info(t("galleryUpgradeToast"), {
        action: {
          label: t("upgradePlanCta"),
          onClick: () => router.push("/my-account/subscription"),
        },
      })
    }
  }, [authLoading, isAuthenticated, canExpandGalleries, galleryItems, openAuthModal, router, t])

  // Fetch related videos
  useEffect(() => {
    setLoadingVideos(true)
    fetch(
      `/api/videos?limit=12&excludeId=${videoId}${categoryIds.length > 0 ? `&categoryIds=${categoryIds.join(",")}` : ""}`
    )
      .then((res) => res.json())
      .then((data) => {
        if (data.videos) {
          setRelatedVideos(
            data.videos.map(
              (v: {
                id: string
                slug: string
                title: string
                thumbnailUrl: string
                previewUrl?: string | null
                previewStartTime?: number
                previewEndTime?: number
                viewCount: number
                likeCount: number
                releaseDate?: string | null
                comingSoon?: boolean
                isNew?: boolean
                minTierPlan?: { level: number } | null
                isDiamondExclusive?: boolean
                isLimitedEdition?: boolean
                limitedAccessUntil?: string | null
                categories?: Array<{ name?: string; category?: { name: string } }>
                performers?: Array<{ name?: string; slug?: string; performer?: { name: string; slug: string } }>
              }) => {
                const mappedPerformers = (v.performers || [])
                  .map((p) => ({
                    name: p.name || p.performer?.name || "",
                    slug: p.slug || p.performer?.slug || "",
                  }))
                  .filter((p) => Boolean(p.name && p.slug))

                return {
                  id: v.id,
                  slug: v.slug,
                  title: v.title,
                  subtitle: mappedPerformers[0]?.name || "",
                  views: formatViews(v.viewCount),
                  likes: `${Math.min(99, Math.round((v.likeCount / Math.max(v.viewCount, 1)) * 100 + 80))}%`,
                  imageUrl: v.thumbnailUrl || "/placeholder-video.jpg",
                  previewUrl: v.previewUrl || undefined,
                  previewStartTime: v.previewStartTime,
                  previewEndTime: v.previewEndTime,
                  isVerified: true,
                  category: v.categories?.[0]?.name || v.categories?.[0]?.category?.name,
                  performers: mappedPerformers,
                  publishedAt: v.releaseDate ?? undefined,
                  comingSoon: Boolean(v.comingSoon),
                  releaseDate: v.releaseDate ?? null,
                  isNew: Boolean(v.isNew),
                  minTierLevel: v.minTierPlan?.level ?? 0,
                  isDiamondExclusive: v.isDiamondExclusive ?? false,
                  isLimitedEdition: v.isLimitedEdition ?? false,
                  limitedAccessUntil: v.limitedAccessUntil ?? null,
                }
              }
            )
          )
        }
      })
      .catch(console.error)
      .finally(() => setLoadingVideos(false))
  }, [videoId, categoryIds])

  const sortedComments = [...comments].sort((a, b) => {
    if (commentFilter === "popular") return b.likeCount - a.likeCount
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  })

  const displayedComments = sortedComments.slice(0, visibleCommentCount)

  const handleSubmitComment = async () => {
    if (!newComment.trim() || !session?.user || submitting) return

    setSubmitting(true)
    try {
      const res = await fetch(`/api/videos/${videoSlug}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: newComment }),
      })

      if (res.ok) {
        const data = await res.json()
        setComments((prev) => [data.comment, ...prev])
        setNewComment("")
      }
    } catch (error) {
      console.error("Error posting comment:", error)
    } finally {
      setSubmitting(false)
    }
  }

  const handleGalleryThumbClick = (index: number) => {
    const clicked = filteredGalleryItems[index]
    if (!clicked) return

    if (!isAuthenticated) {
      toast.info(t("galleryAuthToast"))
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
      toast.info(t("galleryUpgradeToast"), {
        action: {
          label: t("upgradePlanCta"),
          onClick: () => router.push("/my-account/subscription"),
        },
      })
      return
    }

    setLightboxIndex(index)
  }

  const handleLightboxCommentAdded = (created: LightboxCommentItem) => {
    setComments((prev) => [
      {
        id: created.id,
        content: created.content,
        likeCount: created.likeCount ?? 0,
        createdAt: created.createdAt,
        author: created.author,
        replies: [],
      },
      ...prev,
    ])
  }

  const displayedVideos = relatedVideos.slice(0, visibleVideoCount)

  return (
    <div className="w-full">
      {/* Section A: Independent Photo Gallery Section (always visible when photos exist) */}
      {galleryItems.length > 0 && (
        <section className="w-full">
          <SectionTitle>{t("galleryCount", { count: galleryItems.length })}</SectionTitle>

          <div className="w-full space-y-4">
            {/* Segmented source filters when multiple sources exist */}
            <div className="flex items-center justify-between flex-wrap gap-3 px-1 sm:px-12">
              {activeGroupsCount >= 2 ? (
                <div
                  className="inline-flex items-center flex-wrap gap-1 p-1 border"
                  style={{
                    backgroundColor: "var(--surface-bg, #141416)",
                    borderColor: "var(--border-color, #27272A)",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setGalleryFilter("all")}
                    className="px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap tabular-nums"
                    style={{
                      backgroundColor:
                        galleryFilter === "all" ? "var(--brand-color, #FA4860)" : "transparent",
                      color: galleryFilter === "all" ? "#FFFFFF" : "var(--text-muted)",
                    }}
                  >
                    {t("allCount", { count: galleryItems.length })}
                  </button>
                  {galleryCounts.thisVideo > 0 && (
                    <button
                      type="button"
                      onClick={() => setGalleryFilter("this-video")}
                      className="px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap tabular-nums"
                      style={{
                        backgroundColor:
                          galleryFilter === "this-video"
                            ? "var(--brand-color, #FA4860)"
                            : "transparent",
                        color: galleryFilter === "this-video" ? "#FFFFFF" : "var(--text-muted)",
                      }}
                    >
                      {t("thisVideoCount", { count: galleryCounts.thisVideo })}
                    </button>
                  )}
                  {galleryCounts.otherVideos > 0 && (
                    <button
                      type="button"
                      onClick={() => setGalleryFilter("other-videos")}
                      className="px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap tabular-nums"
                      style={{
                        backgroundColor:
                          galleryFilter === "other-videos"
                            ? "var(--brand-color, #FA4860)"
                            : "transparent",
                        color: galleryFilter === "other-videos" ? "#FFFFFF" : "var(--text-muted)",
                      }}
                    >
                      {t("otherVideosCount", { count: galleryCounts.otherVideos })}
                    </button>
                  )}
                  {galleryCounts.portfolio > 0 && (
                    <button
                      type="button"
                      onClick={() => setGalleryFilter("portfolio")}
                      className="px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap tabular-nums"
                      style={{
                        backgroundColor:
                          galleryFilter === "portfolio"
                            ? "var(--brand-color, #FA4860)"
                            : "transparent",
                        color: galleryFilter === "portfolio" ? "#FFFFFF" : "var(--text-muted)",
                      }}
                    >
                      {t("portfolioCount", { count: galleryCounts.portfolio })}
                    </button>
                  )}
                </div>
              ) : (
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                  {galleryCounts.thisVideo > 0
                    ? t("scenePhotoGallery")
                    : galleryCounts.otherVideos > 0
                      ? t("moreScenePhotos")
                      : t("portfolioPhotos")}
                </p>
              )}

              <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                {canExpandGalleries
                  ? t("galleryZoomHint")
                  : isAuthenticated
                    ? t("galleryUpgradeHint")
                    : t("gallerySignInHint")}
              </span>
            </div>

            <div className="w-full px-12">
              <Carousel
                key={galleryFilter}
                opts={{
                  align: "start",
                  loop: filteredGalleryItems.length > 3,
                }}
                className="w-full"
              >
                <CarouselContent className="-ml-4">
                  {filteredGalleryItems.map((item, index) => {
                    const isOtherVideo = Boolean(
                      item.source === "video" && item.video && item.video.slug !== videoSlug
                    )
                    return (
                      <CarouselItem
                        key={item.id}
                        className="basis-full sm:basis-1/2 md:basis-1/3 lg:basis-1/4 pl-4"
                      >
                        <button
                          type="button"
                          onClick={() => handleGalleryThumbClick(index)}
                          className="relative w-full aspect-[4/3] cursor-pointer group overflow-hidden block text-left"
                          style={{ backgroundColor: "var(--surface-bg, #1a1a1a)" }}
                          aria-label={item.alt}
                        >
                          <Image
                            src={item.imageUrl || "/placeholder.svg"}
                            alt={item.alt}
                            fill
                            referrerPolicy="no-referrer"
                            className="object-cover transition-transform duration-300 group-hover:scale-105"
                            sizes="(max-width: 768px) 100vw, (max-width: 1024px) 33vw, 25vw"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-between p-3">
                            <div className="flex justify-end">
                              {!canExpandGalleries && (
                                <span className="inline-flex items-center gap-1 px-2 py-1 bg-black/75 text-white text-[11px] font-medium">
                                  <Lock className="w-3 h-3" />
                                  {t("membersBadge")}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center justify-center flex-1">
                              {canExpandGalleries ? (
                                <ZoomIn className="w-7 h-7 text-white" />
                              ) : (
                                <Lock className="w-6 h-6 text-white" />
                              )}
                            </div>
                            {isOtherVideo && item.video ? (
                              <div className="flex items-center gap-1.5 text-white text-xs font-medium min-w-0">
                                <Play className="w-3.5 h-3.5 fill-current text-[#FA4860] shrink-0" />
                                <span className="truncate">{item.video.title}</span>
                              </div>
                            ) : (
                              <div className="text-[11px] text-zinc-200 truncate">
                                {item.source === "video"
                                  ? t("scenePhoto")
                                  : item.performers[0]?.name || t("portfolioPhoto")}
                              </div>
                            )}
                          </div>
                        </button>
                      </CarouselItem>
                    )
                  })}
                </CarouselContent>
                <CarouselPrevious
                  className="ml-2"
                  style={{
                    color: "var(--carousel-arrow-icon)",
                    backgroundColor: "var(--carousel-arrow-bg)",
                    borderColor: "var(--carousel-arrow-border)",
                    borderWidth: "var(--carousel-arrow-border-width)",
                    width: "var(--carousel-arrow-size)",
                    height: "var(--carousel-arrow-size)",
                    borderRadius: "var(--carousel-arrow-radius)",
                  }}
                />
                <CarouselNext
                  className="mr-2"
                  style={{
                    color: "var(--carousel-arrow-icon)",
                    backgroundColor: "var(--carousel-arrow-bg)",
                    borderColor: "var(--carousel-arrow-border)",
                    borderWidth: "var(--carousel-arrow-border-width)",
                    width: "var(--carousel-arrow-size)",
                    height: "var(--carousel-arrow-size)",
                    borderRadius: "var(--carousel-arrow-radius)",
                  }}
                />
              </Carousel>
            </div>
          </div>
        </section>
      )}

      {/* Section B: Always-Visible Comments Section */}
      <section className="w-full mt-12">
        <SectionTitle>{t("commentsCount", { count: comments.length })}</SectionTitle>

        <div className="space-y-6" style={{ fontFamily: "var(--global-font)" }}>
          {/* Sort bar */}
          <div className="flex items-center justify-between">
            <span className="text-xs tabular-nums" style={{ color: "var(--text-muted)" }}>
              {comments.length === 1
                ? t("commentSingular", { count: comments.length })
                : t("commentPlural", { count: comments.length })}
            </span>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => setCommentFilter("popular")}
                className="cursor-pointer px-3 py-1 text-xs transition-colors border-none"
                style={{
                  backgroundColor: commentFilter === "popular"
                    ? "color-mix(in srgb, var(--accent-color) 20%, transparent)"
                    : "transparent",
                  color: commentFilter === "popular" ? "var(--accent-color)" : "var(--text-muted)",
                  fontFamily: "var(--global-font)",
                }}
              >
                {t("popularFilter")}
              </button>
              <button
                type="button"
                onClick={() => setCommentFilter("new")}
                className="cursor-pointer px-3 py-1 text-xs transition-colors border-none"
                style={{
                  backgroundColor: commentFilter === "new"
                    ? "color-mix(in srgb, var(--accent-color) 20%, transparent)"
                    : "transparent",
                  color: commentFilter === "new" ? "var(--accent-color)" : "var(--text-muted)",
                  fontFamily: "var(--global-font)",
                }}
              >
                {t("newFilter")}
              </button>
            </div>
          </div>

          {/* Comment Input */}
          {effectiveCanComment ? (
            <div>
              <textarea
                placeholder={t("writeCommentPlaceholder")}
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                className="w-full min-h-[80px] p-4 resize-none outline-none text-sm"
                style={{
                  backgroundColor: "var(--form-input-bg)",
                  borderWidth: "1px",
                  borderStyle: "solid",
                  borderColor: "var(--form-input-border)",
                  color: "var(--form-input-text)",
                  fontFamily: "var(--global-font)",
                }}
              />
              <div className="flex items-center justify-between mt-2">
                <button
                  type="button"
                  onClick={handleSubmitComment}
                  disabled={submitting || !newComment.trim()}
                  className="btn-primary cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {submitting ? t("sending") : t("send")}
                </button>
              </div>
            </div>
          ) : isAuthenticated && !effectiveCanComment ? (
            <div
              className="w-full p-6 flex flex-col items-center gap-4 border"
              style={{
                background: "color-mix(in srgb, var(--surface-bg) 50%, transparent)",
                borderColor: "var(--border-color)",
              }}
            >
              <div className="flex items-center gap-3">
                <Lock className="w-5 h-5" style={{ color: "var(--accent-color)" }} />
                <p className="text-base font-semibold" style={{ color: "var(--text-primary)" }}>
                  {t("commentsRequireGold")}
                </p>
              </div>
              <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                {t("currentPlan", { plan: planName })}
              </p>
              <Link
                href="/suscripciones"
                className="btn-primary inline-block hover:opacity-80 transition-colors"
              >
                {t("upgradeSubscription")}
              </Link>
            </div>
          ) : (
            <div
              className="w-full p-6 text-center border"
              style={{
                background: "color-mix(in srgb, var(--surface-bg) 50%, transparent)",
                borderColor: "var(--border-color)",
              }}
            >
              <p style={{ color: "var(--text-muted)" }}>
                {t("logInToCommentPrefix")}{" "}
                <button
                  type="button"
                  onClick={() => openAuthModal({ view: "login" })}
                  className="hover:underline cursor-pointer bg-transparent border-none p-0"
                  style={{ color: "var(--link-color)" }}
                >
                  {t("logInLink")}
                </button>{" "}
                {t("logInToCommentSuffix")}
              </p>
            </div>
          )}

          {/* Comments List */}
          <div className="space-y-5">
            {displayedComments.length === 0 ? (
              <div className="text-center py-8" style={{ color: "var(--text-muted)" }}>
                {t("noCommentsYet")}
              </div>
            ) : (
              <>
                {displayedComments.map((comment) => {
                  const highlightStyle = getHighlightedCommentSurfaceStyle(comment.author)
                  const commentTranslation = translatedComments[comment.id]
                  const displayCommentContent =
                    commentTranslation && !commentTranslation.showingOriginal
                      ? commentTranslation.content
                      : comment.content
                  return (
                    <div
                      key={comment.id}
                      className="p-4 md:p-5 space-y-4"
                      style={
                        highlightStyle ?? {
                          backgroundColor: "var(--surface-bg)",
                          border: "1px solid var(--border-color)",
                        }
                      }
                    >
                      {/* Main comment — zero avatars, 2-line architectural header */}
                      <div className="min-w-0">
                        <CommunityAuthorHeader
                          author={comment.author}
                          timestamp={formatTimeAgo(comment.createdAt, hasMounted, locale, tCommon)}
                          size="sm"
                        />
                        <p
                          className="text-sm leading-relaxed mt-3 whitespace-pre-wrap break-words"
                          style={{ color: "color-mix(in srgb, var(--text-primary) 88%, transparent)" }}
                        >
                          {displayCommentContent}
                        </p>
                        <div className="flex items-center gap-4 mt-3">
                          <span
                            className="inline-flex items-center gap-1.5 text-xs tabular-nums"
                            style={{ color: "var(--text-muted)" }}
                          >
                            <ThumbsUp className="w-3.5 h-3.5" />
                            <span>{comment.likeCount}</span>
                          </span>
                          <UgcTranslateButton
                            entityType="COMMENT"
                            entityId={comment.id}
                            isTranslated={Boolean(commentTranslation)}
                            showingOriginal={Boolean(commentTranslation?.showingOriginal)}
                            onTranslated={(fields) => {
                              if (fields.content) {
                                setTranslatedComments((prev) => ({
                                  ...prev,
                                  [comment.id]: { content: fields.content, showingOriginal: false },
                                }))
                              }
                            }}
                            onToggleOriginal={() => {
                              setTranslatedComments((prev) => {
                                const current = prev[comment.id]
                                if (!current) return prev
                                return {
                                  ...prev,
                                  [comment.id]: {
                                    ...current,
                                    showingOriginal: !current.showingOriginal,
                                  },
                                }
                              })
                            }}
                          />
                        </div>
                      </div>

                      {/* Replies */}
                      {comment.replies.length > 0 && (
                        <div
                          className="pt-4 space-y-4"
                          style={{ borderTop: "1px solid var(--border-color)" }}
                        >
                          {comment.replies.map((reply) => {
                            const replyHighlight = getHighlightedCommentSurfaceStyle(reply.author)
                            const replyTranslation = translatedComments[reply.id]
                            const displayReplyContent =
                              replyTranslation && !replyTranslation.showingOriginal
                                ? replyTranslation.content
                                : reply.content
                            return (
                              <div
                                key={reply.id}
                                className="pl-4 md:pl-6 py-3 pr-3"
                                style={
                                  replyHighlight ?? {
                                    backgroundColor: "var(--global-bg)",
                                    border: "1px solid var(--border-color)",
                                  }
                                }
                              >
                                <CommunityAuthorHeader
                                  author={reply.author}
                                  timestamp={formatTimeAgo(reply.createdAt, hasMounted, locale, tCommon)}
                                  size="xs"
                                />
                                <p
                                  className="text-sm leading-relaxed mt-2.5 whitespace-pre-wrap break-words"
                                  style={{
                                    color: "color-mix(in srgb, var(--text-primary) 88%, transparent)",
                                  }}
                                >
                                  {displayReplyContent}
                                </p>
                                <div className="flex items-center gap-4 mt-2">
                                  <span
                                    className="inline-flex items-center gap-1 text-xs tabular-nums"
                                    style={{ color: "var(--text-muted)" }}
                                  >
                                    <ThumbsUp className="w-3 h-3" />
                                    <span>{reply.likeCount}</span>
                                  </span>
                                  <UgcTranslateButton
                                    entityType="COMMENT"
                                    entityId={reply.id}
                                    isTranslated={Boolean(replyTranslation)}
                                    showingOriginal={Boolean(replyTranslation?.showingOriginal)}
                                    onTranslated={(fields) => {
                                      if (fields.content) {
                                        setTranslatedComments((prev) => ({
                                          ...prev,
                                          [reply.id]: { content: fields.content, showingOriginal: false },
                                        }))
                                      }
                                    }}
                                    onToggleOriginal={() => {
                                      setTranslatedComments((prev) => {
                                        const current = prev[reply.id]
                                        if (!current) return prev
                                        return {
                                          ...prev,
                                          [reply.id]: {
                                            ...current,
                                            showingOriginal: !current.showingOriginal,
                                          },
                                        }
                                      })
                                    }}
                                  />
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                })}

                {sortedComments.length > visibleCommentCount && (
                  <div className="text-center pt-2">
                    <button
                      type="button"
                      onClick={() => setVisibleCommentCount(sortedComments.length)}
                      className="btn-secondary inline-flex items-center gap-2 cursor-pointer"
                    >
                      <ChevronDown className="w-4 h-4" />
                      {t("showAllComments", { count: sortedComments.length })}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </section>

      {/* Section C: Related Videos */}
      <section className="mt-16 mb-8">
        <SectionTitle>{t("relatedVideos")}</SectionTitle>
        {loadingVideos ? (
          <div className="text-center py-8" style={{ color: "var(--text-muted)" }}>
            {t("loadingVideos")}
          </div>
        ) : displayedVideos.length > 0 ? (
          <>
            <VideoGrid videos={displayedVideos} columns={3} />
            {relatedVideos.length > visibleVideoCount && (
              <div className="text-center pt-6">
                <button
                  type="button"
                  onClick={() => setVisibleVideoCount(relatedVideos.length)}
                  className="btn-secondary inline-flex items-center gap-2 cursor-pointer"
                >
                  <ChevronDown className="w-4 h-4" />
                  {tCommon("seeMore")}
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="text-center py-8" style={{ color: "var(--text-muted)" }}>
            {t("noRelatedVideos")}
          </div>
        )}
      </section>

      {/* Unified Interactive Gallery Lightbox (live-synced with this video & cross-linked to other videos) */}
      <InteractiveGalleryLightbox
        items={filteredGalleryItems}
        activeIndex={lightboxIndex}
        onClose={() => setLightboxIndex(null)}
        onChangeIndex={setLightboxIndex}
        currentVideoSlug={videoSlug}
        sharedVideoComments={comments}
        onVideoCommentAdded={handleLightboxCommentAdded}
      />
    </div>
  )
}
