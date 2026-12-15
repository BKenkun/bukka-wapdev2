import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, Eye, Heart, Lock, MessageSquare, Pencil, Pin, Plus } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { auth } from "@/auth"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import {
  COMMUNITY_AUTHOR_SELECT,
  serializeCommunityAuthor,
} from "@/lib/community-author"
import { getUserPlan, canUserAccessForum } from "@/lib/subscription-guard"
import { SectionHeader } from "@/components/section-header"
import { CommunityAuthorHeader } from "@/components/user-badge-strip"
import { ForumReplies } from "./forum-replies"
import { ForumAccessDenied } from "../forum-access-denied"
import { PollWidget } from "@/components/forum/poll-widget"
import { TranslatableForumPost } from "@/components/forum/translatable-forum-post"
import { stripForumHtmlToText } from "@/lib/forum-rich-text"
import { getRequestLocale, getTranslations } from "@/lib/i18n/server"
import { formatLocaleNumber } from "@/lib/i18n/format"
import { getCachedTranslationsBatch, pickBatchTranslation } from "@/lib/i18n/content-translation"
import type { Translator } from "@/lib/i18n/translate"

interface ForoTopicPageProps {
  params: Promise<{ id: string }>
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

export async function generateMetadata({ params }: ForoTopicPageProps) {
  const { id } = await params
  const post = await prisma.forumPost.findUnique({
    where: { id },
    select: { title: true, content: true },
  })

  if (!post) return { title: "Topic not found" }

  return {
    title: post.title,
    description: stripForumHtmlToText(post.content).substring(0, 160),
  }
}

export default async function ForoTopicPage({ params }: ForoTopicPageProps) {
  await ensureDbSchemaSynced()
  const [{ id }, session, locale] = await Promise.all([params, auth(), getRequestLocale()])
  const [t, tCommon] = await Promise.all([
    getTranslations("forum", locale),
    getTranslations("common", locale),
  ])
  const userId = session?.user?.id || null

  const userPlan = userId ? await getUserPlan(userId) : null
  if (!canUserAccessForum(userPlan)) {
    return (
      <ForumAccessDenied
        isLoggedIn={!!session?.user}
        currentPlanName={userPlan?.name}
      />
    )
  }

  const [post, categories, stats, currentUser] = await Promise.all([
    prisma.forumPost.findUnique({
      where: { id },
      include: {
        user: {
          select: COMMUNITY_AUTHOR_SELECT,
        },
        ForumCategory: { select: { id: true, slug: true, name: true } },
        poll: {
          include: {
            options: {
              orderBy: { order: "asc" },
              include: {
                _count: { select: { votes: true } },
                votes: { where: { userId: userId ?? "__none__" }, select: { id: true } },
              },
            },
          },
        },
        ForumReply: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            content: true,
            likeCount: true,
            createdAt: true,
            parentId: true,
            user: {
              select: COMMUNITY_AUTHOR_SELECT,
            },
          },
        },
      },
    }),
    prisma.forumCategory.findMany({
      orderBy: { order: "asc" },
      include: { _count: { select: { ForumPost: true } } },
    }),
    Promise.all([
      prisma.forumPost.count(),
      prisma.user.count({ where: { ForumPost: { some: {} } } }),
      prisma.forumPost.count({
        where: { createdAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) } },
      }),
    ]),
    userId
      ? prisma.user.findUnique({
          where: { id: userId },
          select: { isAdmin: true, isModerator: true },
        })
      : null,
  ])

  if (!post) {
    notFound()
  }

  const [, postLike, replyLikes] = await Promise.all([
    prisma.forumPost.update({
      where: { id },
      data: { viewCount: { increment: 1 } },
    }),
    userId
      ? prisma.forumLike.findUnique({
          where: { userId_postId: { userId, postId: id } },
        })
      : null,
    userId
      ? prisma.forumLike.findMany({
          where: {
            userId,
            replyId: { in: post.ForumReply.map((r) => r.id) },
          },
        })
      : [],
  ])

  const isPostLiked = !!postLike
  const likedReplyIds = new Set(replyLikes?.map((l) => l.replyId) || [])
  const [totalTopics, activeUsers, newToday] = stats

  const forumCategoryIds = Array.from(
    new Set([post.ForumCategory.id, ...categories.map((c) => c.id)])
  )
  const forumCategoryCache = await getCachedTranslationsBatch(
    "FORUM_CATEGORY",
    forumCategoryIds,
    locale,
    ["name"]
  )
  const localizeForumCategory = (id: string, name: string) =>
    pickBatchTranslation(forumCategoryCache, id, "name", name)

  const now = new Date()
  const postAuthorData = serializeCommunityAuthor(post.user, now)

  const canEdit =
    !!userId &&
    ((post.authorId === userId && !post.isLocked) ||
      Boolean(currentUser?.isAdmin || currentUser?.isModerator))

  return (
    <div
      className="flex-1 flex flex-col font-sans"
      style={{ backgroundColor: "var(--global-bg)", color: "var(--text-primary)" }}
    >
      <div className="w-full max-w-[1400px] mx-auto px-4 md:px-8 pt-6 md:pt-8 pb-16">
        <div className="mb-6 md:mb-8">
          <SectionHeader title={t("communityForum").toUpperCase()} />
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
          {/* Sidebar */}
          <aside className="w-full lg:w-[270px] flex-shrink-0 hidden lg:flex flex-col gap-6">
            <Link
              href="/forum/nuevo"
              className="w-full btn-primary flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              {t("newTopic")}
            </Link>

            <div
              className="p-5"
              style={{
                backgroundColor: "var(--surface-bg)",
                border: "1px solid var(--border-color)",
              }}
            >
              <h2
                className="font-montserrat text-[11px] font-bold uppercase tracking-[0.14em] pb-3 mb-3"
                style={{
                  color: "var(--text-muted)",
                  borderBottom: "1px solid var(--border-color)",
                }}
              >
                {t("categories")}
              </h2>
              <nav className="flex flex-col gap-1" aria-label={t("forumCategoriesAria")}>
                <Link
                  href="/forum"
                  className="flex items-center justify-between px-3 py-2.5 transition-colors hover:opacity-80"
                  style={{ color: "var(--text-primary)" }}
                >
                  <span className="font-montserrat text-[14px] font-medium">{t("allTopics")}</span>
                  <span
                    className="font-montserrat text-[12px] font-semibold tabular-nums"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {totalTopics}
                  </span>
                </Link>
                {categories.map((category) => {
                  const isActive = post.ForumCategory.id === category.id
                  return (
                    <Link
                      key={category.id}
                      href={`/forum?categoria=${category.slug}`}
                      className="flex items-center justify-between px-3 py-2.5 transition-colors hover:opacity-80"
                      style={{
                        backgroundColor: isActive
                          ? "color-mix(in srgb, var(--brand-color) 10%, transparent)"
                          : "transparent",
                        color: isActive ? "var(--brand-color)" : "var(--text-primary)",
                      }}
                    >
                      <span className="font-montserrat text-[14px] font-medium truncate pr-2">
                        {localizeForumCategory(category.id, category.name)}
                      </span>
                      <span
                        className="font-montserrat text-[12px] font-semibold tabular-nums flex-shrink-0"
                        style={{
                          color: isActive ? "var(--brand-color)" : "var(--text-muted)",
                        }}
                      >
                        {category._count.ForumPost}
                      </span>
                    </Link>
                  )
                })}
              </nav>
            </div>

            <div
              className="p-5"
              style={{
                backgroundColor: "var(--surface-bg)",
                border: "1px solid var(--border-color)",
              }}
            >
              <h2
                className="font-montserrat text-[11px] font-bold uppercase tracking-[0.14em] pb-3 mb-3"
                style={{
                  color: "var(--text-muted)",
                  borderBottom: "1px solid var(--border-color)",
                }}
              >
                {t("communityStats")}
              </h2>
              <div className="flex flex-col divide-y" style={{ borderColor: "var(--border-color)" }}>
                <div className="flex items-center justify-between py-2.5">
                  <span
                    className="font-montserrat text-[13px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {t("totalTopics")}
                  </span>
                  <span
                    className="font-montserrat text-[14px] font-semibold tabular-nums"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {formatLocaleNumber(totalTopics, locale)}
                  </span>
                </div>
                <div
                  className="flex items-center justify-between py-2.5"
                  style={{ borderColor: "var(--border-color)" }}
                >
                  <span
                    className="font-montserrat text-[13px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {t("activeMembers")}
                  </span>
                  <span
                    className="font-montserrat text-[14px] font-semibold tabular-nums"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {formatLocaleNumber(activeUsers, locale)}
                  </span>
                </div>
                <div
                  className="flex items-center justify-between py-2.5"
                  style={{ borderColor: "var(--border-color)" }}
                >
                  <span
                    className="font-montserrat text-[13px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {t("newToday")}
                  </span>
                  <span
                    className="font-montserrat text-[14px] font-semibold tabular-nums"
                    style={{ color: "var(--brand-color)" }}
                  >
                    {formatLocaleNumber(newToday, locale)}
                  </span>
                </div>
              </div>
            </div>
          </aside>

          {/* Main Content - Topic Detail */}
          <main className="flex-1 flex flex-col min-w-0">
            <TranslatableForumPost
              postId={post.id}
              title={post.title}
              content={post.content}
              kickerSlot={
                <div className="flex flex-wrap items-center gap-2 font-montserrat text-[11px] uppercase tracking-[0.12em] mb-3">
                  {post.isPinned && (
                    <>
                      <span
                        className="inline-flex items-center gap-1 font-semibold"
                        style={{ color: "var(--brand-color)" }}
                      >
                        <Pin className="w-3 h-3" />
                        {t("pinned")}
                      </span>
                      <span style={{ color: "var(--border-color)" }}>·</span>
                    </>
                  )}
                  <Link
                    href={`/forum?categoria=${post.ForumCategory.slug}`}
                    className="font-semibold hover:opacity-75 transition-opacity"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {localizeForumCategory(post.ForumCategory.id, post.ForumCategory.name)}
                  </Link>
                  {post.isLocked && (
                    <>
                      <span style={{ color: "var(--border-color)" }}>·</span>
                      <span
                        className="inline-flex items-center gap-1 font-medium"
                        style={{ color: "var(--text-muted)" }}
                      >
                        <Lock className="w-3 h-3" />
                        {t("closed")}
                      </span>
                    </>
                  )}
                </div>
              }
              metaActionsSlot={
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="min-w-0 flex flex-col gap-2">
                    <CommunityAuthorHeader
                      author={postAuthorData}
                      timestamp={formatTimeAgo(post.createdAt, tCommon)}
                      size="md"
                      profileHref={`/forum/perfil/${post.user.id}`}
                    />
                    <div
                      className="flex items-center gap-2.5 font-montserrat text-[12px] flex-wrap tabular-nums"
                      style={{ color: "var(--text-muted)" }}
                    >
                      <span className="inline-flex items-center gap-1" title={t("viewsTitle")}>
                        <Eye className="w-3.5 h-3.5" />
                        {formatLocaleNumber(post.viewCount, locale)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1" title={t("repliesTitle")}>
                        <MessageSquare className="w-3.5 h-3.5" />
                        {post.replyCount}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1" title={t("likesTitle")}>
                        <Heart className="w-3.5 h-3.5" />
                        {post.likeCount}
                      </span>
                    </div>
                  </div>

                  {/* Quick Header Actions */}
                  <div className="flex items-center gap-2.5 flex-shrink-0">
                    {canEdit && (
                      <Link
                        href={`/forum/${post.id}/editar`}
                        className="btn-secondary inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-[13px]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        {t("edit")}
                      </Link>
                    )}
                    {!post.isLocked && (
                      <a
                        href="#forum-reply-form"
                        className="btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-[13px] w-full sm:w-auto"
                      >
                        {t("reply")}
                      </a>
                    )}
                  </div>
                </div>
              }
            />

            {/* Poll */}
            {post.poll && (
              <div className="mt-5">
                <PollWidget
                  pollId={post.poll.id}
                  question={post.poll.question}
                  multiple={post.poll.multiple}
                  endsAt={post.poll.endsAt ? post.poll.endsAt.toISOString() : null}
                  options={post.poll.options.map((option) => ({
                    id: option.id,
                    text: option.text,
                    votes: option._count.votes,
                    votedByMe: option.votes.length > 0,
                  }))}
                  isLoggedIn={!!userId}
                />
              </div>
            )}

            {/* Replies Section */}
            <ForumReplies
              replies={post.ForumReply.map((reply) => ({
                id: reply.id,
                parentId: reply.parentId,
                author: serializeCommunityAuthor(reply.user, now),
                timeAgo: formatTimeAgo(reply.createdAt, tCommon),
                content: reply.content,
                likeCount: reply.likeCount,
                isLiked: likedReplyIds.has(reply.id),
              }))}
              postId={post.id}
              postContent={stripForumHtmlToText(post.content)}
              postAuthor={postAuthorData.name}
              postLikeCount={post.likeCount}
              isPostLiked={isPostLiked}
              isLocked={post.isLocked}
              userId={userId}
            />
          </main>
        </div>
      </div>
    </div>
  )
}
