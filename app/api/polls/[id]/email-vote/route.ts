import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import {
  getEditorialPollById,
  hashEmailVoterKey,
  isPollClosed,
  recordPollVote,
  verifyEmailPollVoteToken,
} from "@/lib/editorial-polls"

function getPublicBaseUrl(req: NextRequest): string {
  const configured = (process.env.NEXT_PUBLIC_APP_URL || "").trim().replace(/\/+$/, "")
  if (configured && configured.startsWith("http")) return configured
  return new URL(req.url).origin
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params
  const baseUrl = getPublicBaseUrl(req)
  const { searchParams } = new URL(req.url)
  const token = searchParams.get("t")
  const optionIdParam = searchParams.get("o")

  const poll = await getEditorialPollById(id)
  if (!poll) {
    return NextResponse.redirect(`${baseUrl}/news`, 302)
  }

  let destinationPath = `/encuesta/${poll.id}`
  let destinationHash = ""
  if (poll.sourceType === "blog") {
    const post = await prisma.blogPost.findUnique({
      where: { id: poll.sourceId },
      select: { slug: true, status: true },
    })
    if (post && post.status === "PUBLISHED") {
      destinationPath = `/news/${post.slug}`
      destinationHash = "#poll"
    }
  }

  const buildRedirect = (params: Record<string, string>) => {
    const url = new URL(`${baseUrl}${destinationPath}`)
    for (const [k, v] of Object.entries(params)) {
      url.searchParams.set(k, v)
    }
    return NextResponse.redirect(`${url.toString()}${destinationHash}`, 302)
  }

  const verified = verifyEmailPollVoteToken(token)
  if (
    !verified ||
    verified.pollId !== poll.id ||
    (optionIdParam && verified.optionId !== optionIdParam)
  ) {
    return buildRedirect({ pollStatus: "invalid" })
  }

  if (isPollClosed(poll)) {
    return buildRedirect({ pollStatus: "closed" })
  }

  const optionExists = poll.options.some((o) => o.id === verified.optionId)
  if (!optionExists) {
    return buildRedirect({ pollStatus: "invalid" })
  }

  // Match registered user by email when available so web & email votes stay unified
  const matchingUser = await prisma.user
    .findUnique({
      where: { email: verified.email },
      select: { id: true },
    })
    .catch(() => null)

  if (poll.accessMode === "authenticated" && !matchingUser?.id) {
    return buildRedirect({
      pollStatus: "auth_required",
      pollChoice: verified.optionId,
    })
  }

  const voterKey = matchingUser?.id
    ? `user:${matchingUser.id}`
    : hashEmailVoterKey(verified.email)

  try {
    await recordPollVote({
      poll,
      voterKey,
      optionIds: [verified.optionId],
      channel: "email",
    })
    return buildRedirect({
      pollStatus: "voted",
      pollChoice: verified.optionId,
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : ""
    if (msg === "POLL_CLOSED") {
      return buildRedirect({ pollStatus: "closed" })
    }
    console.error("[Poll EmailVote GET] Error:", error)
    return buildRedirect({ pollStatus: "error" })
  }
}
