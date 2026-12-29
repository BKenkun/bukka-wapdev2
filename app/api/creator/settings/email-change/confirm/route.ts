import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import {
  checkCreatorAuthRateLimit,
  getRequestClientIp,
  verifySameOriginRequest,
} from "@/lib/creator-auth"
import {
  consumePendingEmailChangeByToken,
  findPendingEmailChangeByToken,
  isPortalEmailTaken,
  type PendingCreatorEmailChange,
} from "@/lib/creator-email-change"
import { sendEmail, CreatorSecurityAlertTemplate } from "@/lib/email"

const confirmSchema = z.object({
  token: z.string().trim().min(16, "Token inválido").max(256),
})

const RATE_WINDOW_MS = 15 * 60 * 1000 // 15 minutos

async function loadMatchingAccount(pending: PendingCreatorEmailChange): Promise<{
  id: string
  name: string
  portalEmail: string
  portalActive: boolean
} | null> {
  if (pending.accountType === "partner") {
    const partner = await prisma.affiliateAccount.findUnique({
      where: { id: pending.accountId },
      select: { id: true, name: true, portalEmail: true, portalActive: true },
    })
    if (!partner || !partner.portalActive || !partner.portalEmail) return null
    if (partner.portalEmail.trim().toLowerCase() !== pending.oldEmail.toLowerCase()) {
      return null
    }
    return {
      id: partner.id,
      name: partner.name,
      portalEmail: partner.portalEmail,
      portalActive: partner.portalActive,
    }
  }

  const performer = await prisma.performer.findUnique({
    where: { id: pending.accountId },
    select: { id: true, name: true, portalEmail: true, portalActive: true },
  })
  if (!performer || !performer.portalActive || !performer.portalEmail) return null
  if (performer.portalEmail.trim().toLowerCase() !== pending.oldEmail.toLowerCase()) {
    return null
  }
  return {
    id: performer.id,
    name: performer.name,
    portalEmail: performer.portalEmail,
    portalActive: performer.portalActive,
  }
}

export async function GET(req: NextRequest) {
  const ip = getRequestClientIp(req)
  const limit = checkCreatorAuthRateLimit({
    bucket: "creator_email_confirm_check",
    key: ip,
    maxAttempts: 30,
    windowMs: RATE_WINDOW_MS,
  })
  if (!limit.allowed) {
    return NextResponse.json(
      {
        valid: false,
        error: "Demasiados intentos. Espera unos minutos antes de reintentar.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    )
  }

  const token = req.nextUrl.searchParams.get("token")?.trim()
  if (!token) {
    return NextResponse.json(
      { valid: false, error: "Falta el token de confirmación" },
      { status: 400 }
    )
  }

  await ensureDbSchemaSynced()
  const pending = await findPendingEmailChangeByToken(token)
  if (!pending) {
    return NextResponse.json(
      {
        valid: false,
        error:
          "Este enlace de confirmación no es válido, ha caducado o ya fue utilizado.",
      },
      { status: 400 }
    )
  }

  const account = await loadMatchingAccount(pending)
  if (!account) {
    return NextResponse.json(
      {
        valid: false,
        error:
          "Esta solicitud de cambio de correo ya no está vigente. Solicita una nueva desde Ajustes.",
      },
      { status: 400 }
    )
  }

  const taken = await isPortalEmailTaken({
    email: pending.newEmail,
    excludeAccountType: pending.accountType,
    excludeAccountId: pending.accountId,
  })
  if (taken) {
    return NextResponse.json(
      {
        valid: false,
        error: "Ese correo electrónico ya está en uso en otra cuenta del portal.",
      },
      { status: 409 }
    )
  }

  return NextResponse.json({
    valid: true,
    accountType: pending.accountType,
    creatorName: account.name,
    oldEmail: pending.oldEmail,
    newEmail: pending.newEmail,
    expiresAt: pending.expiresAt,
  })
}

export async function POST(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json({ error: "Origen no permitido" }, { status: 403 })
  }

  const ip = getRequestClientIp(req)
  const limit = checkCreatorAuthRateLimit({
    bucket: "creator_email_confirm",
    key: ip,
    maxAttempts: 12,
    windowMs: RATE_WINDOW_MS,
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

  const parsed = confirmSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Token inválido" },
      { status: 400 }
    )
  }

  await ensureDbSchemaSynced()
  const pending = await findPendingEmailChangeByToken(parsed.data.token)
  if (!pending) {
    return NextResponse.json(
      {
        error:
          "Este enlace de confirmación no es válido, ha caducado o ya fue utilizado.",
      },
      { status: 400 }
    )
  }

  const account = await loadMatchingAccount(pending)
  if (!account) {
    return NextResponse.json(
      {
        error:
          "Esta solicitud de cambio de correo ya no está vigente. Solicita una nueva desde Ajustes.",
      },
      { status: 400 }
    )
  }

  const taken = await isPortalEmailTaken({
    email: pending.newEmail,
    excludeAccountType: pending.accountType,
    excludeAccountId: pending.accountId,
  })
  if (taken) {
    return NextResponse.json(
      { error: "Ese correo electrónico ya está en uso en otra cuenta del portal." },
      { status: 409 }
    )
  }

  const consumed = await consumePendingEmailChangeByToken(parsed.data.token)
  if (!consumed) {
    return NextResponse.json(
      {
        error: "Este enlace de confirmación ya fue utilizado o ha caducado.",
      },
      { status: 400 }
    )
  }

  const updated =
    consumed.accountType === "partner"
      ? await prisma.affiliateAccount.updateMany({
          where: {
            id: consumed.accountId,
            portalEmail: { equals: consumed.oldEmail, mode: "insensitive" },
          },
          data: {
            portalEmail: consumed.newEmail,
          },
        })
      : await prisma.performer.updateMany({
          where: {
            id: consumed.accountId,
            portalEmail: { equals: consumed.oldEmail, mode: "insensitive" },
          },
          data: {
            portalEmail: consumed.newEmail,
          },
        })

  if (updated.count === 0) {
    return NextResponse.json(
      { error: "No se pudo completar el cambio porque el correo actual ya cambió." },
      { status: 409 }
    )
  }

  const isPartner = consumed.accountType === "partner"

  await sendEmail({
    to: consumed.oldEmail,
    subject: `Aviso de seguridad: tu correo de acceso ha cambiado · BUKKAKERY`,
    template: "performer/creator-security",
    skipPreferenceCheck: true,
    react: CreatorSecurityAlertTemplate({
      creatorName: account.name,
      mode: "email-change-completed",
      isPartner,
      oldEmail: consumed.oldEmail,
      newEmail: consumed.newEmail,
    }),
    metadata: {
      accountType: consumed.accountType,
      accountId: consumed.accountId,
      action: "email_change_completed_alert",
    },
  }).catch((err) =>
    console.error("[CreatorEmailConfirm] Completion alert error:", err)
  )

  return NextResponse.json({
    ok: true,
    accountType: consumed.accountType,
    oldEmail: consumed.oldEmail,
    newEmail: consumed.newEmail,
  })
}
