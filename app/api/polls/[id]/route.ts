import { NextRequest, NextResponse } from "next/server"
import { cookies } from "next/headers"
import { auth } from "@/auth"
import {
  getEditorialPollById,
  getPollPublicState,
  verifyAnonVoterToken,
} from "@/lib/editorial-polls"

const ANON_VOTER_COOKIE = "bukka_poll_vid"

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params
    const poll = await getEditorialPollById(id)
    if (!poll) {
      return NextResponse.json({ error: "Poll not found" }, { status: 404 })
    }

    const [session, cookieStore] = await Promise.all([
      auth().catch(() => null),
      cookies(),
    ])

    const viewerKeys: string[] = []
    if (session?.user?.id) {
      viewerKeys.push(`user:${session.user.id}`)
    }
    const anonKey = verifyAnonVoterToken(cookieStore.get(ANON_VOTER_COOKIE)?.value)
    if (anonKey) {
      viewerKeys.push(anonKey)
    }

    const state = await getPollPublicState(poll, viewerKeys)
    return NextResponse.json({
      poll: state,
      isAuthenticated: Boolean(session?.user?.id),
    })
  } catch (error) {
    console.error("[Poll GET] Error:", error)
    return NextResponse.json({ error: "Error loading poll" }, { status: 500 })
  }
}
