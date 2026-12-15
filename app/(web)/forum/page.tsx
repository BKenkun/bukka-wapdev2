import Link from "next/link"
import { Plus } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { auth } from "@/auth"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import {
  COMMUNITY_AUTHOR_SELECT,
  serializeCommunityAuthor,
} from "@/lib/community-author"
import { getUserPlan, canUserAccessForum } from "@/lib/subscription-guard"
import { ForumTopicCard } from "@/components/forum-topic-card"
import { SectionHeader } from "@/components/section-header"
import { ForumSortSelect } from "./forum-sort-select"
import { ForumAccessDenied } from "./forum-access-denied"
import { stripForumHtmlToText } from "@/lib/forum-rich-text"
import { getRequestLocale, getTranslations } from "@/lib/i18n/server"
import { formatLocaleNumber } from "@/lib/i18n/format"
import { getCachedTranslationsBatch, pickBatchTranslation } from "@/lib/i18n/content-translation"
import type { Translator } from "@/lib/i18n/translate"

interface ForoPageProps {
  searchParams: Promise<{ categoria?: string; page?: string; orden?: string }>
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

function buildForumUrl(params: { categoria?: string; orden?: string; page?: number }): string {
  const search = new URLSearchParams()
  if (params.categoria) search.set("categoria", params.categoria)
  if (params.orden && params.orden !== "recent") search.set("orden", params.orden)
  if (params.page && params.page > 1) search.set("page", String(params.page))
  const qs = search.toString()
  return `/forum${qs ? `?${qs}` : ""}`
}

export default async function ForoPage({ searchParams }: ForoPageProps) {
  await ensureDbSchemaSynced()
  const [session, locale] = await Promise.all([auth(), getRequestLocale()])
  const [t, tCommon] = await Promise.all([
    getTranslations("forum", locale),
    getTranslations("common", locale),
  ])
  const userPlan = session?.user?.id ? await getUserPlan(session.user.id) : null

  if (!canUserAccessForum(userPlan)) {
    return (
      <ForumAccessDenied
        isLoggedIn={!!session?.user}
        currentPlanName={userPlan?.name}
      />
    )
  }

  const params = await searchParams
  const categorySlug = params.categoria
  const currentPage = Math.max(1, parseInt(params.page || "1"))
  const sortOrder = params.orden || "recent"
  const pageSize = 10

  const whereClause: Record<string, unknown> = {}
  if (categorySlug) {
    whereClause.ForumCategory = { slug: categorySlug }
  }

  let orderBy: Record<string, string>[]
  switch (sortOrder) {
    case "popular":
      orderBy = [{ isPinned: "desc" }, { viewCount: "desc" }, { createdAt: "desc" }]
      break
    case "replies":
      orderBy = [{ isPinned: "desc" }, { replyCount: "desc" }, { createdAt: "desc" }]
      break
    default:
      orderBy = [{ isPinned: "desc" }, { createdAt: "desc" }]
  }

  const [posts, totalCount, categories, stats, selectedCategory] = await Promise.all([
    prisma.forumPost.findMany({
      where: whereClause,
      orderBy,
      skip: (currentPage - 1) * pageSize,
      take: pageSize,
      include: {
        user: {
          select: COMMUNITY_AUTHOR_SELECT,
        },
        ForumCategory: { select: { id: true, slug: true, name: true } },
      },
    }),
    prisma.forumPost.count({ where: whereClause }),
    prisma.forumCategory.findMany({
      orderBy: { order: "asc" },
      include: {
        _count: { select: { ForumPost: true } },
      },
    }),
    Promise.all([
      prisma.forumPost.count(),
      prisma.user.count({ where: { ForumPost: { some: {} } } }),
      prisma.forumPost.count({
        where: {
          createdAt: { gte: new Date(new Date().setHours(0, 0, 0, 0)) },
        },
      }),
    ]),
    categorySlug
      ? prisma.forumCategory.findUnique({ where: { slug: categorySlug } })
      : null,
  ])

  const [totalTopics, activeUsers, newToday] = stats
  const totalPages = Math.ceil(totalCount / pageSize)

  const forumCategoryIds = Array.from(
    new Set([
      ...categories.map((c) => c.id),
      ...posts.map((p) => p.ForumCategory.id),
      ...(selectedCategory ? [selectedCategory.id] : []),
    ])
  )
  const forumCategoryCache = await getCachedTranslationsBatch(
    "FORUM_CATEGORY",
    forumCategoryIds,
    locale,
    ["name"]
  )
  const localizeForumCategory = (id: string, name: string) =>
    pickBatchTranslation(forumCategoryCache, id, "name", name)

  return (
    <div
      className="flex-1 flex flex-col font-sans"
      style={{ backgroundColor: "var(--global-bg)", color: "var(--text-primary)" }}
    >
      <div className="w-full max-w-[1400px] mx-auto px-4 md:px-8 pt-6 md:pt-8 pb-16">
        <div className="mb-8 md:mb-10">
          <SectionHeader title={t("communityForum").toUpperCase()} />
        </div>

        {/* Mobile: New Topic Button + Category Bar */}
        <div className="lg:hidden mb-6 space-y-4">
          <Link
            href="/forum/nuevo"
            className="w-full btn-primary flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            {t("newTopic")}
          </Link>

          <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
            <Link
              href="/forum"
              className="flex-shrink-0 px-3.5 py-2 font-montserrat text-[13px] font-medium transition-colors tabular-nums"
              style={{
                backgroundColor: !categorySlug ? "var(--brand-color)" : "var(--surface-bg)",
                color: !categorySlug ? "#FFFFFF" : "var(--text-primary)",
                border: !categorySlug
                  ? "1px solid var(--brand-color)"
                  : "1px solid var(--border-color)",
              }}
            >
              {t("allCount", { count: formatLocaleNumber(totalTopics, locale) })}
            </Link>
            {categories.map((category) => {
              const isActive = categorySlug === category.slug
              return (
                <Link
                  key={category.id}
                  href={buildForumUrl({ categoria: category.slug })}
                  className="flex-shrink-0 px-3.5 py-2 font-montserrat text-[13px] font-medium transition-colors tabular-nums"
                  style={{
                    backgroundColor: isActive ? "var(--brand-color)" : "var(--surface-bg)",
                    color: isActive ? "#FFFFFF" : "var(--text-primary)",
                    border: isActive
                      ? "1px solid var(--brand-color)"
                      : "1px solid var(--border-color)",
                  }}
                >
                  {localizeForumCategory(category.id, category.name)} ({category._count.ForumPost})
                </Link>
              )
            })}
          </div>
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
                  className="flex items-center justify-between px-3 py-2.5 transition-colors"
                  style={{
                    backgroundColor: !categorySlug
                      ? "color-mix(in srgb, var(--brand-color) 10%, transparent)"
                      : "transparent",
                    color: !categorySlug ? "var(--brand-color)" : "var(--text-primary)",
                  }}
                >
                  <span className="font-montserrat text-[14px] font-medium">{t("allTopics")}</span>
                  <span
                    className="font-montserrat text-[12px] font-semibold tabular-nums"
                    style={{
                      color: !categorySlug ? "var(--brand-color)" : "var(--text-muted)",
                    }}
                  >
                    {totalTopics}
                  </span>
                </Link>

                {categories.map((category) => {
                  const isActive = categorySlug === category.slug
                  return (
                    <Link
                      key={category.id}
                      href={buildForumUrl({ categoria: category.slug })}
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

          {/* Main Content */}
          <main className="flex-1 flex flex-col min-w-0">
            {/* Toolbar */}
            <div
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 mb-6"
              style={{ borderBottom: "1px solid var(--border-color)" }}
            >
              <div className="flex items-baseline gap-3 flex-wrap">
                <h1
                  className="font-montserrat text-[20px] md:text-[22px] font-bold leading-tight"
                  style={{ color: "var(--text-primary)" }}
                >
                  {selectedCategory
                    ? localizeForumCategory(selectedCategory.id, selectedCategory.name)
                    : t("allDiscussions")}
                </h1>
                <span
                  className="font-montserrat text-[13px] tabular-nums"
                  style={{ color: "var(--text-muted)" }}
                >
                  {totalCount === 1
                    ? t("topicSingular", { count: formatLocaleNumber(totalCount, locale) })
                    : t("topicPlural", { count: formatLocaleNumber(totalCount, locale) })}
                </span>
              </div>

              <ForumSortSelect currentSort={sortOrder} categorySlug={categorySlug} />
            </div>

            {/* Topic List */}
            <div className="flex flex-col gap-4">
              {posts.length === 0 ? (
                <div
                  className="text-center py-14 px-6"
                  style={{
                    backgroundColor: "var(--surface-bg)",
                    border: "1px solid var(--border-color)",
                  }}
                >
                  <p
                    className="font-montserrat text-[15px] mb-5"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    {t("noTopicsYet")}
                  </p>
                  <Link href="/forum/nuevo" className="btn-primary inline-flex items-center gap-2">
                    <Plus className="w-4 h-4" />
                    {t("startFirstTopic")}
                  </Link>
                </div>
              ) : (
                posts.map((post) => {
                  const plainPreview = stripForumHtmlToText(post.content)
                  return (
                  <ForumTopicCard
                    key={post.id}
                    id={post.id}
                    categoryName={localizeForumCategory(
                      post.ForumCategory.id,
                      post.ForumCategory.name
                    )}
                    title={post.title}
                    description={
                      plainPreview.length > 200
                        ? plainPreview.substring(0, 200) + "..."
                        : plainPreview
                    }
                    author={serializeCommunityAuthor(post.user)}
                    timeAgo={formatTimeAgo(post.createdAt, tCommon)}
                    views={formatLocaleNumber(post.viewCount, locale)}
                    comments={post.replyCount}
                    likes={post.likeCount}
                    isPinned={post.isPinned}
                    isLocked={post.isLocked}
                    hasNewActivity={
                      post.lastReplyAt
                        ? new Date(post.lastReplyAt) > new Date(Date.now() - 24 * 60 * 60 * 1000)
                        : false
                    }
                  />
                  )
                })
              )}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <nav aria-label={t("forumPaginationAria")} className="flex justify-center mt-8 gap-2">
                {currentPage > 1 && (
                  <Link
                    href={buildForumUrl({
                      categoria: categorySlug,
                      orden: sortOrder,
                      page: currentPage - 1,
                    })}
                    className="px-3.5 py-2 font-montserrat text-[13px] font-medium transition-colors"
                    style={{
                      backgroundColor: "var(--surface-bg)",
                      border: "1px solid var(--border-color)",
                      color: "var(--text-primary)",
                    }}
                  >
                    ←
                  </Link>
                )}

                {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
                  let pageNum: number
                  if (totalPages <= 5) {
                    pageNum = i + 1
                  } else if (currentPage <= 3) {
                    pageNum = i + 1
                  } else if (currentPage >= totalPages - 2) {
                    pageNum = totalPages - 4 + i
                  } else {
                    pageNum = currentPage - 2 + i
                  }

                  const isCurrent = currentPage === pageNum
                  return (
                    <Link
                      key={pageNum}
                      href={buildForumUrl({
                        categoria: categorySlug,
                        orden: sortOrder,
                        page: pageNum,
                      })}
                      className="px-3.5 py-2 font-montserrat text-[13px] font-semibold tabular-nums transition-colors"
                      style={{
                        backgroundColor: isCurrent ? "var(--brand-color)" : "var(--surface-bg)",
                        border: isCurrent
                          ? "1px solid var(--brand-color)"
                          : "1px solid var(--border-color)",
                        color: isCurrent ? "#FFFFFF" : "var(--text-primary)",
                      }}
                    >
                      {pageNum}
                    </Link>
                  )
                })}

                {currentPage < totalPages && (
                  <Link
                    href={buildForumUrl({
                      categoria: categorySlug,
                      orden: sortOrder,
                      page: currentPage + 1,
                    })}
                    className="px-3.5 py-2 font-montserrat text-[13px] font-medium transition-colors"
                    style={{
                      backgroundColor: "var(--surface-bg)",
                      border: "1px solid var(--border-color)",
                      color: "var(--text-primary)",
                    }}
                  >
                    →
                  </Link>
                )}
              </nav>
            )}
          </main>
        </div>
      </div>
    </div>
  )
}
