import { redirect, notFound } from "next/navigation"
import Link from "next/link"
import { ArrowLeft, Lock, ShieldAlert } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { auth } from "@/auth"
import { SectionHeader } from "@/components/section-header"
import { EditPostForm } from "./edit-post-form"
import { getRequestLocale, getTranslations } from "@/lib/i18n/server"
import { getCachedTranslationsBatch, pickBatchTranslation } from "@/lib/i18n/content-translation"

interface Props {
  params: Promise<{ id: string }>
}

export default async function EditarTemaPage({ params }: Props) {
  const { id } = await params
  const [session, locale] = await Promise.all([auth(), getRequestLocale()])
  const t = await getTranslations("forum", locale)

  if (!session?.user?.id) {
    redirect(`/login?callbackUrl=/forum/${id}/editar`)
  }

  const post = await prisma.forumPost.findUnique({
    where: { id },
    include: {
      ForumCategory: { select: { id: true, name: true } },
      poll: {
        include: {
          options: {
            orderBy: { order: "asc" },
            include: {
              _count: { select: { votes: true } },
            },
          },
        },
      },
    },
  })

  if (!post) {
    notFound()
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      isAdmin: true,
      isModerator: true,
      SubscriptionPlan: { select: { level: true } },
    },
  })

  const isOwner = post.authorId === session.user.id
  const isAdminOrMod = Boolean(user?.isAdmin || user?.isModerator)

  if (!isOwner && !isAdminOrMod) {
    return (
      <div
        className="flex-1 flex flex-col font-sans"
        style={{ backgroundColor: "var(--global-bg)", color: "var(--text-primary)" }}
      >
        <div className="w-full max-w-[1400px] mx-auto px-4 md:px-8 pt-6 md:pt-8 pb-16 flex-1 flex flex-col">
          <div className="mb-8">
            <SectionHeader title={t("editTopic").toUpperCase()} />
          </div>
          <div className="flex-1 flex items-center justify-center py-8">
            <div
              className="w-full max-w-lg p-8 text-center"
              style={{
                backgroundColor: "var(--surface-bg)",
                border: "1px solid var(--border-color)",
              }}
            >
              <ShieldAlert
                className="w-10 h-10 mx-auto mb-4"
                style={{ color: "var(--brand-color)" }}
              />
              <h1
                className="font-montserrat text-[22px] font-bold mb-3"
                style={{ color: "var(--text-primary)" }}
              >
                {t("accessDeniedTitle")}
              </h1>
              <p
                className="font-montserrat text-[14px] mb-6"
                style={{ color: "var(--text-secondary)" }}
              >
                {t("editDeniedDesc")}
              </p>
              <Link href={`/forum/${id}`} className="btn-primary inline-flex items-center gap-2">
                <ArrowLeft className="w-4 h-4" />
                {t("backToTopic")}
              </Link>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (post.isLocked && !isAdminOrMod) {
    return (
      <div
        className="flex-1 flex flex-col font-sans"
        style={{ backgroundColor: "var(--global-bg)", color: "var(--text-primary)" }}
      >
        <div className="w-full max-w-[1400px] mx-auto px-4 md:px-8 pt-6 md:pt-8 pb-16 flex-1 flex flex-col">
          <div className="mb-8">
            <SectionHeader title={t("editTopic").toUpperCase()} />
          </div>
          <div className="flex-1 flex items-center justify-center py-8">
            <div
              className="w-full max-w-lg p-8 text-center"
              style={{
                backgroundColor: "var(--surface-bg)",
                border: "1px solid var(--border-color)",
              }}
            >
              <Lock
                className="w-10 h-10 mx-auto mb-4"
                style={{ color: "var(--text-muted)" }}
              />
              <h1
                className="font-montserrat text-[22px] font-bold mb-3"
                style={{ color: "var(--text-primary)" }}
              >
                {t("topicClosedTitle")}
              </h1>
              <p
                className="font-montserrat text-[14px] mb-6"
                style={{ color: "var(--text-secondary)" }}
              >
                {t("topicClosedDesc")}
              </p>
              <Link href={`/forum/${id}`} className="btn-primary inline-flex items-center gap-2">
                <ArrowLeft className="w-4 h-4" />
                {t("backToTopic")}
              </Link>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const userLevel = user?.SubscriptionPlan?.level ?? 0
  const rawCategories = await prisma.forumCategory.findMany({
    where: isAdminOrMod
      ? undefined
      : {
          OR: [
            { minTierPlanId: null },
            {
              SubscriptionPlan: {
                level: { lte: userLevel },
              },
            },
          ],
        },
    orderBy: { order: "asc" },
    select: {
      id: true,
      slug: true,
      name: true,
    },
  })

  const forumCategoryCache = await getCachedTranslationsBatch(
    "FORUM_CATEGORY",
    rawCategories.map((c) => c.id),
    locale,
    ["name"]
  )
  const categories = rawCategories.map((c) => ({
    ...c,
    name: pickBatchTranslation(forumCategoryCache, c.id, "name", c.name),
  }))

  const initialPoll = post.poll
    ? {
        id: post.poll.id,
        question: post.poll.question,
        multiple: post.poll.multiple,
        endsAt: post.poll.endsAt ? post.poll.endsAt.toISOString() : null,
        options: post.poll.options.map((opt) => ({
          id: opt.id,
          text: opt.text,
          votes: opt._count.votes,
        })),
      }
    : null

  return (
    <div
      className="flex-1 flex flex-col font-sans"
      style={{ backgroundColor: "var(--global-bg)", color: "var(--text-primary)" }}
    >
      <div className="w-full max-w-[1400px] mx-auto px-4 md:px-8 pt-6 md:pt-8 pb-16">
        <div className="mb-6 md:mb-8">
          <SectionHeader title={t("editTopic").toUpperCase()} />
        </div>

        <div className="mb-5">
          <Link
            href={`/forum/${id}`}
            className="inline-flex items-center gap-2 hover:opacity-75 transition-opacity font-montserrat text-[13px] font-medium"
            style={{ color: "var(--text-muted)" }}
          >
            <ArrowLeft className="w-4 h-4" />
            {t("backToTopic")}
          </Link>
        </div>

        <div
          className="max-w-3xl p-5 md:p-7"
          style={{
            backgroundColor: "var(--surface-bg)",
            border: "1px solid var(--border-color)",
          }}
        >
          <EditPostForm
            postId={post.id}
            initialTitle={post.title}
            initialContent={post.content}
            initialCategoryId={post.categoryId}
            categories={categories}
            initialPoll={initialPoll}
            canDeleteVotedPoll={isAdminOrMod}
          />
        </div>
      </div>
    </div>
  )
}

