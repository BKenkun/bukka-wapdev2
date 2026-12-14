import { cookies } from "next/headers"
import type { NextRequest, NextResponse } from "next/server"
import { SignJWT, jwtVerify } from "jose"
import { createHash, randomBytes } from "crypto"
import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"

export const CREATOR_SESSION_COOKIE = "creator_session"
const CREATOR_SESSION_TTL_SECONDS = 60 * 60 * 24 * 7 // 7 días

export type PortalAccountType = "performer" | "partner"

interface RateLimitBucketEntry {
  timestamps: number[]
}

const globalForCreatorAuth = globalThis as unknown as {
  __creatorPortalFallbackSecret?: Uint8Array
  __creatorAuthRateLimits?: Map<string, RateLimitBucketEntry>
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

/**
 * Computes a SHA-256 hex digest for invite and password-reset tokens.
 * Only the digest is persisted in PostgreSQL; the raw token lives solely in the one-time URL.
 */
export function hashPortalToken(rawToken: string): string {
  return createHash("sha256").update(rawToken.trim(), "utf8").digest("hex")
}

export function generatePortalInviteToken(): { rawToken: string; tokenHash: string } {
  const rawToken = randomBytes(32).toString("hex")
  return {
    rawToken,
    tokenHash: hashPortalToken(rawToken),
  }
}

export function getRequestClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for")
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim()
    if (first) return first.slice(0, 64)
  }
  const realIp = req.headers.get("x-real-ip")?.trim()
  if (realIp) return realIp.slice(0, 64)
  return "unknown"
}

/**
 * In-memory sliding-window rate limiter for creator/partner portal auth endpoints.
 */
export function checkCreatorAuthRateLimit(params: {
  bucket: string
  key: string
  maxAttempts: number
  windowMs: number
}): { allowed: boolean; retryAfterSeconds: number } {
  if (!globalForCreatorAuth.__creatorAuthRateLimits) {
    globalForCreatorAuth.__creatorAuthRateLimits = new Map()
  }
  const store = globalForCreatorAuth.__creatorAuthRateLimits
  const now = Date.now()
  const cutoff = now - params.windowMs
  const compositeKey = `${params.bucket}:${params.key}`

  // Periodically prune stale buckets to keep memory bounded
  if (store.size > 2000) {
    for (const [k, entry] of store.entries()) {
      const kept = entry.timestamps.filter((ts) => ts > cutoff)
      if (kept.length === 0) store.delete(k)
      else entry.timestamps = kept
    }
  }

  const existing = store.get(compositeKey)
  const recent = existing ? existing.timestamps.filter((ts) => ts > cutoff) : []

  if (recent.length >= params.maxAttempts) {
    const oldest = recent[0] ?? now
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + params.windowMs - now) / 1000))
    store.set(compositeKey, { timestamps: recent })
    return { allowed: false, retryAfterSeconds }
  }

  recent.push(now)
  store.set(compositeKey, { timestamps: recent })
  return { allowed: true, retryAfterSeconds: 0 }
}

export function clearCreatorAuthRateLimit(bucket: string, key: string): void {
  globalForCreatorAuth.__creatorAuthRateLimits?.delete(`${bucket}:${key}`)
}

export interface CreatorSession {
  accountType: PortalAccountType
  accountId: string
  performerId: string | null
  affiliateAccountId: string | null
  name: string
  slug: string
  profileImage: string | null
  portalEmail: string
  portalPayoutMethod: string | null
  portalPayoutDetails: string | null
}

export async function signCreatorSessionToken(
  accountId: string,
  accountType: PortalAccountType = "performer"
): Promise<string> {
  return new SignJWT({
    accountType,
    accountId,
    ...(accountType === "performer"
      ? { performerId: accountId }
      : { affiliateAccountId: accountId }),
    purpose: "creator_portal",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${CREATOR_SESSION_TTL_SECONDS}s`)
    .sign(getCreatorPortalSecret())
}

export async function verifyCreatorSessionToken(
  token: string | undefined | null
): Promise<{ accountType: PortalAccountType; accountId: string } | null> {
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, getCreatorPortalSecret())
    if (payload.purpose !== "creator_portal") {
      return null
    }

    const accountType: PortalAccountType =
      payload.accountType === "partner" ? "partner" : "performer"
    const accountId =
      typeof payload.accountId === "string" && payload.accountId
        ? payload.accountId
        : accountType === "performer" && typeof payload.performerId === "string"
          ? payload.performerId
          : accountType === "partner" && typeof payload.affiliateAccountId === "string"
            ? payload.affiliateAccountId
            : ""

    if (!accountId) return null
    return { accountType, accountId }
  } catch {
    return null
  }
}

export async function isPortalEmailTaken(
  normalizedEmail: string,
  exclude?: { performerId?: string; affiliateAccountId?: string }
): Promise<boolean> {
  await ensureDbSchemaSynced()

  const [performerClash, partnerClash] = await Promise.all([
    prisma.performer.findFirst({
      where: {
        portalEmail: { equals: normalizedEmail, mode: "insensitive" },
        ...(exclude?.performerId ? { NOT: { id: exclude.performerId } } : {}),
      },
      select: { id: true },
    }),
    prisma.affiliateAccount.findFirst({
      where: {
        portalEmail: { equals: normalizedEmail, mode: "insensitive" },
        ...(exclude?.affiliateAccountId ? { NOT: { id: exclude.affiliateAccountId } } : {}),
      },
      select: { id: true },
    }),
  ])

  return Boolean(performerClash || partnerClash)
}

export async function getCreatorSession(): Promise<CreatorSession | null> {
  try {
    const cookieStore = await cookies()
    const token = cookieStore.get(CREATOR_SESSION_COOKIE)?.value
    const verified = await verifyCreatorSessionToken(token)
    if (!verified) return null

    await ensureDbSchemaSynced()

    if (verified.accountType === "partner") {
      const affiliate = await prisma.affiliateAccount.findUnique({
        where: { id: verified.accountId },
        select: {
          id: true,
          name: true,
          portalEmail: true,
          portalActive: true,
          portalPassword: true,
          portalPayoutMethod: true,
          portalPayoutDetails: true,
        },
      })

      if (
        !affiliate ||
        !affiliate.portalActive ||
        !affiliate.portalEmail ||
        !affiliate.portalPassword
      ) {
        return null
      }

      return {
        accountType: "partner",
        accountId: affiliate.id,
        performerId: null,
        affiliateAccountId: affiliate.id,
        name: affiliate.name,
        slug: "",
        profileImage: null,
        portalEmail: affiliate.portalEmail,
        portalPayoutMethod: affiliate.portalPayoutMethod,
        portalPayoutDetails: affiliate.portalPayoutDetails,
      }
    }

    const performer = await prisma.performer.findUnique({
      where: { id: verified.accountId },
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

    if (
      !performer ||
      !performer.portalActive ||
      !performer.portalEmail ||
      !performer.portalPassword
    ) {
      return null
    }

    return {
      accountType: "performer",
      accountId: performer.id,
      performerId: performer.id,
      affiliateAccountId: null,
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
