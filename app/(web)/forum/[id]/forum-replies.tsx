"use client"

import { useState, useRef, useMemo, useEffect } from "react"
import Link from "next/link"
import { Flag, Heart, Lock, MessageSquare, Quote, Reply as ReplyIcon, Send, X } from "lucide-react"
import { toast } from "sonner"
import { ReportModal } from "@/components/report-modal"
import {
  CommunityAuthorHeader,
  getHighlightedCommentSurfaceStyle,
} from "@/components/user-badge-strip"
import { UgcTranslateButton } from "@/components/i18n/ugc-translate-button"
import { useLocale } from "@/components/locale-provider"
import type { CommunityAuthor } from "@/lib/user-badges"

interface Reply {
  id: string
  parentId?: string | null
  author: CommunityAuthor
  timeAgo: string
  content: string
  likeCount: number
  isLiked: boolean
}

interface ForumRepliesProps {
  replies: Reply[]
  postId: string
  postContent: string
  postAuthor: string
  postLikeCount: number
  isPostLiked: boolean
  isLocked: boolean
  userId?: string | null
}

export function ForumReplies({
  replies: initialReplies,
  postId,
  postContent,
  postAuthor,
  postLikeCount: initialPostLikeCount,
  isPostLiked: initialIsPostLiked,
  isLocked,
  userId,
}: ForumRepliesProps) {
  const [replies, setReplies] = useState(initialReplies)
  const [postLikeCount, setPostLikeCount] = useState(initialPostLikeCount)
  const [isPostLiked, setIsPostLiked] = useState(initialIsPostLiked)
  const [replyContent, setReplyContent] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [likingPostId, setLikingPostId] = useState<string | null>(null)
  const [likingReplyId, setLikingReplyId] = useState<string | null>(null)
  const [replyingToId, setReplyingToId] = useState<string | null>(null)
  const [inlineReplyContent, setInlineReplyContent] = useState("")
  const [quotedAuthor, setQuotedAuthor] = useState<string | null>(null)
  const [quotedContent, setQuotedContent] = useState<string | null>(null)
  const [reportTarget, setReportTarget] = useState<{
    type: "FORUM_POST" | "FORUM_REPLY"
    id: string
  } | null>(null)
  const { locale } = useLocale()
  const [translatedReplies, setTranslatedReplies] = useState<
    Record<string, { content: string; showingOriginal: boolean }>
  >({})
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const inlineTextareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    setTranslatedReplies({})
  }, [locale])

  const groupedReplies = useMemo(() => {
    const topLevel: Reply[] = []
    const childrenMap: Record<string, Reply[]> = {}
    replies.forEach((reply) => {
      if (!reply.parentId) {
        topLevel.push(reply)
      } else {
        if (!childrenMap[reply.parentId]) childrenMap[reply.parentId] = []
        childrenMap[reply.parentId].push(reply)
      }
    })
    return topLevel.map((parent) => ({ parent, children: childrenMap[parent.id] || [] }))
  }, [replies])

  const handlePostLike = async () => {
    if (!userId || likingPostId) return
    setLikingPostId(postId)
    try {
      const res = await fetch(`/api/forum/posts/${postId}/like`, { method: "POST" })
      if (res.ok) {
        const data = await res.json()
        setPostLikeCount(data.likeCount)
        setIsPostLiked(data.liked)
      }
    } catch {
      toast.error("Could not update like")
    } finally {
      setLikingPostId(null)
    }
  }

  const handleReplyLike = async (replyId: string) => {
    if (!userId || likingReplyId) return
    setLikingReplyId(replyId)
    try {
      const res = await fetch(`/api/forum/replies/${replyId}/like`, { method: "POST" })
      if (res.ok) {
        const data = await res.json()
        setReplies((prev) =>
          prev.map((r) =>
            r.id === replyId ? { ...r, likeCount: data.likeCount, isLiked: data.liked } : r
          )
        )
      }
    } catch {
      toast.error("Could not update like")
    } finally {
      setLikingReplyId(null)
    }
  }

  const handleQuotePost = () => {
    setQuotedAuthor(postAuthor)
    setQuotedContent(postContent.substring(0, 300) + (postContent.length > 300 ? "..." : ""))
    setReplyContent("")
    setReplyingToId(null)
    textareaRef.current?.focus()
    textareaRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })
  }

  const handleQuoteReply = (reply: Reply) => {
    setQuotedAuthor(reply.author.name)
    setQuotedContent(reply.content.substring(0, 300) + (reply.content.length > 300 ? "..." : ""))
    setReplyContent("")
    setReplyingToId(null)
    textareaRef.current?.focus()
    textareaRef.current?.scrollIntoView({ behavior: "smooth", block: "center" })
  }

  const cancelQuote = () => {
    setQuotedAuthor(null)
    setQuotedContent(null)
  }

  const handleReplyTo = (replyId: string) => {
    setReplyingToId(replyId)
    setInlineReplyContent("")
    setTimeout(() => {
      inlineTextareaRef.current?.focus()
    }, 100)
  }

  const handleSubmitReply = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!replyContent.trim() || isSubmitting) return
    setIsSubmitting(true)
    try {
      let finalContent = replyContent
      if (quotedAuthor && quotedContent) {
        finalContent = `> ${quotedAuthor} wrote:\n> ${quotedContent}\n\n${replyContent}`
      }
      const res = await fetch(`/api/forum/posts/${postId}/replies`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: finalContent, parentId: null }),
      })
      if (!res.ok) {
        const error = await res.json().catch(() => ({}))
        toast.error(error.error || "Error submitting reply")
        return
      }
      setReplyContent("")
      setQuotedAuthor(null)
      setQuotedContent(null)
      window.location.reload()
    } catch {
      toast.error("Error submitting reply")
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleSubmitInlineReply = async (parentId: string) => {
    if (!inlineReplyContent.trim() || isSubmitting) return
    setIsSubmitting(true)
    try {
      const res = await fetch(`/api/forum/posts/${postId}/replies`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: inlineReplyContent, parentId }),
      })
      if (!res.ok) {
        const error = await res.json().catch(() => ({}))
        toast.error(error.error || "Error submitting reply")
        return
      }
      setInlineReplyContent("")
      setReplyingToId(null)
      window.location.reload()
    } catch {
      toast.error("Error submitting reply")
    } finally {
      setIsSubmitting(false)
    }
  }

  const cancelInlineReply = () => {
    setReplyingToId(null)
    setInlineReplyContent("")
  }

  const renderReplyItem = (reply: Reply, isNested: boolean = false) => {
    const isReplyingToThis = replyingToId === reply.id
    const highlightStyle = getHighlightedCommentSurfaceStyle(reply.author)
    const replyTranslation = translatedReplies[reply.id]
    const displayContent =
      replyTranslation && !replyTranslation.showingOriginal
        ? replyTranslation.content
        : reply.content

    return (
      <div key={reply.id}>
        <div
          className={`p-4 md:p-5 ${isNested ? "pl-6 md:pl-10" : ""}`}
          style={
            isNested
              ? {
                  backgroundColor: highlightStyle?.backgroundColor ?? "var(--global-bg)",
                  borderTop: "1px solid var(--border-color)",
                }
              : highlightStyle
              ? { backgroundColor: highlightStyle.backgroundColor }
              : undefined
          }
        >
          {/* Reply Header — zero avatars, 2-line badge structure */}
          <div className="mb-3">
            <CommunityAuthorHeader
              author={reply.author}
              timestamp={reply.timeAgo}
              size={isNested ? "xs" : "sm"}
              profileHref={`/forum/perfil/${reply.author.id}`}
            />
          </div>

          {/* Reply Content */}
          <div className="mb-3.5">
            <p
              className="font-montserrat text-[14px] font-normal leading-[22px] whitespace-pre-wrap break-words"
              style={{ color: "var(--text-primary)" }}
            >
              {displayContent}
            </p>
          </div>

          {/* Reply Actions */}
          <div className="flex items-center gap-4 flex-wrap">
            <button
              type="button"
              onClick={() => handleReplyLike(reply.id)}
              disabled={!userId || likingReplyId === reply.id}
              className={`inline-flex items-center gap-1.5 font-montserrat text-[12px] font-medium tabular-nums transition-opacity ${
                !userId ? "opacity-50 cursor-not-allowed" : "cursor-pointer hover:opacity-75"
              }`}
              style={{ color: reply.isLiked ? "var(--brand-color)" : "var(--text-muted)" }}
            >
              <Heart
                className="w-3.5 h-3.5"
                fill={reply.isLiked ? "currentColor" : "none"}
              />
              <span>{reply.likeCount}</span>
            </button>

            {!isLocked && !isNested && (
              <button
                type="button"
                onClick={() => handleReplyTo(reply.id)}
                className="inline-flex items-center gap-1.5 font-montserrat text-[12px] font-medium cursor-pointer hover:opacity-75 transition-opacity"
                style={{
                  color: isReplyingToThis ? "var(--brand-color)" : "var(--text-secondary)",
                }}
              >
                <ReplyIcon className="w-3.5 h-3.5" />
                <span>Reply</span>
              </button>
            )}

            {!isLocked && (
              <button
                type="button"
                onClick={() => handleQuoteReply(reply)}
                className="inline-flex items-center gap-1.5 font-montserrat text-[12px] font-medium cursor-pointer hover:opacity-75 transition-opacity"
                style={{ color: "var(--text-secondary)" }}
              >
                <Quote className="w-3.5 h-3.5" />
                <span>Quote</span>
              </button>
            )}

            <UgcTranslateButton
              entityType="FORUM_REPLY"
              entityId={reply.id}
              isTranslated={Boolean(replyTranslation)}
              showingOriginal={Boolean(replyTranslation?.showingOriginal)}
              onTranslated={(fields) => {
                if (fields.content) {
                  setTranslatedReplies((prev) => ({
                    ...prev,
                    [reply.id]: { content: fields.content, showingOriginal: false },
                  }))
                }
              }}
              onToggleOriginal={() => {
                setTranslatedReplies((prev) => {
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
              className="font-montserrat"
            />

            {userId && (
              <button
                type="button"
                onClick={() => setReportTarget({ type: "FORUM_REPLY", id: reply.id })}
                className="inline-flex items-center gap-1.5 font-montserrat text-[12px] font-medium cursor-pointer hover:opacity-75 transition-opacity ml-auto"
                style={{ color: "var(--text-muted)" }}
              >
                <Flag className="w-3.5 h-3.5" />
                <span>Report</span>
              </button>
            )}
          </div>
        </div>

        {/* Inline Reply Form */}
        {isReplyingToThis && !isNested && (
          <div
            className="px-4 md:px-5 pb-5 pt-4"
            style={{
              backgroundColor: "var(--global-bg)",
              borderTop: "1px solid var(--border-color)",
            }}
          >
            <div className="flex items-center gap-2 mb-2.5">
              <ReplyIcon className="w-3.5 h-3.5" style={{ color: "var(--brand-color)" }} />
              <span
                className="font-montserrat text-[12px] font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                Replying to{" "}
                <strong style={{ color: "var(--text-primary)" }}>{reply.author.name}</strong>
              </span>
              <button
                type="button"
                onClick={cancelInlineReply}
                className="ml-auto hover:opacity-75 transition-opacity cursor-pointer"
                style={{ color: "var(--text-muted)" }}
                aria-label="Cancel reply"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              ref={inlineTextareaRef}
              value={inlineReplyContent}
              onChange={(e) => setInlineReplyContent(e.target.value)}
              placeholder={userId ? "Write your reply..." : "Sign in to reply..."}
              disabled={!userId}
              className="w-full p-3 font-montserrat text-[14px] min-h-[84px] focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
              style={{
                backgroundColor: "var(--form-input-bg, var(--surface-bg))",
                border: "1px solid var(--form-input-border, var(--border-color))",
                color: "var(--form-input-text, var(--text-primary))",
              }}
            />
            <div className="flex justify-end gap-2.5 mt-3">
              <button
                type="button"
                onClick={cancelInlineReply}
                className="btn-secondary px-4 py-2 text-[13px] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleSubmitInlineReply(reply.id)}
                disabled={isSubmitting || !inlineReplyContent.trim() || !userId}
                className="btn-primary px-4 py-2 text-[13px] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {isSubmitting ? "Submitting..." : "Post Reply"}
              </button>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <>
      {/* Post Actions Bar */}
      <div
        className="px-5 md:px-7 py-3.5"
        style={{
          backgroundColor: "var(--surface-bg)",
          borderLeft: "1px solid var(--border-color)",
          borderRight: "1px solid var(--border-color)",
          borderBottom: "1px solid var(--border-color)",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-5 flex-wrap">
            <button
              type="button"
              onClick={handlePostLike}
              disabled={!userId || !!likingPostId}
              className={`inline-flex items-center gap-1.5 font-montserrat text-[13px] font-medium tabular-nums transition-opacity ${
                !userId ? "opacity-50 cursor-not-allowed" : "cursor-pointer hover:opacity-75"
              }`}
              style={{ color: isPostLiked ? "var(--brand-color)" : "var(--text-primary)" }}
            >
              <Heart
                className="w-4 h-4"
                fill={isPostLiked ? "currentColor" : "none"}
                style={{ color: isPostLiked ? "var(--brand-color)" : "var(--text-muted)" }}
              />
              <span>
                {postLikeCount}{" "}
                <span className="hidden sm:inline">
                  {postLikeCount === 1 ? "Like" : "Likes"}
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={handleQuotePost}
              disabled={isLocked}
              className={`inline-flex items-center gap-1.5 font-montserrat text-[13px] font-medium transition-opacity ${
                isLocked ? "opacity-50 cursor-not-allowed" : "cursor-pointer hover:opacity-75"
              }`}
              style={{ color: "var(--text-primary)" }}
            >
              <Quote className="w-4 h-4" style={{ color: "var(--text-muted)" }} />
              <span>Quote</span>
            </button>

            <span
              className="inline-flex items-center gap-1.5 font-montserrat text-[13px] font-medium tabular-nums"
              style={{ color: "var(--text-secondary)" }}
            >
              <MessageSquare className="w-4 h-4" style={{ color: "var(--text-muted)" }} />
              <span>
                {replies.length}{" "}
                <span className="hidden sm:inline">
                  {replies.length === 1 ? "Reply" : "Replies"}
                </span>
              </span>
            </span>
          </div>

          {userId && (
            <button
              type="button"
              onClick={() => setReportTarget({ type: "FORUM_POST", id: postId })}
              className="inline-flex items-center gap-1.5 font-montserrat text-[13px] font-medium cursor-pointer hover:opacity-75 transition-opacity"
              style={{ color: "var(--text-muted)" }}
            >
              <Flag className="w-4 h-4" />
              <span>Report</span>
            </button>
          )}
        </div>

        {!userId && (
          <p className="text-xs mt-2 font-montserrat" style={{ color: "var(--text-muted)" }}>
            <Link
              href="/?login=true"
              className="font-semibold hover:underline"
              style={{ color: "var(--brand-color)" }}
            >
              Sign in
            </Link>{" "}
            to like and participate in the discussion.
          </p>
        )}
      </div>

      {/* Replies Heading */}
      <div className="flex items-baseline justify-between mt-8 mb-4">
        <h2
          className="font-montserrat text-[16px] md:text-[18px] font-bold tabular-nums"
          style={{ color: "var(--text-primary)" }}
        >
          {replies.length} {replies.length === 1 ? "Comment" : "Comments"}
        </h2>
      </div>

      {groupedReplies.length > 0 ? (
        <div className="flex flex-col gap-4">
          {groupedReplies.map((group) => (
            <div
              key={group.parent.id}
              style={{
                backgroundColor: "var(--surface-bg)",
                border: "1px solid var(--border-color)",
              }}
            >
              {renderReplyItem(group.parent, false)}
              {group.children.length > 0 && (
                <div>{group.children.map((child) => renderReplyItem(child, true))}</div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div
          className="p-8 text-center"
          style={{
            backgroundColor: "var(--surface-bg)",
            border: "1px solid var(--border-color)",
          }}
        >
          <p className="font-montserrat text-[14px]" style={{ color: "var(--text-muted)" }}>
            No replies yet. Be the first to share your thoughts.
          </p>
        </div>
      )}

      {/* Main Reply Form */}
      {!isLocked ? (
        <form
          id="forum-reply-form"
          onSubmit={handleSubmitReply}
          className="mt-6 p-5 md:p-6"
          style={{
            backgroundColor: "var(--surface-bg)",
            border: "1px solid var(--border-color)",
          }}
        >
          <h3
            className="font-montserrat text-[15px] font-bold mb-4"
            style={{ color: "var(--text-primary)" }}
          >
            {quotedAuthor ? "Reply with quote" : "Write a comment"}
          </h3>

          {quotedAuthor && quotedContent && (
            <div
              className="mb-4 p-3.5 md:p-4"
              style={{
                backgroundColor: "var(--global-bg)",
                border: "1px solid var(--border-color)",
              }}
            >
              <div className="flex items-center justify-between mb-1.5">
                <span
                  className="font-montserrat text-[11px] font-bold uppercase tracking-[0.12em]"
                  style={{ color: "var(--brand-color)" }}
                >
                  Quoting {quotedAuthor}
                </span>
                <button
                  type="button"
                  onClick={cancelQuote}
                  className="hover:opacity-75 transition-opacity cursor-pointer"
                  style={{ color: "var(--text-muted)" }}
                  aria-label="Cancel quote"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p
                className="font-montserrat text-[13px] leading-[20px] italic break-words"
                style={{ color: "var(--text-secondary)" }}
              >
                &ldquo;{quotedContent}&rdquo;
              </p>
            </div>
          )}

          <textarea
            ref={textareaRef}
            value={replyContent}
            onChange={(e) => setReplyContent(e.target.value)}
            placeholder={
              userId
                ? quotedAuthor
                  ? "Write your reply to the quote..."
                  : "Write your comment here..."
                : "Sign in to comment..."
            }
            disabled={!userId}
            className="w-full p-3.5 font-montserrat text-[14px] min-h-[120px] focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
            style={{
              backgroundColor: "var(--form-input-bg, var(--global-bg))",
              border: "1px solid var(--form-input-border, var(--border-color))",
              color: "var(--form-input-text, var(--text-primary))",
            }}
            required
          />

          <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3 mt-4">
            {quotedAuthor && (
              <button
                type="button"
                onClick={cancelQuote}
                className="btn-secondary px-4 py-2.5 text-[13px] order-2 sm:order-1 cursor-pointer"
              >
                Cancel quote
              </button>
            )}
            <div className={`${quotedAuthor ? "" : "sm:ml-auto"} order-1 sm:order-2`}>
              <button
                type="submit"
                disabled={isSubmitting || !replyContent.trim() || !userId}
                className="w-full sm:w-auto btn-primary inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <Send className="w-4 h-4" />
                {isSubmitting ? "Submitting..." : quotedAuthor ? "Post Reply" : "Post Comment"}
              </button>
            </div>
          </div>
        </form>
      ) : (
        <div
          className="mt-6 p-5 flex items-center justify-center gap-2 text-center"
          style={{
            backgroundColor: "var(--surface-bg)",
            border: "1px solid var(--border-color)",
          }}
        >
          <Lock className="w-4 h-4" style={{ color: "var(--text-muted)" }} />
          <p className="font-montserrat text-[14px]" style={{ color: "var(--text-muted)" }}>
            This topic is closed and no longer accepting replies.
          </p>
        </div>
      )}

      <ReportModal
        isOpen={!!reportTarget}
        onClose={() => setReportTarget(null)}
        itemType={reportTarget?.type || "FORUM_POST"}
        itemId={reportTarget?.id || ""}
      />
    </>
  )
}
