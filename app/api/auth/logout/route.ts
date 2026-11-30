import { NextRequest, NextResponse } from "next/server"

const STATIC_AUTH_COOKIES = [
  "__Secure-authjs.session-token",
  "authjs.session-token",
  "__Secure-next-auth.session-token",
  "next-auth.session-token",
  "__Host-authjs.csrf-token",
  "authjs.csrf-token",
  "__Host-next-auth.csrf-token",
  "next-auth.csrf-token",
  "__Secure-authjs.callback-url",
  "authjs.callback-url",
  "__Secure-next-auth.callback-url",
  "next-auth.callback-url",
]

const AUTH_COOKIE_PATTERN =
  /^(__Secure-|__Host-)?(authjs|next-auth)\.(session-token|csrf-token|callback-url)(\.\d+)?$/

function isAllowedLogoutRequest(req: NextRequest): boolean {
  const origin = req.headers.get("origin")
  const rawHost = req.headers.get("x-forwarded-host") || req.headers.get("host")
  const host = rawHost?.split(",")[0]?.trim()

  if (origin && host) {
    try {
      if (new URL(origin).host !== host) {
        return false
      }
    } catch {
      return false
    }
  }

  // Require custom non-simple header so cross-site form submissions cannot trigger logout
  const requestedWith = req.headers.get("x-requested-with")
  if (requestedWith !== "fetch" && requestedWith !== "XMLHttpRequest") {
    return false
  }

  return true
}

function appendCookieClearHeaders(res: NextResponse, cookieName: string): void {
  const isSecurePrefixed =
    cookieName.startsWith("__Secure-") || cookieName.startsWith("__Host-")

  // 1. Clear partitioned CHIPS jar (used inside cross-site iframes & Cloud Run)
  res.headers.append(
    "Set-Cookie",
    `${cookieName}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=None; Partitioned`
  )

  // 2. Clear unpartitioned jar (used in top-level tabs or legacy sessions)
  if (isSecurePrefixed) {
    res.headers.append(
      "Set-Cookie",
      `${cookieName}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; Secure; SameSite=None`
    )
  } else {
    res.headers.append(
      "Set-Cookie",
      `${cookieName}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax`
    )
  }
}

export async function POST(req: NextRequest) {
  if (!isAllowedLogoutRequest(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const res = NextResponse.json(
    { ok: true },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  )

  const cookieNamesToClear = new Set<string>(STATIC_AUTH_COOKIES)

  // Also capture any chunked session cookies (e.g. __Secure-authjs.session-token.0, .1, ...)
  for (const cookie of req.cookies.getAll()) {
    if (AUTH_COOKIE_PATTERN.test(cookie.name)) {
      cookieNamesToClear.add(cookie.name)
    }
  }

  for (const name of cookieNamesToClear) {
    appendCookieClearHeaders(res, name)
  }

  return res
}
