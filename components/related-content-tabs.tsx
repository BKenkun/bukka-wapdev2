"use client"

import { useState, useEffect } from "react"
import { useSession } from "next-auth/react"
import Link from "next/link"
import { Flag, Lock, MessageSquare, ThumbsUp } from "lucide-react"
import { VideoGrid } from "./video-grid"
import { useSubscription } from "@/hooks/use-subscription"
import { ReportModal } from "@/components/report-modal"
import {
  CommunityAuthorHeader,
  getHighlightedCommentSurfaceStyle,
} from "@/components/user-badge-strip"
import type { CommunityAuthor } from "@/lib/user-badges"
import { useLocale, useTranslations } from "@/components/locale-provider"
import { formatLocaleDate } from "@/lib/i18n/format"
import type { Translator } from "@/lib/i18n/translate"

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

interface RelatedContentTabsProps {
  videoId: string
  videoSlug: string
  comments: Comment[]
  commentCount: number
  categoryIds: string[]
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

export function RelatedContentTabs({
  videoId,
  videoSlug,
  comments: initialComments,
  commentCount,
  categoryIds,
}: RelatedContentTabsProps) {
  const { data: session } = useSession()
  const { locale } = useLocale()
  const t = useTranslations("videos")
  const tCommon = useTranslations("common")
  const { canComment, isAuthenticated, planName } = useSubscription()
  const [activeTab, setActiveTab] = useState<"videos" | "comments">("videos")
  const [commentFilter, setCommentFilter] = useState<"popular" | "new">("popular")
  const [comments, setComments] = useState<Comment[]>(initialComments)
  const [relatedVideos, setRelatedVideos] = useState<RelatedVideo[]>([])
  const [loadingVideos, setLoadingVideos] = useState(false)
  const [newComment, setNewComment] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [reportTarget, setReportTarget] = useState<string | null>(null)
  const [hasMounted, setHasMounted] = useState(false)

  useEffect(() => {
    setHasMounted(true)
  }, [])

  // Fetch related videos when tab is activated
  useEffect(() => {
    if (activeTab === "videos" && relatedVideos.length === 0) {
      setLoadingVideos(true)
      // Fetch videos from same categories
      fetch(`/api/videos?limit=6&excludeId=${videoId}${categoryIds.length > 0 ? `&categoryIds=${categoryIds.join(",")}` : ""}`)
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
    }
  }, [activeTab, videoId, categoryIds, relatedVideos.length])

  // Sort comments based on filter
  const sortedComments = [...comments].sort((a, b) => {
    if (commentFilter === "popular") {
      return b.likeCount - a.likeCount
    }
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  })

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
        setComments([data.comment, ...comments])
        setNewComment("")
      }
    } catch (error) {
      console.error("Error posting comment:", error)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="w-full">
      {/* Tabs */}
      <div className="flex gap-8 mb-8">
        <button
          onClick={() => setActiveTab("videos")}
          className="cursor-pointer transition-colors"
          style={{
            color: activeTab === "videos" ? "var(--brand-color)" : "var(--text-primary)",
            fontFamily: "var(--global-font)",
            fontSize: "22px",
            fontWeight: 700,
            lineHeight: "48px",
          }}
        >
          {t("relatedVideos")}
        </button>
        <button
          onClick={() => setActiveTab("comments")}
          className="cursor-pointer transition-colors"
          style={{
            color: activeTab === "comments" ? "var(--brand-color)" : "var(--text-primary)",
            fontFamily: "var(--global-font)",
            fontSize: "22px",
            fontWeight: 700,
            lineHeight: "48px",
          }}
        >
          {t("comments")}
        </button>
      </div>

      {/* Content */}
      <div>
        {activeTab === "videos" && (
          <div>
            {loadingVideos ? (
              <div className="text-white text-center py-8">{t("loadingVideos")}</div>
            ) : relatedVideos.length > 0 ? (
              <VideoGrid videos={relatedVideos} />
            ) : (
              <div className="text-white/60 text-center py-8">{t("noRelatedVideos")}</div>
            )}
          </div>
        )}
        {activeTab === "comments" && (
          <div className="w-full" style={{ fontFamily: "var(--global-font)" }}>
            {/* Comment Count */}
            <div className="flex items-center gap-2 mb-8">
              <MessageSquare className="w-5 h-5" style={{ color: "var(--text-secondary)" }} />
              <span
                className="tabular-nums"
                style={{
                  color: "var(--text-secondary)",
                  fontFamily: "var(--global-font)",
                  fontSize: "20px",
                  fontWeight: 500,
                }}
              >
                {commentCount === 1
                  ? t("commentSingular", { count: commentCount })
                  : t("commentPlural", { count: commentCount })}
              </span>
            </div>

            {/* Filter Tabs */}
            <div className="flex gap-8 mb-4">
              <button
                onClick={() => setCommentFilter("popular")}
                className="cursor-pointer pb-2 relative"
                style={{
                  color: "var(--text-primary)",
                  fontFamily: "var(--global-font)",
                  fontSize: "16px",
                  fontWeight: 500,
                  lineHeight: "24px",
                }}
              >
                {t("popularFilter")}
                {commentFilter === "popular" && (
                  <div
                    className="absolute bottom-0 left-0 right-0"
                    style={{
                      height: "3px",
                      background: "var(--brand-color)",
                    }}
                  />
                )}
              </button>
              <button
                onClick={() => setCommentFilter("new")}
                className="cursor-pointer pb-2 relative"
                style={{
                  color: "var(--text-primary)",
                  fontFamily: "var(--global-font)",
                  fontSize: "16px",
                  fontWeight: 500,
                  lineHeight: "24px",
                }}
              >
                {t("newFilter")}
                {commentFilter === "new" && (
                  <div
                    className="absolute bottom-0 left-0 right-0"
                    style={{
                      height: "3px",
                      background: "var(--brand-color)",
                    }}
                  />
                )}
              </button>
            </div>

            {/* Divider */}
            <div className="w-full h-[1px] bg-white/10 mb-8" />

            {/* Comments List */}
            <div className="space-y-5">
              {sortedComments.length === 0 ? (
                <div className="text-center py-8" style={{ color: "var(--text-muted)" }}>
                  {t("noCommentsYet")}
                </div>
              ) : (
                sortedComments.map((comment) => {
                  const highlightStyle = getHighlightedCommentSurfaceStyle(comment.author)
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
                      {/* Main Comment */}
                      <div className="min-w-0">
                        <CommunityAuthorHeader
                          author={comment.author}
                          timestamp={formatTimeAgo(comment.createdAt, hasMounted, locale, tCommon)}
                          size="sm"
                        />
                        <p
                          className="mt-3 mb-3 text-sm leading-relaxed whitespace-pre-wrap break-words"
                          style={{
                            color: "var(--text-secondary)",
                            fontFamily: "var(--global-font)",
                          }}
                        >
                          {comment.content}
                        </p>
                        <div className="flex items-center gap-4">
                          <span
                            className="inline-flex items-center gap-1.5 text-sm font-medium tabular-nums"
                            style={{ color: "var(--accent-color)" }}
                          >
                            <ThumbsUp className="w-3.5 h-3.5" />
                            <span>{comment.likeCount}</span>
                          </span>
                          {session?.user && (
                            <button
                              type="button"
                              onClick={() => setReportTarget(comment.id)}
                              className="inline-flex items-center gap-1 cursor-pointer hover:opacity-70 transition-opacity"
                              style={{ color: "var(--text-muted)", fontSize: "12px" }}
                            >
                              <Flag className="w-3.5 h-3.5" />
                              <span>{t("report")}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Replies */}
                      {comment.replies.length > 0 && (
                        <div
                          className="pt-4 space-y-3"
                          style={{ borderTop: "1px solid var(--border-color)" }}
                        >
                          {comment.replies.map((reply) => {
                            const replyHighlight = getHighlightedCommentSurfaceStyle(reply.author)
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
                                  className="mt-2.5 mb-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words"
                                  style={{
                                    color: "var(--text-secondary)",
                                    fontFamily: "var(--global-font)",
                                  }}
                                >
                                  {reply.content}
                                </p>
                                <div className="flex items-center gap-4">
                                  <span
                                    className="inline-flex items-center gap-1.5 text-xs font-medium tabular-nums"
                                    style={{ color: "var(--accent-color)" }}
                                  >
                                    <ThumbsUp className="w-3 h-3" />
                                    <span>{reply.likeCount}</span>
                                  </span>
                                  {session?.user && (
                                    <button
                                      type="button"
                                      onClick={() => setReportTarget(reply.id)}
                                      className="inline-flex items-center gap-1 cursor-pointer hover:opacity-70 transition-opacity"
                                      style={{ color: "var(--text-muted)", fontSize: "11px" }}
                                    >
                                      <Flag className="w-3 h-3" />
                                      <span>{t("report")}</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                })
              )}
            </div>

            {/* Comment Input Section */}
            {isAuthenticated && canComment ? (
              <>
                <div
                  className="w-full p-5 mt-8"
                  style={{
                    backgroundColor: "var(--surface-bg)",
                    border: "1px solid var(--border-color)",
                  }}
                >
                  <input
                    type="text"
                    placeholder={t("writeCommentPlaceholder")}
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault()
                        handleSubmitComment()
                      }
                    }}
                    className="w-full bg-transparent outline-none"
                    style={{
                      color: "var(--text-primary)",
                      fontFamily: "var(--global-font)",
                      fontSize: "15px",
                      fontWeight: 400,
                    }}
                  />
                </div>

                {/* Enviar button */}
                <button
                  onClick={handleSubmitComment}
                  disabled={submitting || !newComment.trim()}
                  className="cursor-pointer mt-6 disabled:opacity-50 disabled:cursor-not-allowed"
                  style={{
                    background: "var(--brand-color)",
                    color: "var(--text-primary)",
                    fontFamily: "var(--global-font)",
                    fontSize: "18px",
                    fontWeight: 600,
                    padding: "12px 48px",
                    border: "none",
                  }}
                >
                  {submitting ? t("sending") : t("send")}
                </button>
              </>
            ) : isAuthenticated && !canComment ? (
              <div
                className="w-full p-6 mt-8 flex flex-col items-center gap-4"
                style={{
                  background: "rgba(107, 114, 128, 0.22)",
                  borderLeft: "4px solid var(--accent-color)",
                }}
              >
                <div className="flex items-center gap-3">
                  <Lock className="w-6 h-6" style={{ color: "var(--accent-color)" }} />
                  <p className="font-montserrat text-lg font-semibold" style={{ color: "var(--text-primary)" }}>
                    {t("commentsRequireGold")}
                  </p>
                </div>
                <p className="font-montserrat text-sm" style={{ color: "var(--text-muted)" }}>
                  {t("currentPlan", { plan: planName })}
                </p>
                <Link
                  href="/suscripciones"
                  className="mt-2 px-6 py-3 font-montserrat font-semibold hover:opacity-80 transition-colors"
                  style={{ backgroundColor: "var(--accent-color)", color: "var(--text-primary)" }}
                >
                  {t("upgradeSubscription")}
                </Link>
              </div>
            ) : (
              <div
                className="w-full p-6 text-center mt-8"
                style={{
                  background: "rgba(107, 114, 128, 0.22)",
                }}
              >
                <p className="font-montserrat" style={{ color: "var(--text-muted)" }}>
                  {t("logInToCommentPrefix")}{" "}
                  <Link href="/?login=true" className="hover:underline" style={{ color: "var(--accent-color)" }}>
                    {t("logInLink")}
                  </Link>{" "}
                  {t("logInToCommentSuffix")}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
      {/* Report Modal */}
      <ReportModal
        isOpen={!!reportTarget}
        onClose={() => setReportTarget(null)}
        itemType="VIDEO_COMMENT"
        itemId={reportTarget || ""}
      />
    </div>
  )
}

function formatViews(views: number): string {
  if (views >= 1000000) return `${(views / 1000000).toFixed(1)}M`
  if (views >= 1000) return `${(views / 1000).toFixed(0)}K`
  return views.toString()
}
