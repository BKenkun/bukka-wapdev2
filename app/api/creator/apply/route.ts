import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import {
  checkCreatorAuthRateLimit,
  getRequestClientIp,
  verifySameOriginRequest,
} from "@/lib/creator-auth"

const ALLOWED_PLATFORMS = [
  "x",
  "instagram",
  "tiktok",
  "onlyfans",
  "youtube",
  "telegram",
  "website",
  "agency",
  "other",
] as const

function normalizeAndValidatePublicUrl(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > 300) return null

  // Reject explicit dangerous schemes before adding https://
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    if (!/^https?:\/\//i.test(trimmed)) return null
  }

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`

  try {
    const parsed = new URL(candidate)
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null
    }
    const host = parsed.hostname.toLowerCase()
    if (
      !host ||
      !host.includes(".") ||
      host === "localhost" ||
      host.endsWith(".local") ||
      /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host)
    ) {
      return null
    }
    return parsed.toString()
  } catch {
    return null
  }
}

const socialLinkSchema = z.object({
  platform: z.enum(ALLOWED_PLATFORMS),
  url: z.string().trim().min(4).max(300),
})

const applySchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180),
  primaryPlatform: z.enum(ALLOWED_PLATFORMS),
  followerCount: z.coerce.number().int().min(0).max(500_000_000),
  socialLinks: z.array(socialLinkSchema).min(1).max(5),
  country: z.string().trim().max(100).optional().default(""),
  pitch: z.string().trim().min(20).max(2000),
  confirmAdult: z.boolean().refine((v) => v === true, {
    message: "You must confirm that you are 18 or older",
  }),
  websiteTrap: z.string().optional().default(""),
})

export async function POST(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 })
  }

  const ip = getRequestClientIp(req)
  const ipLimit = checkCreatorAuthRateLimit({
    bucket: "affiliate_apply_ip",
    key: ip,
    maxAttempts: 5,
    windowMs: 15 * 60 * 1000,
  })
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: "Too many submissions. Please try again later." },
      {
        status: 429,
        headers: { "Retry-After": String(ipLimit.retryAfterSeconds) },
      }
    )
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 })
  }

  // Silently discard honeypot bot submissions
  if (
    body &&
    typeof body === "object" &&
    "websiteTrap" in body &&
    typeof (body as { websiteTrap?: unknown }).websiteTrap === "string" &&
    (body as { websiteTrap: string }).websiteTrap.trim().length > 0
  ) {
    return NextResponse.json({ ok: true, id: "received" })
  }

  const parsed = applySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid application data" },
      { status: 400 }
    )
  }

  const normalizedEmail = parsed.data.email.toLowerCase()
  const emailLimit = checkCreatorAuthRateLimit({
    bucket: "affiliate_apply_email",
    key: normalizedEmail,
    maxAttempts: 3,
    windowMs: 15 * 60 * 1000,
  })
  if (!emailLimit.allowed) {
    return NextResponse.json(
      { error: "Too many submissions for this email. Please wait a few minutes." },
      {
        status: 429,
        headers: { "Retry-After": String(emailLimit.retryAfterSeconds) },
      }
    )
  }

  // Validate and normalize every social URL strictly to http/https public hosts
  const sanitizedLinks: Array<{ platform: string; url: string }> = []
  const seenUrls = new Set<string>()
  for (const item of parsed.data.socialLinks) {
    const safeUrl = normalizeAndValidatePublicUrl(item.url)
    if (!safeUrl) {
      return NextResponse.json(
        { error: "Please enter valid public website or social media URLs (https://...)" },
        { status: 400 }
      )
    }
    if (!seenUrls.has(safeUrl.toLowerCase())) {
      seenUrls.add(safeUrl.toLowerCase())
      sanitizedLinks.push({ platform: item.platform, url: safeUrl })
    }
  }

  if (sanitizedLinks.length === 0) {
    return NextResponse.json(
      { error: "Add at least one public social profile or website link" },
      { status: 400 }
    )
  }

  await ensureDbSchemaSynced()

  // Prevent duplicate pending applications without revealing existing account status
  const existingPending = await prisma.affiliateApplication.findFirst({
    where: {
      email: { equals: normalizedEmail, mode: "insensitive" },
      status: "PENDING",
    },
    select: { id: true },
  })

  if (existingPending) {
    return NextResponse.json(
      { error: "An application with this email is already pending review." },
      { status: 409 }
    )
  }

  const created = await prisma.affiliateApplication.create({
    data: {
      name: parsed.data.name,
      email: normalizedEmail,
      primaryPlatform: parsed.data.primaryPlatform,
      followerCount: parsed.data.followerCount,
      socialLinks: sanitizedLinks,
      country: parsed.data.country || null,
      pitch: parsed.data.pitch,
      status: "PENDING",
    },
    select: {
      id: true,
      status: true,
      createdAt: true,
    },
  })

  return NextResponse.json({
    ok: true,
    id: created.id,
    status: created.status,
  })
}
