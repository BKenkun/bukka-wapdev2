import { NextRequest, NextResponse } from "next/server"
import { compare, hash } from "bcryptjs"
import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import {
  checkCreatorAuthRateLimit,
  getCreatorSession,
  getRequestClientIp,
  verifySameOriginRequest,
} from "@/lib/creator-auth"
import { sendEmail, CreatorSecurityAlertTemplate } from "@/lib/email"
import { updateCreatorNotificationPrefs } from "@/lib/creator-notifications"
import { z } from "zod"

const settingsSchema = z.object({
  portalPayoutMethod: z.string().trim().max(80).nullable().optional(),
  portalPayoutDetails: z.string().trim().max(500).nullable().optional(),
  currentPassword: z.string().optional(),
  newPassword: z
    .string()
    .min(8, "La nueva contraseña debe tener al menos 8 caracteres")
    .max(128)
    .optional(),
  notificationPrefs: z
    .object({
      instantSale: z.boolean().optional(),
      milestones: z.boolean().optional(),
      monthlySummary: z.boolean().optional(),
    })
    .optional(),
})

export async function PATCH(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json({ error: "Origen no permitido" }, { status: 403 })
  }

  const session = await getCreatorSession()
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  await ensureDbSchemaSynced()

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 })
  }

  const parsed = settingsSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Datos inválidos" },
      { status: 400 }
    )
  }

  const data: Record<string, unknown> = {}

  if (parsed.data.portalPayoutMethod !== undefined) {
    data.portalPayoutMethod = parsed.data.portalPayoutMethod || null
  }
  if (parsed.data.portalPayoutDetails !== undefined) {
    data.portalPayoutDetails = parsed.data.portalPayoutDetails || null
  }

  const isPartner = session.accountType === "partner"
  let passwordChanged = false

  if (parsed.data.newPassword) {
    const ip = getRequestClientIp(req)
    const limit = checkCreatorAuthRateLimit({
      bucket: "creator_settings_password",
      key: `${session.accountType}:${session.accountId}:${ip}`,
      maxAttempts: 10,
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

    if (!parsed.data.currentPassword) {
      return NextResponse.json(
        { error: "Introduce tu contraseña actual para cambiarla" },
        { status: 400 }
      )
    }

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

    const matches = await compare(parsed.data.currentPassword, accountRecord.portalPassword)
    if (!matches) {
      return NextResponse.json(
        { error: "La contraseña actual es incorrecta" },
        { status: 400 }
      )
    }

    data.portalPassword = await hash(parsed.data.newPassword, 12)
    passwordChanged = true
  }

  let updatedNotificationPrefs = null
  if (parsed.data.notificationPrefs) {
    updatedNotificationPrefs = await updateCreatorNotificationPrefs(
      session.accountType,
      session.accountId,
      parsed.data.notificationPrefs
    )
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json({
      ok: true,
      ...(updatedNotificationPrefs ? { notificationPrefs: updatedNotificationPrefs } : {}),
    })
  }

  const updated =
    isPartner && session.affiliateAccountId
      ? await prisma.affiliateAccount.update({
          where: { id: session.affiliateAccountId },
          data,
          select: {
            portalPayoutMethod: true,
            portalPayoutDetails: true,
          },
        })
      : await prisma.performer.update({
          where: { id: session.performerId! },
          data,
          select: {
            portalPayoutMethod: true,
            portalPayoutDetails: true,
          },
        })

  if (passwordChanged && session.portalEmail) {
    const baseUrl = (
      process.env.NEXT_PUBLIC_APP_URL ||
      req.nextUrl.origin ||
      "https://bukkakery.com"
    ).replace(/\/$/, "")
    const loginUrl = `${baseUrl}/creadoras/login`

    void sendEmail({
      to: session.portalEmail,
      subject: `Aviso de seguridad: tu contraseña ha sido cambiada · BUKKAKERY`,
      template: "performer/creator-security",
      skipPreferenceCheck: true,
      react: CreatorSecurityAlertTemplate({
        creatorName: session.name,
        mode: "password-changed",
        isPartner,
        loginUrl,
      }),
      metadata: {
        accountType: session.accountType,
        accountId: session.accountId,
        action: "password_changed_settings",
      },
    }).catch((err) =>
      console.error("[CreatorSettings] Password alert email error:", err)
    )
  }

  return NextResponse.json({
    ok: true,
    portalPayoutMethod: updated.portalPayoutMethod,
    portalPayoutDetails: updated.portalPayoutDetails,
    ...(updatedNotificationPrefs ? { notificationPrefs: updatedNotificationPrefs } : {}),
  })
}
