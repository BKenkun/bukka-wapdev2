import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { validateReferralCode } from "@/lib/referral-codes"
import {
  resolveBestSubscriptionDiscount,
  validatePromoCodeServer,
} from "@/lib/promo-codes"
import {
  HilowGatewayError,
  createHilowOrder,
  getHilowConfig,
  isHilowConfigured,
} from "@/lib/hilow"
import {
  getPlanBillingConfig,
  resolveCheckoutBilling,
} from "@/lib/subscription-billing"

export async function POST(request: NextRequest) {
  try {
    if (!isHilowConfigured()) {
      return NextResponse.json(
        { error: "Hilow Global payment gateway is not configured" },
        { status: 503 }
      )
    }

    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const planId = typeof body?.planId === "string" ? body.planId.trim() : ""
    const referralCode =
      typeof body?.referralCode === "string" ? body.referralCode.trim() : ""
    const promoCodeInput =
      typeof body?.promoCode === "string" ? body.promoCode.trim() : ""
    const requestedInterval = body?.billingInterval

    if (!planId) {
      return NextResponse.json({ error: "planId is required" }, { status: 400 })
    }

    const [plan, planBillingConfig] = await Promise.all([
      prisma.subscriptionPlan.findUnique({
        where: { id: planId },
      }),
      getPlanBillingConfig(planId),
    ])

    if (!plan) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 })
    }

    if (!plan.isActive) {
      return NextResponse.json(
        { error: "This plan is not available" },
        { status: 400 }
      )
    }

    if (plan.isFree) {
      return NextResponse.json(
        { error: "Cannot pay for a free plan" },
        { status: 400 }
      )
    }

    const billing = resolveCheckoutBilling(
      plan,
      planBillingConfig,
      requestedInterval,
      "hilow"
    )

    if (!Number.isFinite(billing.basePrice) || billing.basePrice <= 0) {
      return NextResponse.json({ error: "Invalid plan price" }, { status: 400 })
    }

    // Validate referral code on server and apply discount to first cycle only
    let referralCodeId: string | null = null
    let rawReferralDiscountPercent = 0

    if (referralCode) {
      const refResult = await validateReferralCode(
        referralCode,
        "subscription",
        billing.basePrice
      )
      if (refResult.ok && refResult.referral) {
        referralCodeId = refResult.referral.id
        rawReferralDiscountPercent = refResult.referral.discountPercent
      }
    }

    // Validate optional campaign promo code on base price (no stacking)
    let validPromoCode: string | null = null
    let rawPromoDiscountAmount = 0
    if (promoCodeInput) {
      const promoResult = await validatePromoCodeServer(
        promoCodeInput,
        "subscription",
        billing.basePrice
      )
      if (promoResult.ok && promoResult.promo.discountAmount > 0) {
        validPromoCode = promoResult.promo.code
        rawPromoDiscountAmount = promoResult.promo.discountAmount
      }
    }

    // Apply only the highest discount while preserving creator referral attribution
    const discountResolution = resolveBestSubscriptionDiscount({
      baseAmount: billing.basePrice,
      referralDiscountPercent: rawReferralDiscountPercent,
      promoDiscountAmount: rawPromoDiscountAmount,
      promoCode: validPromoCode,
    })

    const firstChargeEur = discountResolution.chargedAmount
    const appliedPromoCode = discountResolution.appliedPromoCode
    const referralDiscountPercent = discountResolution.effectiveReferralDiscountPercent

    const amountInCents = Math.round(firstChargeEur * 100)
    const rebillAmountInCents = billing.isRecurring
      ? Math.round(billing.basePrice * 100)
      : undefined
    if (
      amountInCents <= 0 ||
      (billing.isRecurring && (!rebillAmountInCents || rebillAmountInCents <= 0))
    ) {
      return NextResponse.json(
        { error: "Invalid subscription amount" },
        { status: 400 }
      )
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, name: true, email: true },
    })

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 })
    }

    const config = getHilowConfig()
    const safeSlug = plan.slug.replace(/[^a-zA-Z0-9-]/g, "").slice(0, 32) || "plan"
    const internalOrderId = `SUB_${user.id}_${safeSlug}_${Date.now()}`

    const productName =
      billing.interval === "quarterly"
        ? `${plan.name} Pass - 90 Days`
        : billing.interval === "yearly"
          ? `${plan.name} Subscription - Annual`
          : `${plan.name} Subscription - Monthly`

    // Option 1: Hilow monthly & yearly use recurring subscriptions (interval: month / year);
    // quarterly uses a one-time 90-day pass (isSubscription: false) routed via metadata.type = "subscription".
    const result = await createHilowOrder({
      internalOrderId,
      amountInCents,
      ...(billing.isRecurring
        ? { rebillAmountInCents, interval: billing.hilowInterval }
        : {}),
      currency: config.currency,
      productName,
      isSubscription: billing.isRecurring,
      customerEmail: user.email,
      customerName: user.name || user.email,
      customerId: user.id,
      metadata: {
        type: "subscription",
        planId: plan.id,
        planSlug: plan.slug,
        userId: user.id,
        billingInterval: billing.interval,
        durationDays: billing.durationDays,
        baseAmount: billing.basePrice,
        chargedAmount: firstChargeEur,
        autoRenew: billing.isRecurring,
        ...(referralCodeId ? { referralCodeId } : {}),
        ...(referralDiscountPercent > 0 ? { referralDiscountPercent } : {}),
        ...(appliedPromoCode ? { promoCode: appliedPromoCode } : {}),
        ...(discountResolution.winningSource === "promo"
          ? { promoDiscountAmount: discountResolution.discountAmount }
          : {}),
      },
      successUrl: `${config.baseUrl}/suscripcion/resultado?plan=${encodeURIComponent(plan.slug)}&status=success`,
      cancelUrl: `${config.baseUrl}/suscripcion/resultado?plan=${encodeURIComponent(plan.slug)}&status=failed`,
      webhookUrl: `${config.baseUrl}/api/webhooks/hilow`,
    })

    return NextResponse.json({
      payLink: result.payLink,
      gateway: "hilow",
      hilowOrderId: result.hilowOrderId,
      subscriptionId: result.subscriptionId,
      billingInterval: billing.interval,
      isRecurring: billing.isRecurring,
    })
  } catch (error) {
    if (error instanceof HilowGatewayError) {
      console.warn(`[Hilow] Subscription initiation rejected (${error.statusCode}): ${error.gatewayMessage}`)
      if (/disabled for this merchant/i.test(error.gatewayMessage)) {
        return NextResponse.json(
          {
            error: "Subscription payment gateway service is temporarily unavailable.",
            code: "HILOW_MERCHANT_DISABLED",
          },
          { status: 503 }
        )
      }
      return NextResponse.json(
        {
          error: error.gatewayMessage || "Failed to initiate Hilow subscription",
          code: "HILOW_GATEWAY_ERROR",
        },
        { status: error.statusCode >= 400 && error.statusCode < 500 ? 400 : 502 }
      )
    }

    console.error("[Hilow] Error initiating subscription:", error)
    return NextResponse.json(
      { error: "Failed to initiate Hilow subscription" },
      { status: 502 }
    )
  }
}
