import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, ExternalLink, MessageSquare } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import {
  COMMUNITY_AUTHOR_SELECT,
  serializeCommunityAuthor,
} from "@/lib/community-author"
import { SectionHeader } from "@/components/section-header"
import { UserBadgeStrip } from "@/components/user-badge-strip"
import { ProfileTabs } from "./profile-tabs"
import { stripForumHtmlToText } from "@/lib/forum-rich-text"
import { getRequestLocale, getTranslations } from "@/lib/i18n/server"
import { formatLocaleDate, formatLocaleNumber } from "@/lib/i18n/format"
import type { Translator } from "@/lib/i18n/translate"

interface ForumProfilePageProps {
  params: Promise<{ slug: string }>
}

function formatTimeAgo(date: Date, tCommon: Translator): string {
  const now = new Date()
  const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000)

  if (diffInSeconds < 60) return tCommon("fewSecondsAgo")
  if (diffInSeconds < 3600) return tCommon("minAgo", { count: Math.floor(diffInSeconds / 60) })
  if (diffInSeconds < 86400) return tCommon("hoursAgo", { count: Math.floor(diffInSeconds / 3600) })
  if (diffInSeconds < 604800) return tCommon("daysAgo", { count: Math.floor(diffInSeconds / 86400) })
  return tCommon("weeksAgo", { count: Math.floor(diffInSeconds / 604800) })
}

export async function generateMetadata({ params }: ForumProfilePageProps) {
  const { slug } = await params
  const user = await prisma.user.findUnique({
    where: { id: slug },
    select: { name: true },
  })

  if (!user) return { title: "Member not found" }

  return {
    title: `${user.name || "Member"} - Forum Profile`,
  }
}

