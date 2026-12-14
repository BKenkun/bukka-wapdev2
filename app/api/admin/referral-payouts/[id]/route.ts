import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import { hasPermission, type AdminRole } from "@/lib/admin-permissions"
import { sendTemplateEmail, CreatorPayoutUpdateTemplate } from "@/lib/email"
import { z } from "zod"

const patchSchema = z.object({
  status: z.enum(["APPROVED", "PAID", "REJECTED"]),
  reference: z.string().max(120).nullable().optional(),
  rejectionReason: z.string().max(500).nullable().optional(),
  adminNotes: z.string().max(500).nullable().optional(),
})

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

  const existing = await prisma.referralPayout.findUnique({
    where: { id },
    include: {
      performer: {
        select: { id: true, name: true, portalEmail: true },
      },
      affiliateAccount: {
        select: { id: true, name: true, portalEmail: true },
      },
    },
  })

  if (!existing) {
    return NextResponse.json({ error: "Solicitud no encontrada" }, { status: 404 })
  }

  if (existing.status === "PAID" || existing.status === "REJECTED") {
    return NextResponse.json(
      { error: "Esta liquidación ya está cerrada y no puede modificarse" },
      { status: 400 }
    )
  }

  const now = new Date()
  const nextStatus = parsed.data.status

  const updated = await prisma.referralPayout.update({
    where: { id },
    data: {
      status: nextStatus,
      ...(parsed.data.reference !== undefined ? { reference: parsed.data.reference } : {}),
      ...(parsed.data.adminNotes !== undefined ? { adminNotes: parsed.data.adminNotes } : {}),
      ...(nextStatus === "APPROVED" ? { approvedAt: existing.approvedAt ?? now } : {}),
      ...(nextStatus === "PAID"
        ? {
            approvedAt: existing.approvedAt ?? now,
            paidAt: now,
          }
        : {}),
      ...(nextStatus === "REJECTED"
        ? {
            rejectedAt: now,
            rejectionReason: parsed.data.rejectionReason?.trim() || null,
          }
        : {}),
    },
  })

  const portalEmail =
    existing.performer?.portalEmail || existing.affiliateAccount?.portalEmail
  if (portalEmail) {
    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin || "https://bukkakery.com"
    void sendTemplateEmail({
      to: portalEmail,
      template: "performer/payout-update",
      react: CreatorPayoutUpdateTemplate({
        performerName:
          existing.performer?.name || existing.affiliateAccount?.name || existing.ownerName,
        amount: Number(updated.amount),
        status: nextStatus,
        portalUrl: `${appUrl.replace(/\/$/, "")}/creadoras`,
        reference: updated.reference,
        rejectionReason: updated.rejectionReason,
      }),
      metadata: { payoutId: updated.id, status: nextStatus },
    }).catch((err) => console.error("[Payout Email] Error:", err))
  }

  return NextResponse.json({
    payout: {
      id: updated.id,
      status: updated.status,
      amount: Number(updated.amount),
      reference: updated.reference,
      approvedAt: updated.approvedAt?.toISOString() ?? null,
      paidAt: updated.paidAt?.toISOString() ?? null,
      rejectedAt: updated.rejectedAt?.toISOString() ?? null,
    },
  })
}
