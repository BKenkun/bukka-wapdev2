import { cookies } from "next/headers"
import type { NextRequest, NextResponse } from "next/server"
import { SignJWT, jwtVerify } from "jose"
import { randomBytes } from "crypto"
import { prisma } from "@/lib/prisma"

export const CREATOR_SESSION_COOKIE = "creator_session"
const CREATOR_SESSION_TTL_SECONDS = 60 * 60 * 24 * 7 // 7 días

const globalForCreatorAuth = globalThis as unknown as {
  __creatorPortalFallbackSecret?: Uint8Array
}

function getCreatorPortalSecret(): Uint8Array {
  const envSecret =
    process.env.CREATOR_PORTAL_SECRET ||
    process.env.AUTH_SECRET ||
    process.env.NEXTAUTH_SECRET

  if (envSecret && envSecret.trim().length > 0) {
    return new TextEncoder().encode(`creator_portal:${envSecret}`)
  }

  if (!globalForCreatorAuth.__creatorPortalFallbackSecret) {
    globalForCreatorAuth.__creatorPortalFallbackSecret = randomBytes(32)
  }
  return globalForCreatorAuth.__creatorPortalFallbackSecret
}

export interface CreatorSession {
  performerId: string
  name: string
  slug: string
  profileImage: string | null
  portalEmail: string
  portalPayoutMethod: string | null
  portalPayoutDetails: string | null
}

export async function signCreatorSessionToken(performerId: string): Promise<string> {
  return new SignJWT({ performerId, purpose: "creator_portal" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${CREATOR_SESSION_TTL_SECONDS}s`)
    .sign(getCreatorPortalSecret())
}

export async function verifyCreatorSessionToken(
  token: string | undefined | null
): Promise<{ performerId: string } | null> {
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, getCreatorPortalSecret())
    if (
      payload.purpose !== "creator_portal" ||
      typeof payload.performerId !== "string" ||
      !payload.performerId
    ) {
      return null
    }
    return { performerId: payload.performerId }
  } catch {
    return null
  }
}

export async function getCreatorSession(): Promise<CreatorSession | null> {
  try {
    const cookieStore = await cookies()
    const token = cookieStore.get(CREATOR_SESSION_COOKIE)?.value
    const verified = await verifyCreatorSessionToken(token)
    if (!verified) return null

    const performer = await prisma.performer.findUnique({
      where: { id: verified.performerId },
      select: {
        id: true,
        name: true,
        slug: true,
        profileImage: true,
        portalEmail: true,
        portalActive: true,
        portalPassword: true,
        portalPayoutMethod: true,
        portalPayoutDetails: true,
      },
    })

    if (!performer || !performer.portalActive || !performer.portalEmail || !performer.portalPassword) {
      return null
    }

    return {
      performerId: performer.id,
      name: performer.name,
      slug: performer.slug,
      profileImage: performer.profileImage,
      portalEmail: performer.portalEmail,
      portalPayoutMethod: performer.portalPayoutMethod,
      portalPayoutDetails: performer.portalPayoutDetails,
    }
  } catch {
    return null
  }
}

export function setCreatorSessionCookie(
  res: NextResponse,
  token: string,
  req?: NextRequest
) {
  const isCrossSite =
    Boolean(process.env.K_SERVICE) ||
    process.env.AUTH_COOKIE_SAMESITE === "none" ||
    req?.nextUrl?.protocol === "https:"

  res.cookies.set(CREATOR_SESSION_COOKIE, token, {
    httpOnly: true,
    path: "/",
    maxAge: CREATOR_SESSION_TTL_SECONDS,
    sameSite: isCrossSite ? "none" : "lax",
    secure: isCrossSite,
    ...(isCrossSite ? { partitioned: true } : {}),
  })
}

export function clearCreatorSessionCookie(res: NextResponse, req?: NextRequest) {
  const isCrossSite =
    Boolean(process.env.K_SERVICE) ||
    process.env.AUTH_COOKIE_SAMESITE === "none" ||
    req?.nextUrl?.protocol === "https:"

  res.cookies.set(CREATOR_SESSION_COOKIE, "", {
    httpOnly: true,
    path: "/",
    maxAge: 0,
    sameSite: isCrossSite ? "none" : "lax",
    secure: isCrossSite,
    ...(isCrossSite ? { partitioned: true } : {}),
  })
}

export function verifySameOriginRequest(req: NextRequest): boolean {
  const origin = req.headers.get("origin")
  if (!origin) return true // Same-origin non-fetch or server calls without Origin
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host")
  if (!host) return true
  try {
    const originHost = new URL(origin).host
    return originHost === host
  } catch {
    return false
  }
}
