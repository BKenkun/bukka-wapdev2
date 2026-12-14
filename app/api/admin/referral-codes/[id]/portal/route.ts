import { NextRequest, NextResponse } from "next/server"
import { hash } from "bcryptjs"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import { hasPermission, type AdminRole } from "@/lib/admin-permissions"
import { sendTemplateEmail, CreatorPortalInviteTemplate } from "@/lib/email"
import { generatePortalInviteToken, isPortalEmailTaken } from "@/lib/creator-auth"
import { z } from "zod"

const patchSchema = z.object({
  portalEmail: z.string().email("Email inválido").nullable().optional(),
  portalActive: z.boolean().optional(),
  password: z
    .string()
    .min(8, "La contraseña debe tener al menos 8 caracteres")
    .max(128)
    .optional(),
})

const inviteSchema = z.object({
  portalEmail: z.string().email("Introduce un email válido").optional(),
  sendEmail: z.boolean().optional().default(true),
})

async function linkPartnerCodesAndPayouts(
  affiliateAccountId: string,
  partnerName: string | null,
  fallbackCodeId: string
) {
  const cleanName = partnerName?.trim()
  if (cleanName) {
    await prisma.referralCode.updateMany({
      where: {
        performerId: null,
        partnerName: { equals: cleanName, mode: "insensitive" },
        OR: [{ affiliateAccountId: null }, { id: fallbackCodeId }],
      },
      data: { affiliateAccountId },
    })
  } else {
    await prisma.referralCode.update({
      where: { id: fallbackCodeId },
      data: { affiliateAccountId },
    })
  }

  const linkedCodes = await prisma.referralCode.findMany({
    where: { affiliateAccountId },
    select: { id: true, code: true, isActive: true },
    orderBy: { createdAt: "desc" },
  })

  const linkedCodeIds = linkedCodes.map((c) => c.id)
  if (linkedCodeIds.length > 0) {
    await prisma.referralPayout.updateMany({
      where: {
        affiliateAccountId: null,
        performerId: null,
        referralCodeId: { in: linkedCodeIds },
      },
      data: { affiliateAccountId },
    })
  }

  return linkedCodes
}