export default async function ForumProfilePage({ params }: ForumProfilePageProps) {
  await ensureDbSchemaSynced()
  const [{ slug }, locale] = await Promise.all([params, getRequestLocale()])
  const [t, tCommon] = await Promise.all([
    getTranslations("forum", locale),
    getTranslations("common", locale),
  ])

  const user = await prisma.user.findUnique({
    where: { id: slug },
    select: {
      ...COMMUNITY_AUTHOR_SELECT,
      createdAt: true,
      bio: true,
      ForumPost: {
        orderBy: { createdAt: "desc" },
        take: 10,
        select: {
          id: true,
          title: true,
          content: true,
          likeCount: true,
          replyCount: true,
          createdAt: true,
        },
      },
      ForumReply: {
        orderBy: { createdAt: "desc" },
        take: 10,
        select: {
          id: true,
          content: true,
          createdAt: true,
          ForumPost: {
            select: { id: true, title: true },
          },
        },
      },
    },
  })

  if (!user) {
    notFound()
  }

  const authorData = serializeCommunityAuthor(user)
  const totalLikes = user.ForumPost.reduce((acc, post) => acc + post.likeCount, 0)
  const reputation = Math.min(
    100,
    Math.round((user._count.ForumPost * 5 + user._count.ForumReply * 2 + totalLikes * 3) / 10)
  )

  return (
    <div
      className="flex-1 flex flex-col font-sans"
      style={{ backgroundColor: "var(--global-bg)", color: "var(--text-primary)" }}
    >
      <div className="w-full max-w-[1400px] mx-auto px-4 md:px-8 pt-6 md:pt-8 pb-16">
        <div className="mb-6 md:mb-8">
          <SectionHeader title={t("memberProfile").toUpperCase()} />
        </div>

        <div className="mb-5">
          <Link
            href="/forum"
            className="inline-flex items-center gap-2 hover:opacity-75 transition-opacity font-montserrat text-[13px] font-medium"
            style={{ color: "var(--text-muted)" }}
          >
            <ArrowLeft className="w-4 h-4" />
            {t("backToForum")}
          </Link>
        </div>

        <div className="flex flex-col lg:flex-row gap-8">
          {/* Sidebar - Profile Card */}
          <aside className="w-full lg:w-[300px] flex-shrink-0">
            <div
              className="p-6 flex flex-col items-center text-center"
              style={{
                backgroundColor: "var(--surface-bg)",
                border: "1px solid var(--border-color)",
              }}
            >
              {/* Name & Community Badges — avatar-free identity */}
              <h1
                className="font-montserrat text-[22px] font-bold leading-snug mb-3 break-words w-full"
                style={{
                  color: authorData.isPerformer
                    ? "var(--brand-color)"
                    : "var(--text-primary)",
                }}
              >
                {authorData.name}
              </h1>

              {(authorData.badges.primary || authorData.badges.custom) && (
                <div className="flex flex-wrap items-center justify-center gap-2 mb-4">
                  <UserBadgeStrip
                    badges={authorData.badges}
                    size="md"
                    performerSlug={authorData.performerSlug}
                  />
                </div>
              )}

              <div
                className="inline-flex items-center gap-1.5 font-montserrat text-[13px] font-medium tabular-nums mb-2"
                style={{ color: "var(--text-secondary)" }}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>
                  {t("communityCommentsCount", {
                    count: formatLocaleNumber(authorData.totalComments, locale),
                  })}
                </span>
              </div>

              {user.bio && (
                <p
                  className="font-montserrat text-[13px] leading-[20px] mb-3"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {user.bio}
                </p>
              )}

              {/* Member since */}
              <p
                className="font-montserrat text-[12px] mb-6"
                style={{ color: "var(--text-muted)" }}
              >
                {t("memberSince", {
                  date: formatLocaleDate(user.createdAt, locale, {
                    year: "numeric",
                    month: "long",
                  }),
                })}
              </p>

              {/* Compact Summary Stats */}
              <div
                className="grid grid-cols-3 gap-2 w-full py-4 mb-6 tabular-nums"
                style={{
                  borderTop: "1px solid var(--border-color)",
                  borderBottom: "1px solid var(--border-color)",
                }}
              >
                <div>
                  <span
                    className="font-montserrat text-[18px] font-bold block"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {totalLikes}
                  </span>
                  <span
                    className="font-montserrat text-[11px] uppercase tracking-[0.08em]"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {t("likes")}
                  </span>
                </div>
                <div>
                  <span
                    className="font-montserrat text-[18px] font-bold block"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {user._count.ForumPost}
                  </span>
                  <span
                    className="font-montserrat text-[11px] uppercase tracking-[0.08em]"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {t("topics")}
                  </span>
                </div>
                <div>
                  <span
                    className="font-montserrat text-[18px] font-bold block"
                    style={{ color: "var(--brand-color)" }}
                  >
                    {reputation}%
                  </span>
                  <span
                    className="font-montserrat text-[11px] uppercase tracking-[0.08em]"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {t("rep")}
                  </span>
                </div>
              </div>

              <div className="w-full flex flex-col gap-2.5">
                {user.isPerformer && user.Performer?.slug && (
                  <Link
                    href={`/performers/${user.Performer.slug}`}
                    className="w-full btn-primary inline-flex items-center justify-center gap-2 text-[13px]"
                  >
                    <span>{t("viewActressProfile")}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                )}
                <Link
                  href="/forum"
                  className="w-full btn-secondary inline-flex items-center justify-center gap-2 text-[13px]"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {t("backToForum")}
                </Link>
              </div>
            </div>
          </aside>

          {/* Main Content */}
          <main className="flex-1 flex flex-col gap-6 min-w-0">
            {/* Activity Overview */}
            <div
              className="p-5 md:p-6"
              style={{
                backgroundColor: "var(--surface-bg)",
                border: "1px solid var(--border-color)",
              }}
            >
              <h2
                className="font-montserrat text-[11px] font-bold uppercase tracking-[0.14em] mb-4"
                style={{ color: "var(--text-muted)" }}
              >
                {t("forumActivity")}
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
                <div
                  className="p-4"
                  style={{
                    backgroundColor: "var(--global-bg)",
                    border: "1px solid var(--border-color)",
                  }}
                >
                  <span
                    className="font-montserrat text-[22px] font-bold block"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {user._count.ForumPost}
                  </span>
                  <span
                    className="font-montserrat text-[12px]"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {t("topicsCreated")}
                  </span>
                </div>
                <div
                  className="p-4"
                  style={{
                    backgroundColor: "var(--global-bg)",
                    border: "1px solid var(--border-color)",
                  }}
                >
                  <span
                    className="font-montserrat text-[22px] font-bold block"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {user._count.ForumReply}
                  </span>
                  <span
                    className="font-montserrat text-[12px]"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {t("replies")}
                  </span>
                </div>
                <div
                  className="p-4"
                  style={{
                    backgroundColor: "var(--global-bg)",
                    border: "1px solid var(--border-color)",
                  }}
                >
                  <span
                    className="font-montserrat text-[22px] font-bold block"
                    style={{ color: "var(--brand-color)" }}
                  >
                    {totalLikes}
                  </span>
                  <span
                    className="font-montserrat text-[12px]"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {t("likesReceived")}
                  </span>
                </div>
                <div
                  className="p-4"
                  style={{
                    backgroundColor: "var(--global-bg)",
                    border: "1px solid var(--border-color)",
                  }}
                >
                  <span
                    className="font-montserrat text-[22px] font-bold block"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {reputation}%
                  </span>
                  <span
                    className="font-montserrat text-[12px]"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {t("reputation")}
                  </span>
                </div>
              </div>
            </div>

            {/* Tabs and Recent Activity */}
            <ProfileTabs
              posts={user.ForumPost.map((post) => {
                const plainPreview = stripForumHtmlToText(post.content)
                return {
                  id: post.id,
                  title: post.title,
                  description:
                    plainPreview.length > 150
                      ? plainPreview.substring(0, 150) + "..."
                      : plainPreview,
                  likes: post.likeCount,
                  responses: post.replyCount,
                  timeAgo: formatTimeAgo(post.createdAt, tCommon),
                }
              })}
              replies={user.ForumReply.map((reply) => ({
                id: reply.id,
                postId: reply.ForumPost.id,
                postTitle: reply.ForumPost.title,
                content:
                  reply.content.length > 150
                    ? reply.content.substring(0, 150) + "..."
                    : reply.content,
                timeAgo: formatTimeAgo(reply.createdAt, tCommon),
              }))}
            />
          </main>
        </div>
      </div>
    </div>
  )
}
