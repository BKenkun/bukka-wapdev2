import { NextRequest, NextResponse } from "next/server"
import { hash } from "bcryptjs"
import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import {
  checkCreatorAuthRateLimit,
  getRequestClientIp,
  hashPortalToken,
  setCreatorSessionCookie,
  signCreatorSessionToken,
  verifySameOriginRequest,
  type PortalAccountType,
} from "@/lib/creator-auth"
import { sendEmail, CreatorSecurityAlertTemplate } from "@/lib/email"
import { z } from "zod"

const activateSchema = z.object({
  token: z.string().min(16, "Token inválido").max(256),
  password: z
    .string()
    .min(8, "La contraseña debe tener al menos 8 caracteres")
    .max(128, "La contraseña es demasiado larga"),
  acceptedTerms: z.boolean().optional(),
})

async function findAccountByToken(rawToken: string): Promise<{
  accountType: PortalAccountType
  id: string
  name: string
  portalEmail: string | null
  profileImage: string | null
  portalTermsAcceptedAt: Date | null
  hadPassword: boolean
} | null> {
  await ensureDbSchemaSynced()
  const tokenHash = hashPortalToken(rawToken)
  const candidates = [tokenHash, rawToken.trim()]
  const now = new Date()

  const performer = await prisma.performer.findFirst({
    where: {
      portalInviteToken: { in: candidates },
      portalInviteExpiresAt: { gt: now },
    },
    select: {
      id: true,
      name: true,
      portalEmail: true,
      profileImage: true,
      portalTermsAcceptedAt: true,
      portalPassword: true,
    },
  })

  if (performer && performer.portalEmail) {
    return {
      accountType: "performer",
      id: performer.id,
      name: performer.name,
      portalEmail: performer.portalEmail,
      profileImage: performer.profileImage,
      portalTermsAcceptedAt: performer.portalTermsAcceptedAt,
      hadPassword: Boolean(performer.portalPassword),
    }
  }

  const affiliate = await prisma.affiliateAccount.findFirst({
    where: {
      portalInviteToken: { in: candidates },
      portalInviteExpiresAt: { gt: now },
    },
    select: {
      id: true,
      name: true,
      portalEmail: true,
      portalTermsAcceptedAt: true,
      portalPassword: true,
    },
  })

  if (affiliate && affiliate.portalEmail) {
    return {
      accountType: "partner",
      id: affiliate.id,
      name: affiliate.name,
      portalEmail: affiliate.portalEmail,
      profileImage: null,
      portalTermsAcceptedAt: affiliate.portalTermsAcceptedAt,
      hadPassword: Boolean(affiliate.portalPassword),
    }
  }

  return null
}

export async function GET(req: NextRequest) {
  const ip = getRequestClientIp(req)
  const limit = checkCreatorAuthRateLimit({
    bucket: "creator_activate_check",
    key: ip,
    maxAttempts: 30,
    windowMs: 15 * 60 * 1000,
  })
  if (!limit.allowed) {
    return NextResponse.json(
      { valid: false, error: "Demasiados intentos. Espera unos minutos antes de reintentar." },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    )
  }

  const token = req.nextUrl.searchParams.get("token")?.trim()
  if (!token) {
    return NextResponse.json(
      { valid: false, error: "Falta el token de activación" },
      { status: 400 }
    )
  }

  const account = await findAccountByToken(token)
  if (!account || !account.portalEmail) {
    return NextResponse.json(
      {
        valid: false,
        error:
          "Este enlace no es válido o ha caducado. Solicita uno nuevo desde el inicio de sesión o a administración.",
      },
      { status: 400 }
    )
  }

  return NextResponse.json({
    valid: true,
    accountType: account.accountType,
    performerName: account.name,
    portalEmail: account.portalEmail,
    profileImage: account.profileImage,
    termsAccepted: Boolean(account.portalTermsAcceptedAt),
  })
}

export async function POST(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json({ error: "Origen no permitido" }, { status: 403 })
  }

  const ip = getRequestClientIp(req)
  const limit = checkCreatorAuthRateLimit({
    bucket: "creator_activate",
    key: ip,
    maxAttempts: 12,
    windowMs: 15 * 60 * 1000,
  })
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Demasiados intentos. Espera unos minutos antes de reintentar." },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    )
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 })
  }

  const parsed = activateSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Datos inválidos" },
      { status: 400 }
    )
  }

  const account = await findAccountByToken(parsed.data.token)
  if (!account || !account.portalEmail) {
    return NextResponse.json(
      {
        error:
          "El enlace ha caducado o ya fue utilizado. Pide uno nuevo desde el inicio de sesión o a administración.",
      },
      { status: 400 }
    )
  }

  if (!account.portalTermsAcceptedAt && !parsed.data.acceptedTerms) {
    return NextResponse.json(
      {
        error:
          "Debes aceptar las condiciones del programa de afiliación para activar tu acceso.",
      },
      { status: 400 }
    )
  }

  const passwordHash = await hash(parsed.data.password, 12)
  const tokenHash = hashPortalToken(parsed.data.token)
  const candidates = [tokenHash, parsed.data.token.trim()]
  const now = new Date()
  const termsAcceptedAt = account.portalTermsAcceptedAt ?? now

  const consumed =
    account.accountType === "partner"
      ? await prisma.affiliateAccount.updateMany({
          where: {
            id: account.id,
            portalInviteToken: { in: candidates },
            portalInviteExpiresAt: { gt: now },
          },
          data: {
            portalPassword: passwordHash,
            portalActive: true,
            portalInviteToken: null,
            portalInviteExpiresAt: null,
            portalTermsAcceptedAt: termsAcceptedAt,
          },
        })
      : await prisma.performer.updateMany({
          where: {
            id: account.id,
            portalInviteToken: { in: candidates },
            portalInviteExpiresAt: { gt: now },
          },
          data: {
            portalPassword: passwordHash,
            portalActive: true,
            portalInviteToken: null,
            portalInviteExpiresAt: null,
            portalTermsAcceptedAt: termsAcceptedAt,
          },
        })

  if (consumed.count === 0) {
    return NextResponse.json(
      {
        error:
          "El enlace ha caducado o ya fue utilizado. Pide uno nuevo desde el inicio de sesión o a administración.",
      },
      { status: 400 }
    )
  }

  if (account.hadPassword && account.portalEmail) {
    const baseUrl = (
      process.env.NEXT_PUBLIC_APP_URL ||
      req.nextUrl.origin ||
      "https://bukkakery.com"
    ).replace(/\/$/, "")
    const loginUrl = `${baseUrl}/creadoras/login`

    void sendEmail({
      to: account.portalEmail,
      subject: `Aviso de seguridad: tu contraseña ha sido cambiada · BUKKAKERY`,
      template: "performer/creator-security",
      skipPreferenceCheck: true,
      react: CreatorSecurityAlertTemplate({
        creatorName: account.name,
        mode: "password-changed",
        isPartner: account.accountType === "partner",
        loginUrl,
      }),
      metadata: {
        accountType: account.accountType,
        accountId: account.id,
        action: "password_changed_reset",
      },
    }).catch((err) =>
      console.error("[CreatorActivate] Password alert email error:", err)
    )
  }

  const sessionToken = await signCreatorSessionToken(account.id, account.accountType)
  const res = NextResponse.json({
    ok: true,
    name: account.name,
    accountType: account.accountType,
  })
  setCreatorSessionCookie(res, sessionToken, req)
  return res
}
