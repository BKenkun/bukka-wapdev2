import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import {
  checkCreatorAuthRateLimit,
  generatePortalInviteToken,
  getRequestClientIp,
  verifySameOriginRequest,
} from "@/lib/creator-auth"
import { sendTemplateEmail, CreatorPortalInviteTemplate } from "@/lib/email"
import { z } from "zod"

const forgotSchema = z.object({
  email: z.string().email("Introduce un email válido"),
})

const RESET_TTL_MS = 60 * 60 * 1000 // 1 hora
const RATE_WINDOW_MS = 15 * 60 * 1000 // 15 minutos

const GENERIC_SUCCESS_MESSAGE =
  "Si existe una cuenta activa con ese email, te hemos enviado un enlace de recuperación válido durante 1 hora."

export async function POST(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json({ error: "Origen no permitido" }, { status: 403 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 })
  }

  const parsed = forgotSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Email inválido" },
      { status: 400 }
    )
  }

  const email = parsed.data.email.trim().toLowerCase()
  const ip = getRequestClientIp(req)

  const ipLimit = checkCreatorAuthRateLimit({
    bucket: "creator_forgot_ip",
    key: ip,
    maxAttempts: 10,
    windowMs: RATE_WINDOW_MS,
  })
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: "Demasiadas solicitudes. Espera unos minutos antes de volver a intentarlo." },
      {
        status: 429,
        headers: { "Retry-After": String(ipLimit.retryAfterSeconds) },
      }
    )
  }

  const emailLimit = checkCreatorAuthRateLimit({
    bucket: "creator_forgot_email",
    key: `${ip}:${email}`,
    maxAttempts: 3,
    windowMs: RATE_WINDOW_MS,
  })
  const globalEmailLimit = checkCreatorAuthRateLimit({
    bucket: "creator_forgot_email_global",
    key: email,
    maxAttempts: 5,
    windowMs: RATE_WINDOW_MS,
  })
  if (!emailLimit.allowed || !globalEmailLimit.allowed) {
    const retryAfter = Math.max(
      emailLimit.retryAfterSeconds,
      globalEmailLimit.retryAfterSeconds
    )
    return NextResponse.json(
      { error: "Ya hemos enviado un enlace recientemente. Espera unos minutos o revisa tu carpeta de spam." },
      {
        status: 429,
        headers: { "Retry-After": String(retryAfter) },
      }
    )
  }

  await ensureDbSchemaSynced()

  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin || "https://bukkakery.com"

  const performer = await prisma.performer.findFirst({
    where: {
      portalEmail: { equals: email, mode: "insensitive" },
      portalActive: true,
    },
    select: { id: true, name: true, portalEmail: true },
  })

  if (performer?.portalEmail) {
    const { rawToken, tokenHash } = generatePortalInviteToken()
    const expiresAt = new Date(Date.now() + RESET_TTL_MS)

    await prisma.performer.update({
      where: { id: performer.id },
      data: {
        portalInviteToken: tokenHash,
        portalInviteExpiresAt: expiresAt,
      },
    })

    const resetUrl = `${baseUrl.replace(/\/$/, "")}/creadoras/activar?token=${rawToken}&mode=reset`
    await sendTemplateEmail({
      to: performer.portalEmail,
      template: "performer/creator-invite",
      react: CreatorPortalInviteTemplate({
        performerName: performer.name,
        activateUrl: resetUrl,
        codes: [],
        mode: "reset",
        isPartner: false,
      }),
      metadata: { performerId: performer.id, action: "portal_password_reset" },
    }).catch((err) => console.error("[CreatorForgotPassword] Email error:", err))

    return NextResponse.json({ ok: true, message: GENERIC_SUCCESS_MESSAGE })
  }

  const affiliate = await prisma.affiliateAccount.findFirst({
    where: {
      portalEmail: { equals: email, mode: "insensitive" },
      portalActive: true,
    },
    select: { id: true, name: true, portalEmail: true },
  })

  if (affiliate?.portalEmail) {
    const { rawToken, tokenHash } = generatePortalInviteToken()
    const expiresAt = new Date(Date.now() + RESET_TTL_MS)

    await prisma.affiliateAccount.update({
      where: { id: affiliate.id },
      data: {
        portalInviteToken: tokenHash,
        portalInviteExpiresAt: expiresAt,
      },
    })

    const resetUrl = `${baseUrl.replace(/\/$/, "")}/creadoras/activar?token=${rawToken}&mode=reset`
    await sendTemplateEmail({
      to: affiliate.portalEmail,
      template: "performer/creator-invite",
      react: CreatorPortalInviteTemplate({
        performerName: affiliate.name,
        activateUrl: resetUrl,
        codes: [],
        mode: "reset",
        isPartner: true,
      }),
      metadata: { affiliateAccountId: affiliate.id, action: "portal_password_reset" },
    }).catch((err) => console.error("[CreatorForgotPassword] Email error:", err))
  }

  // Always return a generic success response to prevent account enumeration
  return NextResponse.json({ ok: true, message: GENERIC_SUCCESS_MESSAGE })
}
