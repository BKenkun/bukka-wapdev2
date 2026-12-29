import Link from "next/link"
import { cookies } from "next/headers"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import {
  getEditorialPollById,
  getPollPublicState,
  verifyAnonVoterToken,
} from "@/lib/editorial-polls"
import { getRequestLocale, getTranslations } from "@/lib/i18n/server"
import { EditorialPollWidget } from "@/components/editorial-poll-widget"

interface StandalonePollPageProps {
  params: Promise<{ id: string }>
}

export async function generateMetadata({ params }: StandalonePollPageProps) {
  const { id } = await params
  const poll = await getEditorialPollById(id)
  if (!poll) {
    return { title: "Poll" }
  }
  return {
    title: poll.question,
    description: poll.description || poll.question,
  }
}

export default async function StandalonePollPage({ params }: StandalonePollPageProps) {
  const [{ id }, locale, session, cookieStore] = await Promise.all([
    params,
    getRequestLocale(),
    auth().catch(() => null),
    cookies(),
  ])

  const poll = await getEditorialPollById(id)
  if (!poll) {
    notFound()
  }

  const tPolls = await getTranslations("polls", locale)

  const viewerKeys: string[] = []
  if (session?.user?.id) {
    viewerKeys.push(`user:${session.user.id}`)
  }
  const anonKey = verifyAnonVoterToken(cookieStore.get("bukka_poll_vid")?.value)
  if (anonKey) {
    viewerKeys.push(anonKey)
  }

  const [pollState, linkedPost] = await Promise.all([
    getPollPublicState(poll, viewerKeys),
    poll.sourceType === "blog"
      ? prisma.blogPost.findUnique({
          where: { id: poll.sourceId },
          select: { slug: true, title: true, status: true },
        })
      : Promise.resolve(null),
  ])

  const fontStack = "var(--global-font, var(--font-montserrat, Montserrat, sans-serif))"

  return (
    <main
      className="flex-1 py-12 px-4 md:px-8"
      style={{
        backgroundColor: "var(--global-bg)",
        color: "var(--text-primary)",
        fontFamily: fontStack,
      }}
    >
      <div className="max-w-3xl mx-auto">
        <Link
          href={linkedPost?.status === "PUBLISHED" ? `/news/${linkedPost.slug}` : "/news"}
          className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] hover:opacity-75 transition-opacity mb-6"
          style={{ color: "var(--text-muted)" }}
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>
            {linkedPost?.status === "PUBLISHED"
              ? tPolls("backToArticle")
              : tPolls("backToHome")}
          </span>
        </Link>

        <EditorialPollWidget
          initialPoll={pollState}
          initialIsAuthenticated={Boolean(session?.user?.id)}
          className="my-0"
        />

        <div
          className="mt-8 pt-6 border-t flex flex-wrap items-center justify-between gap-4 text-sm"
          style={{ borderColor: "var(--border-color)", color: "var(--text-muted)" }}
        >
          <span>{tPolls("exploreMorePrompt")}</span>
          <div className="flex items-center gap-4">
            <Link
              href="/news"
              className="font-semibold hover:underline underline-offset-4"
              style={{ color: "var(--text-primary)" }}
            >
              {tPolls("exploreNews")}
            </Link>
            <Link
              href="/suscripciones"
              className="px-4 py-2 text-xs font-bold uppercase tracking-wider text-white hover:opacity-90 transition-opacity whitespace-nowrap"
              style={{ backgroundColor: "var(--brand-color, #FA4860)" }}
            >
              {tPolls("explorePlans")}
            </Link>
          </div>
        </div>
      </div>
    </main>
  )
}
