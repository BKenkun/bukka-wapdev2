import { cookies, headers } from "next/headers"
import { auth } from "@/auth"
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE_MAX_AGE_SECONDS,
  LOCALE_COOKIE_NAME,
  normalizeLocale,
  type AppLocale,
} from "./config"
import { loadMessages } from "./messages"
import {
  createTranslator,
  type MessageNamespace,
  type Messages,
  type Translator,
} from "./translate"

async function shouldUseCrossSiteLocaleCookie(): Promise<boolean> {
  if (
    Boolean(process.env.K_SERVICE) ||
    process.env.AUTH_COOKIE_SAMESITE === "none"
  ) {
    return true
  }

  try {
    const hdrs = await headers()
    const proto = hdrs.get("x-forwarded-proto") || ""
    const fetchSite = hdrs.get("sec-fetch-site") || ""
    const fetchDest = hdrs.get("sec-fetch-dest") || ""
    const isHttps = proto.includes("https") || process.env.NODE_ENV === "production"
    if (isHttps && (fetchSite === "cross-site" || fetchDest === "iframe")) {
      return true
    }
  } catch {
    // Ignore outside request context
  }

  return false
}

export async function getLocaleCookieOptions(
  maxAge = LOCALE_COOKIE_MAX_AGE_SECONDS
) {
  const crossSite = await shouldUseCrossSiteLocaleCookie()
  if (crossSite) {
    return {
      httpOnly: false,
      secure: true,
      sameSite: "none" as const,
      partitioned: true,
      path: "/",
      maxAge,
    }
  }

  return {
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  }
}

/**
 * Resolves the active request locale on the server:
 * 1. Explicit NEXT_LOCALE cookie (if valid)
 * 2. Authenticated user's saved locale (session.user.locale)
 * 3. DEFAULT_LOCALE ("en")
 */
export async function getRequestLocale(): Promise<AppLocale> {
  try {
    const jar = await cookies()
    const cookieLocale = normalizeLocale(jar.get(LOCALE_COOKIE_NAME)?.value)
    if (cookieLocale) {
      return cookieLocale
    }
  } catch {
    // Ignore when called outside dynamic request context
  }

  try {
    const session = await auth()
    const sessionLocale = normalizeLocale(session?.user?.locale)
    if (sessionLocale) {
      return sessionLocale
    }
  } catch {
    // Ignore auth lookup errors during build/static context
  }

  return DEFAULT_LOCALE
}

/**
 * Loads the translation dictionary for the active (or specified) locale on the server.
 */
export async function getRequestMessages(locale?: AppLocale): Promise<Messages> {
  const resolved = locale ?? (await getRequestLocale())
  return loadMessages(resolved)
}

/**
 * Returns a typed translator bound to the current request locale (and optional namespace).
 */
export async function getTranslations(
  namespace?: MessageNamespace,
  locale?: AppLocale
): Promise<Translator> {
  const messages = await getRequestMessages(locale)
  return createTranslator(messages, namespace)
}

/**
 * Convenience helper for Server Components needing both locale and translator.
 */
export async function getI18n(namespace?: MessageNamespace): Promise<{
  locale: AppLocale
  messages: Messages
  t: Translator
}> {
  const locale = await getRequestLocale()
  const messages = await loadMessages(locale)
  return {
    locale,
    messages,
    t: createTranslator(messages, namespace),
  }
}
