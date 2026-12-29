import { NextRequest, NextResponse } from "next/server"
import { compare } from "bcryptjs"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import {
  checkCreatorAuthRateLimit,
  getCreatorSession,
  getRequestClientIp,
  verifySameOriginRequest,
} from "@/lib/creator-auth"
import {
  cancelPendingEmailChange,
  createPendingEmailChange,
  getPendingEmailChangeForAccount,
  isPortalEmailTaken,
} from "@/lib/creator-email-change"
import { sendEmail, CreatorSecurityAlertTemplate } from "@/lib/email"

const requestEmailChangeSchema = z.object({
  newEmail: z
    .string()
    .trim()
    .email("Introduce un correo electrónico válido")
    .max(254, "El correo es demasiado largo"),
  currentPassword: z
    .string()
    .min(1, "Introduce tu contraseña actual para confirmar el cambio")
    .max(128),
})

const RATE_WINDOW_MS = 15 * 60 * 1000 // 15 minutos

export async function GET() {
  const session = await getCreatorSession()
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  await ensureDbSchemaSynced()
  const pending = await getPendingEmailChangeForAccount(
    session.accountType,
    session.accountId
  )

  return NextResponse.json({
    currentEmail: session.portalEmail,
    pending,
  })
}

export async function POST(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json({ error: "Origen no permitido" }, { status: 403 })
  }

  const session = await getCreatorSession()
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const ip = getRequestClientIp(req)
  const ipLimit = checkCreatorAuthRateLimit({
    bucket: "creator_email_change_ip",
    key: ip,
    maxAttempts: 10,
    windowMs: RATE_WINDOW_MS,
  })
  const accountLimit = checkCreatorAuthRateLimit({
    bucket: "creator_email_change_acct",
    key: `${session.accountType}:${session.accountId}`,
    maxAttempts: 5,
    windowMs: RATE_WINDOW_MS,
  })

  if (!ipLimit.allowed || !accountLimit.allowed) {
    const retryAfter = Math.max(
      ipLimit.retryAfterSeconds,
      accountLimit.retryAfterSeconds
    )
    return NextResponse.json(
      {
        error:
          "Has realizado demasiadas solicitudes. Espera unos minutos antes de volver a intentarlo.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(retryAfter) },
      }
    )
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 })
  }

  const parsed = requestEmailChangeSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Datos inválidos" },
      { status: 400 }
    )
  }

  await ensureDbSchemaSynced()

  const oldEmail = session.portalEmail.trim().toLowerCase()
  const newEmail = parsed.data.newEmail.trim().toLowerCase()

  if (newEmail === oldEmail) {
    return NextResponse.json(
      { error: "El nuevo correo debe ser diferente a tu correo actual" },
      { status: 400 }
    )
  }

  const isPartner = session.accountType === "partner"
  const accountRecord =
    isPartner && session.affiliateAccountId
      ? await prisma.affiliateAccount.findUnique({
          where: { id: session.affiliateAccountId },
          select: { portalPassword: true },
        })
      : session.performerId
        ? await prisma.performer.findUnique({
            where: { id: session.performerId },
            select: { portalPassword: true },
          })
        : null

  if (!accountRecord?.portalPassword) {
    return NextResponse.json(
      { error: "No se pudo verificar tu contraseña actual" },
      { status: 400 }
    )
  }

  const matches = await compare(
    parsed.data.currentPassword,
    accountRecord.portalPassword
  )
  if (!matches) {
    return NextResponse.json(
      { error: "La contraseña actual es incorrecta" },
      { status: 400 }
    )
  }

  const taken = await isPortalEmailTaken({
    email: newEmail,
    excludeAccountType: session.accountType,
    excludeAccountId: session.accountId,
  })
  if (taken) {
    return NextResponse.json(
      { error: "Ese correo ya está en uso en otra cuenta del portal" },
      { status: 409 }
    )
  }

  const { rawToken, expiresAt } = await createPendingEmailChange({
    accountType: session.accountType,
    accountId: session.accountId,
    oldEmail,
    newEmail,
  })

  const baseUrl = (
    process.env.NEXT_PUBLIC_APP_URL ||
    req.nextUrl.origin ||
    "https://bukkakery.com"
  ).replace(/\/$/, "")
  const confirmUrl = `${baseUrl}/creadoras/confirmar-email?token=${encodeURIComponent(rawToken)}`
  const loginUrl = `${baseUrl}/creadoras/login`
  const portalLabel = isPartner ? "Portal de Afiliados" : "Portal de Creadoras"

  const [verifyRes, alertRes] = await Promise.all([
    sendEmail({
      to: newEmail,
      subject: `Confirma tu nuevo correo · ${portalLabel} BUKKAKERY`,
      template: "performer/creator-security",
      skipPreferenceCheck: true,
      react: CreatorSecurityAlertTemplate({
        creatorName: session.name,
        mode: "verify-new-email",
        isPartner,
        oldEmail,
        newEmail,
        confirmUrl,
      }),
      metadata: {
        accountType: session.accountType,
        accountId: session.accountId,
        action: "email_change_verify",
      },
    }).catch((err) => {
      console.error("[CreatorEmailChange] Verify email error:", err)
      return { success: false as const }
    }),
    sendEmail({
      to: oldEmail,
      subject: `Aviso de seguridad: solicitud de cambio de correo · BUKKAKERY`,
      template: "performer/creator-security",
      skipPreferenceCheck: true,
      react: CreatorSecurityAlertTemplate({
        creatorName: session.name,
        mode: "email-change-requested",
        isPartner,
        oldEmail,
        newEmail,
        loginUrl,
      }),
      metadata: {
        accountType: session.accountType,
        accountId: session.accountId,
        action: "email_change_requested_alert",
      },
    }).catch((err) => {
      console.error("[CreatorEmailChange] Old email alert error:", err)
      return { success: false as const }
    }),
  ])

  return NextResponse.json({
    ok: true,
    pending: {
      newEmail,
      expiresAt: expiresAt.toISOString(),
    },
    verificationEmailSent: Boolean(verifyRes?.success),
    securityAlertSent: Boolean(alertRes?.success),
  })
}

export async function DELETE(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json({ error: "Origen no permitido" }, { status: 403 })
  }

  const session = await getCreatorSession()
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  await ensureDbSchemaSynced()
  await cancelPendingEmailChange(session.accountType, session.accountId)

  return NextResponse.json({ ok: true })
}
