import { prisma } from "@/lib/prisma"

export type PromoValidationContext = "shop" | "subscription"

export interface ValidatedPromoResult {
  ok: true
  promo: {
    id: string
    code: string
    discountType: "PERCENTAGE" | "FIXED_AMOUNT"
    discountValue: number
    discountAmount: number
    applicableTo: string
    message: string
  }
}

export interface InvalidPromoResult {
  ok: false
  status: number
  error: string
}

export async function validatePromoCodeServer(
  rawCode: string,
  context: PromoValidationContext,
  baseAmount: number
): Promise<ValidatedPromoResult | InvalidPromoResult> {
  const normalized = rawCode.trim().toUpperCase()
  if (!normalized) {
    return { ok: false, status: 400, error: "Code required" }
  }

  const promoCode = await prisma.promoCode.findUnique({
    where: { code: normalized },
  })

  if (!promoCode) {
    return { ok: false, status: 404, error: "Invalid code" }
  }

  if (!promoCode.isActive) {
    return { ok: false, status: 400, error: "This code is no longer active" }
  }

  const applicable = String(promoCode.applicableTo || "ALL").toUpperCase()
  if (context === "shop" && applicable !== "ALL" && applicable !== "SHOP") {
    return { ok: false, status: 400, error: "This code is not valid for the shop" }
  }
  if (
    context === "subscription" &&
    applicable !== "ALL" &&
    applicable !== "SUBSCRIPTION" &&
    applicable !== "SUBSCRIPTIONS"
  ) {
    return { ok: false, status: 400, error: "This code is not valid for subscriptions" }
  }

  const now = new Date()
  if (promoCode.startDate && now < promoCode.startDate) {
    return { ok: false, status: 400, error: "This code is not active yet" }
  }
  if (promoCode.endDate && now > promoCode.endDate) {
    return { ok: false, status: 400, error: "This code has expired" }
  }

  if (promoCode.maxUses !== null && promoCode.usedCount >= promoCode.maxUses) {
    return { ok: false, status: 400, error: "This code has reached its usage limit" }
  }

  const safeBase = Number.isFinite(baseAmount) && baseAmount > 0 ? baseAmount : 0
  const value = Number(promoCode.discountValue)
  let discountAmount = 0
  if (promoCode.discountType === "PERCENTAGE") {
    discountAmount = (safeBase * value) / 100
  } else {
    discountAmount = Math.min(value, safeBase)
  }
  discountAmount = Math.max(0, Math.round(discountAmount * 100) / 100)

  return {
    ok: true,
    promo: {
      id: promoCode.id,
      code: promoCode.code,
      discountType: promoCode.discountType,
      discountValue: value,
      discountAmount,
      applicableTo: applicable,
      message:
        promoCode.discountType === "PERCENTAGE"
          ? `${value}% discount applied`
          : `${value.toFixed(2)}€ discount applied`,
    },
  }
}

export interface SubscriptionDiscountResolution {
  winningSource: "promo" | "referral" | "none"
  discountAmount: number
  chargedAmount: number
  appliedPromoCode: string | null
  effectiveReferralDiscountPercent: number
}

/**
 * Compares referral discount and campaign promo discount independently on the
 * base cycle price and applies ONLY the higher discount (no stacking).
 * Referral attribution (referralCodeId) remains intact regardless of winner.
 */
export function resolveBestSubscriptionDiscount(params: {
  baseAmount: number
  referralDiscountPercent: number
  promoDiscountAmount: number
  promoCode: string | null
}): SubscriptionDiscountResolution {
  const base = Number.isFinite(params.baseAmount) && params.baseAmount > 0 ? params.baseAmount : 0
  const refPct =
    Number.isFinite(params.referralDiscountPercent) && params.referralDiscountPercent > 0
      ? Math.min(100, params.referralDiscountPercent)
      : 0
  const refDiscount = Math.max(0, Math.round(((base * refPct) / 100) * 100) / 100)
  const promoDiscount =
    params.promoCode && Number.isFinite(params.promoDiscountAmount) && params.promoDiscountAmount > 0
      ? Math.min(base, Math.round(params.promoDiscountAmount * 100) / 100)
      : 0

  if (promoDiscount > refDiscount && params.promoCode) {
    const chargedAmount = Math.max(0.5, Math.round((base - promoDiscount) * 100) / 100)
    const effectiveDiscount = Math.max(0, Math.round((base - chargedAmount) * 100) / 100)
    return {
      winningSource: "promo",
      discountAmount: effectiveDiscount,
      chargedAmount,
      appliedPromoCode: params.promoCode,
      effectiveReferralDiscountPercent: 0,
    }
  }

  if (refDiscount > 0) {
    const chargedAmount = Math.max(0.5, Math.round((base - refDiscount) * 100) / 100)
    const effectiveDiscount = Math.max(0, Math.round((base - chargedAmount) * 100) / 100)
    return {
      winningSource: "referral",
      discountAmount: effectiveDiscount,
      chargedAmount,
      appliedPromoCode: null,
      effectiveReferralDiscountPercent: refPct,
    }
  }

  return {
    winningSource: "none",
    discountAmount: 0,
    chargedAmount: Math.round(base * 100) / 100,
    appliedPromoCode: null,
    effectiveReferralDiscountPercent: 0,
  }
}

/**
 * Increments PromoCode.usedCount safely once a subscription payment is confirmed.
 * Callers must check transaction idempotency before invoking this helper.
 */
export async function recordPromoCodeRedemption(
  rawCode: string | null | undefined
): Promise<boolean> {
  const normalized = (rawCode || "").trim().toUpperCase()
  if (!normalized) return false
  try {
    const res = await prisma.promoCode.updateMany({
      where: { code: normalized },
      data: { usedCount: { increment: 1 } },
    })
    return res.count > 0
  } catch (err) {
    console.error(`[PromoCode] Failed to increment usedCount for ${normalized}:`, err)
    return false
  }
}
