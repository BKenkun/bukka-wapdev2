import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import {
  buildEmailUnsubscribeLinks,
  getEmailSettings,
  ManagePreferencesLinkTemplate,
  normalizeEmail,
  sendTemplateEmail,
} from "@/lib/email"

const requestLinkSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address").max(254),
})

const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000
const RATE_LIMIT_MAX_REQUESTS = 3
const recentRequests = new Map<string, number[]>()

function isRateLimited(email: string): boolean {
  const now = Date.now()
  const history = (recentRequests.get(email) || []).filter(
    (ts) => now - ts < RATE_LIMIT_WINDOW_MS
  )
  if (history.length >= RATE_LIMIT_MAX_REQUESTS) {
    recentRequests.set(email, history)
    return true
  }
  history.push(now)
  recentRequests.set(email, history)
  return false
}

const GENERIC_RESPONSE = {
  success: true,
  message:
    "If this email address is registered with us, we have sent a secure link to manage your email preferences.",
}

/**
 * POST /api/email/preferences-link
 * Sends a fresh signed preference-center link to the requested email if known,
 * always returning a uniform response to prevent email enumeration.
 */
export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.json().catch(() => null)
    const parsed = requestLinkSchema.safeParse(rawBody)

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      )
    }

    const email = normalizeEmail(parsed.data.email)

    if (isRateLimited(email)) {
      return NextResponse.json(GENERIC_RESPONSE)
    }

    const [user, subscriber, casting, pref] = await Promise.all([
      prisma.user.findUnique({ where: { email }, select: { id: true } }),
      prisma.newsletterSubscriber.findUnique({ where: { email }, select: { id: true } }),
      prisma.castingSubmission.findFirst({
        where: { email: { equals: email, mode: "insensitive" } },
        select: { id: true },
      }),
      prisma.emailPreference
        .findUnique({ where: { email }, select: { id: true } })
        .catch(() => null),
    ])

    if (user || subscriber || casting || pref) {
      const [settings, links] = await Promise.all([
        getEmailSettings(),
        Promise.resolve(buildEmailUnsubscribeLinks(email, "marketing")),
      ])

      await sendTemplateEmail({
        to: email,
        template: "preferences/manage-link",
        skipPreferenceCheck: true,
        react: ManagePreferencesLinkTemplate({
          preferencesUrl: links.preferencesUrl,
          logoUrl: settings.logoUrl,
          primaryColor: settings.primaryColor,
        }),
        metadata: {
          channel: "preferences_recovery",
        },
      }).catch((err) => {
        console.error("[Email Preferences Link] Send error:", err)
      })
    }

    return NextResponse.json(GENERIC_RESPONSE)
  } catch (error) {
    console.error("[Email Preferences Link] POST error:", error)
    return NextResponse.json(
      { error: "Something went wrong. Please try again." },
      { status: 500 }
    )
  }
}
