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

export default async function NuevoTemaPage() {
  await ensureDbSchemaSynced()
  const session = await auth()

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

  return (
    <div
      className="flex-1 flex flex-col font-sans"
      style={{ backgroundColor: "var(--global-bg)", color: "var(--text-primary)" }}
    >
      <div className="w-full max-w-[1400px] mx-auto px-4 md:px-8 pt-6 md:pt-8 pb-16">
        <div className="mb-6 md:mb-8">
          <SectionHeader title="NEW TOPIC" />
        </div>

        <div className="mb-5">
          <Link
            href="/forum"
            className="inline-flex items-center gap-2 hover:opacity-75 transition-opacity font-montserrat text-[13px] font-medium"
            style={{ color: "var(--text-muted)" }}
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Forum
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
                Categories
              </h2>
              <nav className="flex flex-col gap-1" aria-label="Forum categories">
                <Link
                  href="/forum"
                  className="flex items-center justify-between px-3 py-2.5 transition-colors hover:opacity-80"
                  style={{ color: "var(--text-primary)" }}
                >
                  <span className="font-montserrat text-[14px] font-medium">All Topics</span>
                  <span
                    className="font-montserrat text-[12px] font-semibold tabular-nums"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {totalTopics}
                  </span>
                </Link>
                {allCategories.map((category) => (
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
                Community Stats
              </h2>
              <div className="flex flex-col divide-y" style={{ borderColor: "var(--border-color)" }}>
                <div className="flex items-center justify-between py-2.5">
                  <span
                    className="font-montserrat text-[13px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Total Topics
                  </span>
                  <span
                    className="font-montserrat text-[14px] font-semibold tabular-nums"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {totalTopics.toLocaleString()}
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
                    Active Members
                  </span>
                  <span
                    className="font-montserrat text-[14px] font-semibold tabular-nums"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {activeUsers.toLocaleString()}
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
                    New Today
                  </span>
                  <span
                    className="font-montserrat text-[14px] font-semibold tabular-nums"
                    style={{ color: "var(--brand-color)" }}
                  >
                    {newToday.toLocaleString()}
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
                  Create New Topic
                </h1>
                <p
                  className="font-montserrat text-[13px] md:text-[14px] mt-1"
                  style={{ color: "var(--text-muted)" }}
                >
                  Start a discussion or poll with the community.
                </p>
              </div>

              <div
                style={{
                  border: "1px solid var(--border-color)",
                  backgroundColor: "var(--surface-bg)",
                }}
              >
                <NewTopicForm
                  categories={categories}
                  author={user ? serializeCommunityAuthor(user) : null}
                  userName={user?.name ?? "Member"}
                />
              </div>
            </div>
          </main>
        </div>
      </div>
    </div>
  )
}
