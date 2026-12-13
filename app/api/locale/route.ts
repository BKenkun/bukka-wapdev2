import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import {
  LOCALE_COOKIE_NAME,
  SUPPORTED_LOCALES,
  isSupportedLocale,
} from "@/lib/i18n/config"
import { getLocaleCookieOptions, getRequestLocale } from "@/lib/i18n/server"
import { z } from "zod"

const setLocaleSchema = z.object({
  locale: z.enum(SUPPORTED_LOCALES),
})

export async function GET() {
  const locale = await getRequestLocale()
  return NextResponse.json({ locale })
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null)
    const parsed = setLocaleSchema.safeParse(body)

    if (!parsed.success || !isSupportedLocale(parsed.data.locale)) {
      return NextResponse.json(
        { error: "Unsupported locale" },
        { status: 400 }
      )
    }

    const { locale } = parsed.data

    // If authenticated, persist preference to the user profile as well
    try {
      const session = await auth()
      if (session?.user?.id) {
        await ensureDbSchemaSynced()
        await prisma.user.update({
          where: { id: session.user.id },
          data: { locale },
        })
      }
    } catch (error) {
      // Non-fatal: cookie will still apply immediately
      console.error("[locale] Failed to persist user locale:", error)
    }

    const cookieOptions = await getLocaleCookieOptions()
    const response = NextResponse.json({ locale })
    response.cookies.set(LOCALE_COOKIE_NAME, locale, cookieOptions)
    return response
  } catch (error) {
    console.error("[locale] Error setting locale:", error)
    return NextResponse.json(
      { error: "Error updating language preference" },
      { status: 500 }
    )
  }
}