async function resolvePartnerContext(referralCodeId: string, createIfMissing: boolean) {
  await ensureDbSchemaSynced()

  const referralCode = await prisma.referralCode.findUnique({
    where: { id: referralCodeId },
    select: {
      id: true,
      code: true,
      performerId: true,
      partnerName: true,
      affiliateAccountId: true,
    },
  })

  if (!referralCode) {
    return { error: "Código de referido no encontrado", status: 404 as const }
  }
  if (referralCode.performerId) {
    return {
      error: "Este código pertenece a una actriz. Gestiona su portal desde su ficha de actriz.",
      status: 400 as const,
    }
  }

  const partnerDisplayName = referralCode.partnerName?.trim() || referralCode.code

  let account = referralCode.affiliateAccountId
    ? await prisma.affiliateAccount.findUnique({
        where: { id: referralCode.affiliateAccountId },
      })
    : null

  if (!account && referralCode.partnerName?.trim()) {
    account = await prisma.affiliateAccount.findFirst({
      where: {
        name: { equals: referralCode.partnerName.trim(), mode: "insensitive" },
      },
    })
  }

  if (!account && createIfMissing) {
    account = await prisma.affiliateAccount.create({
      data: {
        name: partnerDisplayName,
        portalActive: false,
      },
    })
  }

  let linkedCodes: Array<{ id: string; code: string; isActive: boolean }> = []
  if (account) {
    linkedCodes = await linkPartnerCodesAndPayouts(
      account.id,
      referralCode.partnerName,
      referralCode.id
    )
  } else {
    const cleanName = referralCode.partnerName?.trim()
    linkedCodes = cleanName
      ? await prisma.referralCode.findMany({
          where: {
            performerId: null,
            partnerName: { equals: cleanName, mode: "insensitive" },
          },
          select: { id: true, code: true, isActive: true },
          orderBy: { createdAt: "desc" },
        })
      : [{ id: referralCode.id, code: referralCode.code, isActive: true }]
  }

  return {
    referralCode,
    partnerDisplayName,
    account,
    linkedCodes,
  }
}

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  const role = session?.user?.adminRole as AdminRole | null
  if (!session?.user?.id || !hasPermission(role, "referrals")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { id } = await ctx.params
  const resolved = await resolvePartnerContext(id, false)
  if ("error" in resolved) {
    return NextResponse.json({ error: resolved.error }, { status: resolved.status })
  }

  const { account, partnerDisplayName, linkedCodes } = resolved

  return NextResponse.json({
    portal: {
      id: account?.id ?? null,
      name: account?.name ?? partnerDisplayName,
      portalEmail: account?.portalEmail ?? null,
      portalActive: account?.portalActive ?? false,
      hasPassword: Boolean(account?.portalPassword),
      portalPayoutMethod: account?.portalPayoutMethod ?? null,
      portalPayoutDetails: account?.portalPayoutDetails ?? null,
      hasPendingInvite:
        Boolean(account?.portalInviteToken) &&
        Boolean(account?.portalInviteExpiresAt) &&
        account!.portalInviteExpiresAt! > new Date(),
      portalInviteExpiresAt: account?.portalInviteExpiresAt?.toISOString() ?? null,
      linkedCodes: linkedCodes.map((c) => c.code),
    },
  })
}

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  const role = session?.user?.adminRole as AdminRole | null
  if (!session?.user?.id || !hasPermission(role, "referrals")) {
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

  const resolved = await resolvePartnerContext(id, true)
  if ("error" in resolved || !resolved.account) {
    return NextResponse.json(
      { error: "error" in resolved ? resolved.error : "Cuenta no encontrada" },
      { status: "status" in resolved ? resolved.status : 404 }
    )
  }

  const account = resolved.account
  const data: Record<string, unknown> = {}

  if (parsed.data.portalEmail !== undefined) {
    const normalized = parsed.data.portalEmail
      ? parsed.data.portalEmail.trim().toLowerCase()
      : null
    if (normalized) {
      const taken = await isPortalEmailTaken(normalized, {
        affiliateAccountId: account.id,
      })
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

  const updated = await prisma.affiliateAccount.update({
    where: { id: account.id },
    data,
    select: {
      id: true,
      name: true,
      portalEmail: true,
      portalActive: true,
      portalPassword: true,
    },
  })

  return NextResponse.json({
    portal: {
      id: updated.id,
      name: updated.name,
      portalEmail: updated.portalEmail,
      portalActive: updated.portalActive,
      hasPassword: Boolean(updated.portalPassword),
      linkedCodes: resolved.linkedCodes.map((c) => c.code),
    },
  })
}

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  const role = session?.user?.adminRole as AdminRole | null
  if (!session?.user?.id || !hasPermission(role, "referrals")) {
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

  const resolved = await resolvePartnerContext(id, true)
  if ("error" in resolved || !resolved.account) {
    return NextResponse.json(
      { error: "error" in resolved ? resolved.error : "Cuenta no encontrada" },
      { status: "status" in resolved ? resolved.status : 404 }
    )
  }

  const account = resolved.account
  const targetEmail = (parsed.data.portalEmail || account.portalEmail || "")
    .trim()
    .toLowerCase()

  if (!targetEmail) {
    return NextResponse.json(
      { error: "Introduce un email para el portal antes de generar la invitación" },
      { status: 400 }
    )
  }

  const taken = await isPortalEmailTaken(targetEmail, {
    affiliateAccountId: account.id,
  })
  if (taken) {
    return NextResponse.json(
      { error: "Ese email ya pertenece a otra cuenta del portal" },
      { status: 400 }
    )
  }

  const { rawToken, tokenHash } = generatePortalInviteToken()
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) // 7 días

  await prisma.affiliateAccount.update({
    where: { id: account.id },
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

  const activeCodes = resolved.linkedCodes.filter((c) => c.isActive).map((c) => c.code)
  let emailSent = false
  if (parsed.data.sendEmail) {
    const res = await sendTemplateEmail({
      to: targetEmail,
      template: "performer/creator-invite",
      react: CreatorPortalInviteTemplate({
        performerName: account.name,
        activateUrl,
        codes: activeCodes.length > 0 ? activeCodes : resolved.linkedCodes.map((c) => c.code),
        mode: "invite",
        isPartner: true,
      }),
      metadata: { affiliateAccountId: account.id, referralCodeId: id },
    })
    emailSent = res.success
  }

  return NextResponse.json({
    ok: true,
    portalEmail: targetEmail,
    activateUrl,
    expiresAt: expiresAt.toISOString(),
    emailSent,
    linkedCodes: resolved.linkedCodes.map((c) => c.code),
  })
}
