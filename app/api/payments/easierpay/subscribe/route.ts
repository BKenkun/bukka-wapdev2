import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { getEasierPayConfig, initTransaction, generateTransactionId, stringToNumericId } from "@/lib/easierpay"
import { headers } from "next/headers"
import { validateReferralCode } from "@/lib/referral-codes"
import {
  getPlanBillingConfig,
  resolveCheckoutBilling,
} from "@/lib/subscription-billing"

export async function POST(request: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const planId = typeof body?.planId === "string" ? body.planId.trim() : ""
    const referralCode =
      typeof body?.referralCode === "string" ? body.referralCode.trim() : ""
    const requestedInterval = body?.billingInterval

    if (!planId) {
      return NextResponse.json(
        { error: "planId is required" },
        { status: 400 }
      )
    }

    // Load the subscription plan and billing cycle configuration
    const [plan, planBillingConfig] = await Promise.all([
      prisma.subscriptionPlan.findUnique({
        where: { id: planId },
      }),
      getPlanBillingConfig(planId),
    ])

    if (!plan) {
      return NextResponse.json(
        { error: "Plan not found" },
        { status: 404 }
      )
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
      "easierpay"
    )

    if (!Number.isFinite(billing.basePrice) || billing.basePrice <= 0) {
      return NextResponse.json(
        { error: "Invalid plan price" },
        { status: 400 }
      )
    }

    // Validar código de referido (si se envía) y aplicar descuento al primer pago
    let referralCodeId: string | null = null
    let referralDiscountPercent = 0
    let chargeAmount = billing.basePrice
    if (referralCode) {
      const refResult = await validateReferralCode(referralCode, "subscription", billing.basePrice)
      if (refResult.ok && refResult.referral) {
        referralCodeId = refResult.referral.id
        referralDiscountPercent = refResult.referral.discountPercent
        if (referralDiscountPercent > 0) {
          chargeAmount = Math.max(
            0,
            Math.round((billing.basePrice * (1 - referralDiscountPercent / 100)) * 100) / 100,
          )
        }
      }
    }

    if (!Number.isFinite(chargeAmount) || chargeAmount <= 0) {
      return NextResponse.json(
        { error: "Invalid subscription amount" },
        { status: 400 }
      )
    }

    // Load user data
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, name: true, email: true },
    })

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 })
    }

    // Get client IP
    const headersList = await headers()
    const ip =
      headersList.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      headersList.get("x-real-ip") ||
      undefined

    const config = getEasierPayConfig()

    const productDescription =
      billing.interval === "quarterly"
        ? `${plan.name} Pass - 90 Days`
        : billing.interval === "yearly"
          ? `${plan.name} Pass - 365 Days`
          : `${plan.name} Subscription - Monthly`

    // Option 1: EasierPay sends rebill_amount ONLY for monthly subscriptions.
    // For quarterly (90d) and yearly (365d), omit rebill_amount so EasierPay never rebills monthly by mistake.
    // Once EasierPay confirms their multi-interval rebill period parameter, add it here alongside rebill_amount.
    const result = await initTransaction({
      id: generateTransactionId(),
      product: {
        id: billing.interval === "monthly" ? plan.slug : `${plan.slug}-${billing.interval}`,
        amount: chargeAmount,
        ...(billing.isRecurring ? { rebill_amount: billing.basePrice } : {}),
        description: productDescription,
      },
      user: {
        id: stringToNumericId(user.id),
        name: user.name || user.email,
        email: user.email,
        ip,
      },
      success_url: `${config.baseUrl}/suscripcion/resultado?plan=${encodeURIComponent(plan.slug)}&status=success`,
      fail_url: `${config.baseUrl}/suscripcion/resultado?plan=${encodeURIComponent(plan.slug)}&status=failed`,
      notification_url: `${config.baseUrl}/api/webhooks/easierpay`,
      custom: {
        type: "subscription",
        planId: plan.id,
        userId: user.id,
        billingInterval: billing.interval,
        durationDays: billing.durationDays,
        baseAmount: billing.basePrice,
        autoRenew: billing.isRecurring,
        referralCodeId: referralCodeId ?? undefined,
        referralDiscountPercent: referralDiscountPercent || undefined,
      },
    })

    if (result.result !== "OK" || !result["pay-link"]) {
      console.error("[EasierPay] Init subscription failed:", result)
      return NextResponse.json(
        { error: result.message || "Failed to initiate subscription payment" },
        { status: 502 }
      )
    }

    return NextResponse.json({
      payLink: result["pay-link"],
      gateway: "easierpay",
      billingInterval: billing.interval,
      isRecurring: billing.isRecurring,
    })
  } catch (error) {
    console.error("[EasierPay] Error initiating subscription:", error)
    return NextResponse.json(
      { error: "Failed to process subscription" },
      { status: 500 }
    )
  }
}
