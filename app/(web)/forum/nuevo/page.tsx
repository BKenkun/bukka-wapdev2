import { redirect } from "next/navigation"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { auth } from "@/auth"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import {
  COMMUNITY_AUTHOR_SELECT,
  serializeCommunityAuthor,
} from "@/lib/community-author"
import { SectionHeader } from "@/components/section-header"
import { NewTopicForm } from "./new-topic-form"
import { ForumAccessDenied } from "../forum-access-denied"
import { getRequestLocale, getTranslations } from "@/lib/i18n/server"
import { formatLocaleNumber } from "@/lib/i18n/format"
import { getCachedTranslationsBatch, pickBatchTranslation } from "@/lib/i18n/content-translation"

export default async function NuevoTemaPage() {
  await ensureDbSchemaSynced()
  const [session, locale] = await Promise.all([auth(), getRequestLocale()])
  const t = await getTranslations("forum", locale)

  if (!session?.user?.id) {
    redirect("/login?callbackUrl=/forum/nuevo")
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      ...COMMUNITY_AUTHOR_SELECT,
      SubscriptionPlan: {
        select: {
          slug: true,
          name: true,
          level: true,
          isFree: true,
          canAccessForum: true,
        },
      },
    },
  })

  const userLevel = user?.SubscriptionPlan?.level ?? 0
  const canAccessForum = user?.SubscriptionPlan?.canAccessForum ?? false

  if (!canAccessForum) {
    return (
      <ForumAccessDenied
        isLoggedIn={true}
        currentPlanName={user?.SubscriptionPlan?.name}
      />
    )
  }

  const [categories, allCategories, stats] = await Promise.all([
    prisma.forumCategory.findMany({
      where: {
        OR: [
          { minTierPlanId: null },
          { SubscriptionPlan: { level: { lte: userLevel } } },
        ],
      },
      orderBy: { order: "asc" },
      select: { id: true, slug: true, name: true, description: true },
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
  ])

  const [totalTopics, activeUsers, newToday] = stats

  const forumCategoryIds = Array.from(
    new Set([...categories.map((c) => c.id), ...allCategories.map((c) => c.id)])
  )
  const forumCategoryCache = await getCachedTranslationsBatch(
    "FORUM_CATEGORY",
    forumCategoryIds,
    locale,
    ["name", "description"]
  )
  const localizedCategories = categories.map((c) => ({
    ...c,
    name: pickBatchTranslation(forumCategoryCache, c.id, "name", c.name),
    description: c.description
      ? pickBatchTranslation(forumCategoryCache, c.id, "description", c.description)
      : c.description,
  }))
  const localizedAllCategories = allCategories.map((c) => ({
    ...c,
    name: pickBatchTranslation(forumCategoryCache, c.id, "name", c.name),
  }))

  return (
    <div
      className="flex-1 flex flex-col font-sans"
      style={{ backgroundColor: "var(--global-bg)", color: "var(--text-primary)" }}
    >
      <div className="w-full max-w-[1400px] mx-auto px-4 md:px-8 pt-6 md:pt-8 pb-16">
        <div className="mb-6 md:mb-8">
          <SectionHeader title={t("newTopic").toUpperCase()} />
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
                {localizedAllCategories.map((category) => (
                  <Link
                    key={category.id}
                    href={`/forum?categoria=${category.slug}`}
                    className="flex items-center justify-between px-3 py-2.5 transition-colors hover:opacity-80"
                    style={{ color: "var(--text-primary)" }}
                  >
                    <span className="font-montserrat text-[14px] font-medium truncate pr-2">
                      {category.name}
                    </span>
                    <span
                      className="font-montserrat text-[12px] font-semibold tabular-nums flex-shrink-0"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {category._count.ForumPost}
                    </span>
                  </Link>
                ))}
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

          {/* Main Form Column */}
          <main className="flex-1 min-w-0">
            <div className="max-w-3xl">
              <div className="mb-5">
                <h1
                  className="font-montserrat text-[20px] md:text-[24px] font-bold leading-tight"
                  style={{ color: "var(--text-primary)" }}
                >
                  {t("createNewTopic")}
                </h1>
                <p
                  className="font-montserrat text-[13px] md:text-[14px] mt-1"
                  style={{ color: "var(--text-muted)" }}
                >
                  {t("createTopicSubtitle")}
                </p>
              </div>

              <div
                style={{
                  border: "1px solid var(--border-color)",
                  backgroundColor: "var(--surface-bg)",
                }}
              >
                <NewTopicForm
                  categories={localizedCategories}
                  author={user ? serializeCommunityAuthor(user) : null}
                  userName={user?.name ?? t("memberFallback")}
                />
              </div>
            </div>
          </main>
        </div>
      </div>
    </div>
  )
}
