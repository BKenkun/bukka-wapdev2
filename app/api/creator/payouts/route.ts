import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import { getCreatorSession, verifySameOriginRequest } from "@/lib/creator-auth"
import { getReferralSettings } from "@/lib/referral-settings"
import { isConversionInWarranty } from "@/lib/referral-tiers-shared"
import { createAdminNotification } from "@/lib/admin-notifications"
import { z } from "zod"

const requestPayoutSchema = z.object({
  amount: z.number().positive("El importe debe ser positivo").optional(),
  paymentMethod: z
    .string()
    .trim()
    .min(2, "Indica el método de cobro")
    .max(80, "Método demasiado largo"),
  paymentDetails: z
    .string()
    .trim()
    .min(4, "Indica tus datos de cobro (IBAN, PayPal, Bizum...)")
    .max(500, "Datos de cobro demasiado largos"),
})

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

export async function POST(req: NextRequest) {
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

  const parsed = requestPayoutSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Datos inválidos" },
      { status: 400 }
    )
  }

  const settings = await getReferralSettings()
  const isPartner = session.accountType === "partner"

  const result = await prisma.$transaction(async (tx) => {
    const codes = await tx.referralCode.findMany({
      where: isPartner
        ? { affiliateAccountId: session.affiliateAccountId }
        : { performerId: session.performerId },
      select: { id: true, commissionPercent: true },
    })

    const codeIds = codes.map((c) => c.id)
    const fallbackPctMap = new Map(
      codes.map((c) => [c.id, Number(c.commissionPercent)])
    )

    const confirmed =
      codeIds.length > 0
        ? await tx.referralConversion.findMany({
            where: {
              referralCodeId: { in: codeIds },
              status: "CONFIRMED",
            },
            select: {
              referralCodeId: true,
              amount: true,
              commissionAmount: true,
              commissionPercent: true,
              createdAt: true,
            },
          })
        : []

    const now = new Date()
    let maturedCommission = 0
    let inWarrantyBalance = 0
    for (const c of confirmed) {
      const stored = Number(c.commissionAmount)
      let earned = 0
      if (stored > 0) {
        earned = stored
      } else {
        const pct =
          Number(c.commissionPercent) > 0
            ? Number(c.commissionPercent)
            : fallbackPctMap.get(c.referralCodeId) ?? 0
        earned = round2((Number(c.amount) * pct) / 100)
      }
      if (isConversionInWarranty(c.createdAt, settings.warrantyHoldDays, now)) {
        inWarrantyBalance = round2(inWarrantyBalance + earned)
      } else {
        maturedCommission = round2(maturedCommission + earned)
      }
    }

    const activePayouts = await tx.referralPayout.findMany({
      where: isPartner
        ? {
            OR: [
              { affiliateAccountId: session.affiliateAccountId },
              ...(codeIds.length > 0 ? [{ referralCodeId: { in: codeIds } }] : []),
            ],
            status: { in: ["REQUESTED", "APPROVED", "PAID"] },
          }
        : {
            performerId: session.performerId,
            status: { in: ["REQUESTED", "APPROVED", "PAID"] },
          },
      select: { amount: true },
    })

    const committedAmount = activePayouts.reduce(
      (acc, p) => acc + Number(p.amount),
      0
    )

    const availableBalance = Math.max(
      0,
      round2(maturedCommission - committedAmount)
    )

    if (availableBalance <= 0 || availableBalance < settings.minPayoutAmount) {
      const warrantySuffix =
        inWarrantyBalance > 0 && settings.warrantyHoldDays > 0
          ? ` Además tienes ${inWarrantyBalance.toFixed(2)} € en garantía (${settings.warrantyHoldDays} días).`
          : ""
      return {
        ok: false as const,
        status: 400,
        error: `Necesitas al menos ${settings.minPayoutAmount.toFixed(2)} € disponibles para solicitar un pago (saldo disponible: ${availableBalance.toFixed(2)} €).${warrantySuffix}`,
      }
    }

    const requestedAmount =
      parsed.data.amount !== undefined
        ? round2(parsed.data.amount)
        : availableBalance

    if (requestedAmount < settings.minPayoutAmount) {
      return {
        ok: false as const,
        status: 400,
        error: `El importe mínimo por solicitud es de ${settings.minPayoutAmount.toFixed(2)} €`,
      }
    }

    if (requestedAmount > availableBalance) {
      return {
        ok: false as const,
        status: 400,
        error: `El importe solicitado (${requestedAmount.toFixed(2)} €) supera tu saldo disponible (${availableBalance.toFixed(2)} €).`,
      }
    }

    if (isPartner && session.affiliateAccountId) {
      await tx.affiliateAccount.update({
        where: { id: session.affiliateAccountId },
        data: {
          portalPayoutMethod: parsed.data.paymentMethod,
          portalPayoutDetails: parsed.data.paymentDetails,
        },
      })
    } else if (session.performerId) {
      await tx.performer.update({
        where: { id: session.performerId },
        data: {
          portalPayoutMethod: parsed.data.paymentMethod,
          portalPayoutDetails: parsed.data.paymentDetails,
        },
      })
    }

    const payout = await tx.referralPayout.create({
      data: {
        performerId: isPartner ? null : session.performerId,
        affiliateAccountId: isPartner ? session.affiliateAccountId : null,
        referralCodeId: isPartner ? codeIds[0] ?? null : null,
        ownerName: session.name,
        amount: requestedAmount,
        status: "REQUESTED",
        paymentMethod: parsed.data.paymentMethod,
        paymentDetails: parsed.data.paymentDetails,
      },
    })

    return {
      ok: true as const,
      payout: {
        id: payout.id,
        amount: Number(payout.amount),
        status: payout.status,
        paymentMethod: payout.paymentMethod,
        requestedAt: payout.requestedAt.toISOString(),
      },
    }
  })

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status })
  }

  await createAdminNotification({
    type: "SYSTEM",
    title: `Solicitud de pago · ${session.name}`,
    message: `Solicitó ${result.payout.amount.toFixed(2)} € por ${parsed.data.paymentMethod}. Confirmar en 2–3 días.`,
    relatedUrl: session.performerId
      ? `/admin/referidos/actrices/${session.performerId}`
      : "/admin/referidos",
  })

  return NextResponse.json(result)
}
