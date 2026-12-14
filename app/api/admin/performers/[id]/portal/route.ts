import { NextRequest, NextResponse } from "next/server"
import { hash } from "bcryptjs"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { hasPermission, type AdminRole } from "@/lib/admin-permissions"
import { sendTemplateEmail, CreatorPortalInviteTemplate } from "@/lib/email"
import { generatePortalInviteToken, isPortalEmailTaken } from "@/lib/creator-auth"
import { z } from "zod"

function canManagePerformerPortal(role: AdminRole | null | undefined) {
  return hasPermission(role, "performers") || hasPermission(role, "referrals")
}

const patchSchema = z.object({
  portalEmail: z.string().email("Email inválido").nullable().optional(),
  portalActive: z.boolean().optional(),
  password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres").max(128).optional(),
})

const inviteSchema = z.object({
  portalEmail: z.string().email("Introduce un email válido").optional(),
  sendEmail: z.boolean().optional().default(true),
})

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  const role = session?.user?.adminRole as AdminRole | null
  if (!session?.user?.id || !canManagePerformerPortal(role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { id } = await ctx.params
  const performer = await prisma.performer.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      portalEmail: true,
      portalActive: true,
      portalPassword: true,
      portalPayoutMethod: true,
      portalPayoutDetails: true,
      portalInviteToken: true,
      portalInviteExpiresAt: true,
    },
  })
  if (!performer) {
    return NextResponse.json({ error: "Actriz no encontrada" }, { status: 404 })
  }

  return NextResponse.json({
    portal: {
      id: performer.id,
      name: performer.name,
      portalEmail: performer.portalEmail,
      portalActive: performer.portalActive,
      hasPassword: Boolean(performer.portalPassword),
      portalPayoutMethod: performer.portalPayoutMethod,
      portalPayoutDetails: performer.portalPayoutDetails,
      hasPendingInvite:
        Boolean(performer.portalInviteToken) &&
        Boolean(performer.portalInviteExpiresAt) &&
        performer.portalInviteExpiresAt! > new Date(),
      portalInviteExpiresAt: performer.portalInviteExpiresAt?.toISOString() ?? null,
    },
  })
}

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  const role = session?.user?.adminRole as AdminRole | null
  if (!session?.user?.id || !canManagePerformerPortal(role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { id } = await ctx.params
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 })
  }

  const parsed = patchSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Datos inválidos" },
      { status: 400 }
    )
  }

  const data: Record<string, unknown> = {}
  if (parsed.data.portalEmail !== undefined) {
    const normalized = parsed.data.portalEmail
      ? parsed.data.portalEmail.trim().toLowerCase()
      : null
    if (normalized) {
      const taken = await isPortalEmailTaken(normalized, { performerId: id })
      if (taken) {
        return NextResponse.json(
          { error: "Ese email ya está asignado a otra cuenta del portal" },
          { status: 400 }
        )
      }
    }
    data.portalEmail = normalized
  }

  if (parsed.data.portalActive !== undefined) {
    data.portalActive = parsed.data.portalActive
  }

  if (parsed.data.password) {
    data.portalPassword = await hash(parsed.data.password, 12)
    data.portalInviteToken = null
    data.portalInviteExpiresAt = null
  }

  try {
    const updated = await prisma.performer.update({
      where: { id },
      data,
      select: {
        id: true,
        portalEmail: true,
        portalActive: true,
        portalPassword: true,
      },
    })

    return NextResponse.json({
      portal: {
        id: updated.id,
        portalEmail: updated.portalEmail,
        portalActive: updated.portalActive,
        hasPassword: Boolean(updated.portalPassword),
      },
    })
  } catch {
    return NextResponse.json({ error: "Actriz no encontrada" }, { status: 404 })
  }
}

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  const role = session?.user?.adminRole as AdminRole | null
  if (!session?.user?.id || !canManagePerformerPortal(role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { id } = await ctx.params
  let body: unknown = {}
  try {
    body = await req.json()
  } catch {
    body = {}
  }

  const parsed = inviteSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Datos inválidos" },
      { status: 400 }
    )
  }

  const performer = await prisma.performer.findUnique({
    where: { id },
    include: {
      ReferralCode: {
        where: { isActive: true },
        select: { code: true },
      },
    },
  })
  if (!performer) {
    return NextResponse.json({ error: "Actriz no encontrada" }, { status: 404 })
  }

  const targetEmail = (parsed.data.portalEmail || performer.portalEmail || "")
    .trim()
    .toLowerCase()

  if (!targetEmail) {
    return NextResponse.json(
      { error: "Introduce un email para el portal antes de generar la invitación" },
      { status: 400 }
    )
  }

  const taken = await isPortalEmailTaken(targetEmail, { performerId: id })
  if (taken) {
    return NextResponse.json(
      { error: "Ese email ya pertenece a otra cuenta del portal" },
      { status: 400 }
    )
  }

  const { rawToken, tokenHash } = generatePortalInviteToken()
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) // 7 días

  await prisma.performer.update({
    where: { id },
    data: {
      portalEmail: targetEmail,
      portalActive: true,
      portalInviteToken: tokenHash,
      portalInviteExpiresAt: expiresAt,
    },
  })

  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin || "https://bukkakery.com"
  const activateUrl = `${baseUrl.replace(/\/$/, "")}/creadoras/activar?token=${rawToken}`

  let emailSent = false
  if (parsed.data.sendEmail) {
    const res = await sendTemplateEmail({
      to: targetEmail,
      template: "performer/creator-invite",
      react: CreatorPortalInviteTemplate({
        performerName: performer.name,
        activateUrl,
        codes: performer.ReferralCode.map((c) => c.code),
        mode: "invite",
        isPartner: false,
      }),
      metadata: { performerId: performer.id },
    })
    emailSent = res.success
  }

  return NextResponse.json({
    ok: true,
    portalEmail: targetEmail,
    activateUrl,
    expiresAt: expiresAt.toISOString(),
    emailSent,
  })
}
