import { NextRequest, NextResponse } from "next/server"
import { cookies } from "next/headers"
import { auth } from "@/auth"
import {
  createSignedAnonVoterToken,
  getEditorialPollById,
  isPollClosed,
  recordPollVote,
  verifyAnonVoterToken,
} from "@/lib/editorial-polls"

const ANON_VOTER_COOKIE = "bukka_poll_vid"

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params
    const poll = await getEditorialPollById(id)
    if (!poll) {
      return NextResponse.json({ error: "Poll not found" }, { status: 404 })
    }

    if (isPollClosed(poll)) {
      return NextResponse.json(
        { error: "This poll is closed", code: "POLL_CLOSED" },
        { status: 400 }
      )
    }

    const [session, cookieStore] = await Promise.all([
      auth().catch(() => null),
      cookies(),
    ])

    if (poll.accessMode === "authenticated" && !session?.user?.id) {
      return NextResponse.json(
        { error: "Login required to vote", requiresAuth: true },
        { status: 401 }
      )
    }

    const body = (await req.json().catch(() => null)) as {
      optionIds?: unknown
      optionId?: unknown
    } | null

    let requestedOptionIds: string[] = []
    if (Array.isArray(body?.optionIds)) {
      requestedOptionIds = body.optionIds.filter(
        (v): v is string => typeof v === "string" && v.length > 0
      )
    } else if (typeof body?.optionId === "string" && body.optionId.length > 0) {
      requestedOptionIds = [body.optionId]
    }

    if (requestedOptionIds.length === 0) {
      return NextResponse.json({ error: "Select at least one option" }, { status: 400 })
    }

    let voterKey: string
    let newAnonCookieToken: string | null = null

    if (session?.user?.id) {
      voterKey = `user:${session.user.id}`
    } else {
      const existingToken = cookieStore.get(ANON_VOTER_COOKIE)?.value
      const verifiedKey = verifyAnonVoterToken(existingToken)
      if (verifiedKey) {
        voterKey = verifiedKey
      } else {
        newAnonCookieToken = createSignedAnonVoterToken()
        const verifiedNew = verifyAnonVoterToken(newAnonCookieToken)
        if (!verifiedNew) {
          return NextResponse.json({ error: "Could not initialize voter token" }, { status: 500 })
        }
        voterKey = verifiedNew
      }
    }

    const updatedState = await recordPollVote({
      poll,
      voterKey,
      optionIds: requestedOptionIds,
      channel: "web",
    })

    const response = NextResponse.json({
      poll: updatedState,
      isAuthenticated: Boolean(session?.user?.id),
    })

    if (newAnonCookieToken) {
      response.cookies.set(ANON_VOTER_COOKIE, newAnonCookieToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24 * 365,
      })
    }

    return response
  } catch (error) {
    const msg = error instanceof Error ? error.message : ""
    if (msg === "POLL_CLOSED") {
      return NextResponse.json({ error: "This poll is closed", code: "POLL_CLOSED" }, { status: 400 })
    }
    if (msg === "INVALID_OPTION") {
      return NextResponse.json({ error: "Invalid poll option" }, { status: 400 })
    }
    console.error("[Poll Vote POST] Error:", error)
    return NextResponse.json({ error: "Could not record vote" }, { status: 500 })
  }
}
