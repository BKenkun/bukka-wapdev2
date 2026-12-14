import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import { hasPermission, type AdminRole } from "@/lib/admin-permissions"
import {
  generatePortalInviteToken,
  isPortalEmailTaken,
} from "@/lib/creator-auth"
import { sendTemplateEmail, CreatorPortalInviteTemplate } from "@/lib/email"

const approveSchema = z.object({
  action: z.literal("approve"),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{3,32}$/, "El código debe tener 3–32 caracteres (A-Z, 0-9, _ o -)"),
  discountPercent: z.coerce.number().min(0).max(100).default(10),
  commissionPercent: z.coerce.number().min(0).max(100).default(20),
  continueRecurringOnDisable: z.boolean().optional().default(true),
  sendEmail: z.boolean().optional().default(true),
  adminNotes: z.string().trim().max(1000).optional().default(""),
})

const rejectSchema = z.object({
  action: z.literal("reject"),
  rejectionReason: z.string().trim().max(500).optional().default(""),
  adminNotes: z.string().trim().max(1000).optional().default(""),
})

const noteSchema = z.object({
  action: z.literal("note"),
  adminNotes: z.string().trim().max(1000).default(""),
})

const patchSchema = z.discriminatedUnion("action", [
  approveSchema,
  rejectSchema,
  noteSchema,
])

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

  await ensureDbSchemaSynced()

  const application = await prisma.affiliateApplication.findUnique({
    where: { id },
  })
  if (!application) {
    return NextResponse.json({ error: "Solicitud no encontrada" }, { status: 404 })
  }

  const reviewerLabel = session.user.email || session.user.name || session.user.id

  if (parsed.data.action === "note") {
    const updated = await prisma.affiliateApplication.update({
      where: { id },
      data: { adminNotes: parsed.data.adminNotes || null },
    })
    return NextResponse.json({ ok: true, application: updated })
  }

  if (parsed.data.action === "reject") {
    if (application.status !== "PENDING") {
      return NextResponse.json(
        { error: "Solo se pueden rechazar solicitudes pendientes" },
        { status: 400 }
      )
    }

    const updated = await prisma.affiliateApplication.update({
      where: { id },
      data: {
        status: "REJECTED",
        rejectionReason: parsed.data.rejectionReason || null,
        adminNotes: parsed.data.adminNotes || application.adminNotes,
        reviewedBy: reviewerLabel,
        reviewedAt: new Date(),
      },
    })

    return NextResponse.json({ ok: true, application: updated })
  }

  // Approve flow: atomically create AffiliateAccount + ReferralCode + 7-day activation invite
  if (application.status !== "PENDING") {
    return NextResponse.json(
      { error: "Esta solicitud ya fue revisada" },
      { status: 400 }
    )
  }

  const normalizedEmail = application.email.trim().toLowerCase()
  const codeValue = parsed.data.code

  const [emailTaken, codeExists] = await Promise.all([
    isPortalEmailTaken(normalizedEmail),
    prisma.referralCode.findUnique({
      where: { code: codeValue },
      select: { id: true },
    }),
  ])

  if (emailTaken) {
    return NextResponse.json(
      {
        error:
          "Ese email ya está asignado a una creadora o cuenta de afiliado existente.",
      },
      { status: 409 }
    )
  }

  if (codeExists) {
    return NextResponse.json(
      { error: `El código ${codeValue} ya existe. Elige otro código.` },
      { status: 409 }
    )
  }

  const { rawToken, tokenHash } = generatePortalInviteToken()
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)

  const result = await prisma.$transaction(async (tx) => {
    const account = await tx.affiliateAccount.create({
      data: {
        name: application.name,
        portalEmail: normalizedEmail,
        portalActive: true,
        portalInviteToken: tokenHash,
        portalInviteExpiresAt: expiresAt,
      },
    })

    const referralCode = await tx.referralCode.create({
      data: {
        code: codeValue,
        performerId: null,
        affiliateAccountId: account.id,
        partnerName: application.name,
        discountPercent: parsed.data.discountPercent,
        commissionPercent: parsed.data.commissionPercent,
        continueRecurringOnDisable: parsed.data.continueRecurringOnDisable,
        label: `Affiliate ${application.name}`,
        isActive: true,
      },
    })

    const updatedApp = await tx.affiliateApplication.update({
      where: { id: application.id },
      data: {
        status: "APPROVED",
        adminNotes: parsed.data.adminNotes || application.adminNotes,
        reviewedBy: reviewerLabel,
        reviewedAt: new Date(),
        affiliateAccountId: account.id,
        referralCodeId: referralCode.id,
      },
    })

    return { account, referralCode, updatedApp }
  })

  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin || "https://bukkakery.com"
  const activateUrl = `${baseUrl.replace(/\/$/, "")}/creadoras/activar?token=${rawToken}`

  let emailSent = false
  if (parsed.data.sendEmail) {
    const mailRes = await sendTemplateEmail({
      to: normalizedEmail,
      template: "performer/creator-invite",
      react: CreatorPortalInviteTemplate({
        performerName: application.name,
        activateUrl,
        codes: [result.referralCode.code],
        mode: "invite",
        isPartner: true,
      }),
      metadata: {
        affiliateAccountId: result.account.id,
        referralCodeId: result.referralCode.id,
        applicationId: application.id,
      },
    })
    emailSent = mailRes.success
  }

  return NextResponse.json({
    ok: true,
    application: result.updatedApp,
    referralCode: {
      id: result.referralCode.id,
      code: result.referralCode.code,
    },
    affiliateAccountId: result.account.id,
    activateUrl,
    expiresAt: expiresAt.toISOString(),
    emailSent,
  })
}

export async function DELETE(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  const role = session?.user?.adminRole as AdminRole | null
  if (!session?.user?.id || !hasPermission(role, "referrals")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { id } = await ctx.params
  await ensureDbSchemaSynced()

  const existing = await prisma.affiliateApplication.findUnique({
    where: { id },
    select: { id: true },
  })
  if (!existing) {
    return NextResponse.json({ error: "Solicitud no encontrada" }, { status: 404 })
  }

  await prisma.affiliateApplication.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}
