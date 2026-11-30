import Link from "next/link"
import { Eye, Heart, Lock, MessageSquare, Pin } from "lucide-react"
import { UserBadgeStrip } from "@/components/user-badge-strip"
import type { CommunityAuthor } from "@/lib/user-badges"

interface ForumTopicCardProps {
  id: string
  categoryName: string
  title: string
  description: string
  author: Pick<
    CommunityAuthor,
    "id" | "name" | "isPerformer" | "isFounder" | "performerSlug" | "totalComments" | "badges"
  >
  timeAgo: string
  views: string | number
  comments: number
  likes: number
  isPinned?: boolean
  isLocked?: boolean
  hasNewActivity?: boolean
}

export function ForumTopicCard({
  id,
  categoryName,
  title,
  description,
  author,
  timeAgo,
  views,
  comments,
  likes,
  isPinned = false,
  isLocked = false,
  hasNewActivity = false,
}: ForumTopicCardProps) {
  const isActress = author.isPerformer || author.badges.primary?.kind === "VERIFIED_ACTRESS"

  return (
    <Link href={`/forum/${id}`} className="group block">
      <article
        className="p-5 md:p-6 transition-colors duration-200"
        style={{
          backgroundColor: "var(--surface-bg)",
          border: "1px solid var(--border-color)",
        }}
      >
        <div className="flex flex-col gap-2 min-w-0">
          {/* Editorial kicker row */}
          <div className="flex items-center gap-2 flex-wrap font-montserrat text-[11px] uppercase tracking-[0.12em]">
            {isPinned && (
              <>
                <span
                  className="inline-flex items-center gap-1 font-semibold"
                  style={{ color: "var(--brand-color)" }}
                >
                  <Pin className="w-3 h-3" />
                  Pinned
                </span>
                <span style={{ color: "var(--border-color)" }}>·</span>
              </>
            )}

            <span className="font-semibold" style={{ color: "var(--text-muted)" }}>
              {categoryName}
            </span>

            {isLocked && (
              <>
                <span style={{ color: "var(--border-color)" }}>·</span>
                <span
                  className="inline-flex items-center gap-1 font-medium"
                  style={{ color: "var(--text-muted)" }}
                >
                  <Lock className="w-3 h-3" />
                  Closed
                </span>
              </>
            )}

            {hasNewActivity && !isLocked && (
              <>
                <span style={{ color: "var(--border-color)" }}>·</span>
                <span className="font-semibold" style={{ color: "var(--accent-color)" }}>
                  Active
                </span>
              </>
            )}
          </div>

          {/* Title */}
          <h3
            className="font-montserrat text-[16px] md:text-[18px] font-semibold leading-[24px] md:leading-[26px] line-clamp-2 group-hover:opacity-75 transition-opacity"
            style={{ color: "var(--text-primary)" }}
          >
            {title}
          </h3>

          {/* Excerpt */}
          <p
            className="font-montserrat text-[13px] md:text-[14px] font-normal leading-[21px] line-clamp-2 hidden sm:block"
            style={{ color: "var(--text-secondary)" }}
          >
            {description}
          </p>

          {/* Footer metadata & metrics — zero avatars, badges inline */}
          <div
            className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-2.5 mt-1"
            style={{ borderTop: "1px solid var(--border-color)" }}
          >
            <div
              className="flex items-center gap-x-2 gap-y-1.5 font-montserrat text-[12px] md:text-[13px] flex-wrap"
              style={{ color: "var(--text-muted)" }}
            >
              <span
                className="font-semibold"
                style={{ color: isActress ? "var(--brand-color)" : "var(--text-primary)" }}
              >
                {author.name}
              </span>
              <UserBadgeStrip
                badges={author.badges}
                size="xs"
                interactive={false}
                showLeadingDot={true}
              />
              <span aria-hidden="true" style={{ color: "var(--border-color)" }}>
                ·
              </span>
              <span className="inline-flex items-center gap-1 tabular-nums" title="Author total community comments">
                <MessageSquare className="w-3 h-3" />
                {author.totalComments}
              </span>
              <span aria-hidden="true" style={{ color: "var(--border-color)" }}>
                ·
              </span>
              <span>{timeAgo}</span>
            </div>

            {/* Right metrics */}
            <div
              className="flex items-center gap-4 font-montserrat text-[12px] md:text-[13px] tabular-nums shrink-0"
              style={{ color: "var(--text-muted)" }}
            >
              <span className="inline-flex items-center gap-1.5" title="Views">
                <Eye className="w-3.5 h-3.5" />
                <span>{views}</span>
              </span>
              <span
                className="inline-flex items-center gap-1.5"
                style={{ color: "var(--text-secondary)" }}
                title="Replies"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>{comments}</span>
              </span>
              <span
                className="inline-flex items-center gap-1.5 font-medium"
                style={{ color: likes > 0 ? "var(--brand-color)" : "var(--text-muted)" }}
                title="Likes"
              >
                <Heart className="w-3.5 h-3.5" />
                <span>{likes}</span>
              </span>
            </div>
          </div>
        </div>
      </article>
    </Link>
  )
}
