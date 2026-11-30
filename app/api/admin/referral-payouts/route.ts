import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { hasPermission, type AdminRole } from "@/lib/admin-permissions"
import { z } from "zod"

const createPayoutSchema = z.object({
  performerId: z.string().min(1).nullable().optional(),
  referralCodeId: z.string().min(1).nullable().optional(),
  ownerName: z.string().min(1).max(120).optional(),
  amount: z.number().positive("El importe debe ser mayor que 0"),
  status: z.enum(["REQUESTED", "APPROVED", "PAID"]).optional().default("PAID"),
  paymentMethod: z.string().max(80).nullable().optional(),
  paymentDetails: z.string().max(500).nullable().optional(),
  reference: z.string().max(120).nullable().optional(),
  adminNotes: z.string().max(500).nullable().optional(),
})

export async function GET(req: NextRequest) {
  const session = await auth()
  const role = session?.user?.adminRole as AdminRole | null
  if (!session?.user?.id || !hasPermission(role, "referrals")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { searchParams } = new URL(req.url)
  const status = searchParams.get("status")
  const performerId = searchParams.get("performerId")

  const where: Record<string, unknown> = {}
  if (status && ["REQUESTED", "APPROVED", "PAID", "REJECTED"].includes(status)) {
    where.status = status
  }
  if (performerId) {
    where.performerId = performerId
  }

  const payouts = await prisma.referralPayout.findMany({
    where,
    orderBy: { requestedAt: "desc" },
    take: 200,
    include: {
      performer: {
        select: { id: true, name: true, slug: true, profileImage: true },
      },
      referralCode: {
        select: { id: true, code: true },
      },
    },
  })

  return NextResponse.json({
    payouts: payouts.map((p) => ({
      id: p.id,
      performerId: p.performerId,
      referralCodeId: p.referralCodeId,
      ownerName: p.performer?.name ?? p.ownerName,
      performer: p.performer,
      code: p.referralCode?.code ?? null,
      amount: Number(p.amount),
      status: p.status,
      paymentMethod: p.paymentMethod,
      paymentDetails: p.paymentDetails,
      reference: p.reference,
      rejectionReason: p.rejectionReason,
      adminNotes: p.adminNotes,
      requestedAt: p.requestedAt.toISOString(),
      approvedAt: p.approvedAt?.toISOString() ?? null,
      paidAt: p.paidAt?.toISOString() ?? null,
      rejectedAt: p.rejectedAt?.toISOString() ?? null,
    })),
  })
}

export async function POST(req: NextRequest) {
  const session = await auth()
  const role = session?.user?.adminRole as AdminRole | null
  if (!session?.user?.id || !hasPermission(role, "referrals")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 })
  }

  const parsed = createPayoutSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Datos inválidos" },
      { status: 400 }
    )
  }

  let ownerName = parsed.data.ownerName?.trim() || "Creador"
  if (parsed.data.performerId) {
    const perf = await prisma.performer.findUnique({
      where: { id: parsed.data.performerId },
      select: { name: true },
    })
    if (!perf) {
      return NextResponse.json({ error: "Actriz no encontrada" }, { status: 404 })
    }
    ownerName = perf.name
  } else if (parsed.data.referralCodeId) {
    const code = await prisma.referralCode.findUnique({
      where: { id: parsed.data.referralCodeId },
      select: { partnerName: true, performer: { select: { name: true } } },
    })
    if (code) {
      ownerName = code.performer?.name ?? code.partnerName ?? ownerName
    }
  }

  const now = new Date()
  const payout = await prisma.referralPayout.create({
    data: {
      performerId: parsed.data.performerId ?? null,
      referralCodeId: parsed.data.referralCodeId ?? null,
      ownerName,
      amount: Math.round(parsed.data.amount * 100) / 100,
      status: parsed.data.status,
      paymentMethod: parsed.data.paymentMethod || null,
      paymentDetails: parsed.data.paymentDetails || null,
      reference: parsed.data.reference || null,
      adminNotes: parsed.data.adminNotes || null,
      requestedAt: now,
      approvedAt: parsed.data.status === "APPROVED" || parsed.data.status === "PAID" ? now : null,
      paidAt: parsed.data.status === "PAID" ? now : null,
    },
  })

  return NextResponse.json({
    payout: {
      id: payout.id,
      status: payout.status,
      amount: Number(payout.amount),
    },
  })
}
