import { prisma } from "@/lib/prisma"
import {
  sendEmail,
  sendTemplateEmail,
  PaymentReceivedTemplate,
  PaymentFailedTemplate,
  CalendarDeliveryTemplate,
  SubscriptionActivatedTemplate,
  SubscriptionRenewedTemplate,
  SubscriptionCancelledTemplate,
  SubscriptionPaymentFailedTemplate,
} from "@/lib/email"
import {
  extractCalendarOrderConfig,
  isDigitalProductMetadata,
} from "@/lib/calendar-config"
import { signCalendarDownloadToken } from "@/lib/calendar-server"
import { pregenerateOrderCalendarPdfs } from "@/lib/calendar-pdf-cache"
import { createAdminNotification } from "@/lib/admin-notifications"
import { formatPaymentGatewayLabel, type PaymentProcessor } from "@/lib/payment-settings"
import {
  clearUserHilowSubscription,
  getUserHilowSubscription,
  saveUserHilowSubscription,
  cancelHilowSubscription,
} from "@/lib/hilow"
import {
  getPlanBillingConfig,
  resolveCheckoutBilling,
  toPositivePrice,
  type BillingInterval,
} from "@/lib/subscription-billing"
import { getReferralCodeTiers } from "@/lib/referral-settings"
import {
  isSelfReferralEmail,
  resolveSubscriptionCommissionPercent,
} from "@/lib/referral-tiers-shared"
import { notifyCreatorConversionAndMilestones } from "@/lib/creator-notifications"
import { recordPromoCodeRedemption } from "@/lib/promo-codes"

// ─── Shared Referral Attribution & Reversal ──────────────────────────

interface AttributeReferralInput {
  referralCodeId: string
  type: "SHOP_PURCHASE" | "SUBSCRIPTION"
  isRenewal?: boolean
  userId: string | null
  orderId?: string
  subscriptionHistoryId?: string
  amount: number
  discountAmount: number
}

export async function attributePaymentReferral(input: AttributeReferralInput) {
  try {
    let createdAlertPayload: {
      referralCodeId: string
      type: "SHOP_PURCHASE" | "SUBSCRIPTION"
      isRenewal: boolean
      amount: number
      commissionPercent: number
      commissionAmount: number
    } | null = null

    await prisma.$transaction(async (tx) => {
      if (input.orderId) {
        const existing = await tx.referralConversion.findUnique({
          where: { orderId: input.orderId },
        })
        if (existing) return
      }
      if (input.subscriptionHistoryId) {
        const existing = await tx.referralConversion.findUnique({
          where: { subscriptionHistoryId: input.subscriptionHistoryId },
        })
        if (existing) return
      }

      const code = await tx.referralCode.findUnique({
        where: { id: input.referralCodeId },
        select: {
          code: true,
          commissionPercent: true,
          performer: { select: { portalEmail: true } },
          affiliateAccount: { select: { portalEmail: true } },
        },
      })
      if (!code) return

      // Anti-self-referral guard: block commissions when buyer email matches code owner's portal email
      const ownerEmails = [
        code.performer?.portalEmail,
        code.affiliateAccount?.portalEmail,
      ]
      if (ownerEmails.some(Boolean)) {
        const buyerEmails: Array<string | null | undefined> = []
        if (input.userId) {
          const buyer = await tx.user.findUnique({
            where: { id: input.userId },
            select: { email: true },
          })
          if (buyer?.email) buyerEmails.push(buyer.email)
        }
        if (input.orderId) {
          const ord = await tx.order.findUnique({
            where: { id: input.orderId },
            select: { guestEmail: true },
          })
          if (ord?.guestEmail) buyerEmails.push(ord.guestEmail)
        }
        if (isSelfReferralEmail(buyerEmails, ownerEmails)) {
          console.warn(
            `[Payments] Self-referral blocked for code ${code.code} (userId=${input.userId ?? "guest"})`
          )
          return
        }
      }

      const baseCommissionPercent = Number(code.commissionPercent ?? 0)
      let commissionPercent = baseCommissionPercent

      // Optional per-code tiered commission schedule for subscriptions (disabled by default = flat %)
      if (input.type === "SUBSCRIPTION") {
        const tiers = await getReferralCodeTiers(input.referralCodeId)
        if (tiers.enabled) {
          let priorSubCount = 0
          if (input.userId) {
            priorSubCount = await tx.referralConversion.count({
              where: {
                referralCodeId: input.referralCodeId,
                userId: input.userId,
                type: "SUBSCRIPTION",
                status: "CONFIRMED",
              },
            })
          }
          const subscriptionPaymentNumber =
            priorSubCount === 0 && input.isRenewal ? 2 : priorSubCount + 1

          commissionPercent = resolveSubscriptionCommissionPercent({
            baseCommissionPercent,
            tiers,
            subscriptionPaymentNumber,
          })
        }
      }

      const commissionAmount =
        commissionPercent > 0
          ? Math.round(input.amount * commissionPercent) / 100
          : 0

      await tx.referralConversion.create({
        data: {
          referralCodeId: input.referralCodeId,
          type: input.type,
          status: "CONFIRMED",
          isRenewal: Boolean(input.isRenewal),
          userId: input.userId,
          orderId: input.orderId,
          subscriptionHistoryId: input.subscriptionHistoryId,
          amount: input.amount,
          discountAmount: input.discountAmount,
          commissionPercent,
          commissionAmount,
        },
      })

      await tx.referralCode.update({
        where: { id: input.referralCodeId },
        data: {
          usedCount: { increment: 1 },
          totalRevenue: { increment: input.amount },
        },
      })

      createdAlertPayload = {
        referralCodeId: input.referralCodeId,
        type: input.type,
        isRenewal: Boolean(input.isRenewal),
        amount: input.amount,
        commissionPercent,
        commissionAmount,
      }
    })

    if (createdAlertPayload) {
      void notifyCreatorConversionAndMilestones(createdAlertPayload).catch((err) => {
        console.error("[Payments] Creator alert notification error:", err)
      })
    }
  } catch (err) {
    console.error("[Payments] Referral attribution error:", err)
  }
}

export async function revertPaymentReferral(params: {
  orderId?: string
  subscriptionHistoryId?: string
  userId?: string
}) {
  try {
    await prisma.$transaction(async (tx) => {
      let conversion = null as {
        id: string
        referralCodeId: string
        amount: unknown
        status: string
      } | null

      if (params.orderId) {
        conversion = await tx.referralConversion.findUnique({
          where: { orderId: params.orderId },
          select: { id: true, referralCodeId: true, amount: true, status: true },
        })
      } else if (params.subscriptionHistoryId) {
        conversion = await tx.referralConversion.findUnique({
          where: { subscriptionHistoryId: params.subscriptionHistoryId },
          select: { id: true, referralCodeId: true, amount: true, status: true },
        })
      } else if (params.userId) {
        conversion = await tx.referralConversion.findFirst({
          where: {
            userId: params.userId,
            type: "SUBSCRIPTION",
            status: "CONFIRMED",
          },
          orderBy: { createdAt: "desc" },
          select: { id: true, referralCodeId: true, amount: true, status: true },
        })
      }

      if (!conversion || conversion.status === "REFUNDED") return

      await tx.referralConversion.update({
        where: { id: conversion.id },
        data: {
          status: "REFUNDED",
          refundedAt: new Date(),
        },
      })

      const code = await tx.referralCode.findUnique({
        where: { id: conversion.referralCodeId },
        select: { usedCount: true, totalRevenue: true },
      })

      if (code) {
        const nextUsed = Math.max(0, code.usedCount - 1)
        const nextRevenue = Math.max(
          0,
          Math.round((Number(code.totalRevenue) - Number(conversion.amount)) * 100) / 100
        )
        await tx.referralCode.update({
          where: { id: conversion.referralCodeId },
          data: {
            usedCount: nextUsed,
            totalRevenue: nextRevenue,
          },
        })
      }
    })
  } catch (err) {
    console.error("[Payments] Referral reversal error:", err)
  }
}

export async function resolveActiveRenewalReferralCode(
  referralCodeId: string | null | undefined
): Promise<string | null> {
  if (!referralCodeId) return null
  const code = await prisma.referralCode.findUnique({
    where: { id: referralCodeId },
    select: {
      id: true,
      isActive: true,
      startDate: true,
      endDate: true,
      continueRecurringOnDisable: true,
    },
  })
  if (!code) return null

  const now = new Date()
  const withinSchedule =
    code.isActive &&
    (!code.startDate || code.startDate <= now) &&
    (!code.endDate || code.endDate >= now)

  if (withinSchedule || code.continueRecurringOnDisable) {
    return code.id
  }
  return null
}

// ─── Order Fulfillment ───────────────────────────────────────────────

export async function fulfillOrderPaid(params: {
  orderId: string
  paymentGateway: PaymentProcessor
  transactionId: string
}) {
  const order = await prisma.order.findUnique({
    where: { id: params.orderId },
    include: {
      user: { select: { id: true, name: true, email: true } },
      OrderItem: {
        include: {
          product: { select: { id: true, name: true, metadata: true } },
        },
      },
    },
  })

  if (!order) {
    console.error(`[Payments] Order not found: ${params.orderId}`)
    return { handled: false, reason: "order_not_found" as const }
  }

  // Idempotency: do not re-process already paid orders
  if (order.paymentStatus === "PAID") {
    return { handled: true, duplicate: true as const }
  }

  const isAllDigital =
    order.OrderItem.length > 0 &&
    order.OrderItem.every(
      (item) =>
        isDigitalProductMetadata(item.product.metadata) ||
        Boolean(extractCalendarOrderConfig(item.variantSnapshot))
    )

  await prisma.order.update({
    where: { id: order.id },
    data: {
      paymentStatus: "PAID",
      ...(isAllDigital ? { status: "DELIVERED" } : {}),
      paymentGateway: params.paymentGateway,
      transactionId: params.transactionId,
    },
  })

  if (order.referralCodeId) {
    const subtotalNum = Number(order.subtotal)
    const discountNum = Number(order.discount)
    const shippingNum = Number(order.shipping)
    const totalNum = Number(order.total)
    const netMerchandiseAmount =
      subtotalNum > 0
        ? Math.max(0, Math.round((subtotalNum - discountNum) * 100) / 100)
        : Math.max(0, Math.round((totalNum - shippingNum) * 100) / 100)

    await attributePaymentReferral({
      referralCodeId: order.referralCodeId,
      type: "SHOP_PURCHASE",
      userId: order.userId,
      orderId: order.id,
      amount: netMerchandiseAmount,
      discountAmount: discountNum,
    })
  }

  const userName = order.user?.name || order.guestName || "Cliente"
  const userEmail = order.user?.email || order.guestEmail
  const gatewayLabel = formatPaymentGatewayLabel(params.paymentGateway)

  if (userEmail) {
    await sendTemplateEmail({
      to: userEmail,
      template: "orders/payment-received",
      subjectVariables: { orderNumber: order.orderNumber },
      react: PaymentReceivedTemplate({
        customerName: userName,
        orderNumber: order.orderNumber,
        amount: Number(order.total),
        paymentMethod: gatewayLabel,
        transactionId: params.transactionId,
      }),
      metadata: { orderId: order.id },
    })

    // Send dedicated digital PDF calendar delivery email with signed download links
    const appBaseUrl = (
      process.env.NEXT_PUBLIC_APP_URL ||
      process.env.NEXTAUTH_URL ||
      "https://bukkakery.com"
    ).replace(/\/$/, "")

    const calendarDeliveryItems = order.OrderItem.map((item) => {
      const cal = extractCalendarOrderConfig(item.variantSnapshot)
      if (!cal) return null
      const token = signCalendarDownloadToken(order.id, item.id)
      return {
        title: cal.editionTitle,
        year: cal.year,
        orientationLabel: cal.orientation === "horizontal" ? "A4 Apaisado" : "A4 Vertical Editorial",
        themeLabel: cal.theme === "ivory" ? "Galería Marfil" : "Noir Collector",
        dedication: cal.dedication,
        downloadUrl: `${appBaseUrl}/api/calendar/download/${order.id}/${item.id}?token=${token}`,
      }
    }).filter((x): x is NonNullable<typeof x> => Boolean(x))

    if (calendarDeliveryItems.length > 0) {
      // Pre-generate and cache the PDF(s) in R2 in the background so download is instant
      void pregenerateOrderCalendarPdfs({
        orderId: order.id,
        orderNumber: order.orderNumber,
        items: order.OrderItem.map((i) => ({
          id: i.id,
          variantSnapshot: i.variantSnapshot,
        })),
      })

      await sendEmail({
        to: userEmail,
        subject: `Tu Calendario Digital PDF está listo · Pedido #${order.orderNumber}`,
        react: CalendarDeliveryTemplate({
          customerName: userName,
          orderNumber: order.orderNumber,
          items: calendarDeliveryItems,
        }),
        metadata: { orderId: order.id, type: "calendar_delivery" },
      }).catch((err) => {
        console.error("[Payments] Failed sending calendar delivery email:", err)
      })
    }
  }

  await createAdminNotification({
    type: "ORDER_PAID",
    title: `Pago recibido (${gatewayLabel}) · Pedido #${order.orderNumber}`,
    message: `${Number(order.total).toFixed(2)} € · ${userName}`,
    relatedUrl: `/admin/orders/${order.id}`,
  })

  return { handled: true, duplicate: false as const }
}

export async function fulfillOrderFailed(params: {
  orderId: string
  paymentGateway: PaymentProcessor
  transactionId?: string
}) {
  const order = await prisma.order.findUnique({
    where: { id: params.orderId },
    include: {
      user: { select: { id: true, name: true, email: true } },
    },
  })

  if (!order) {
    console.error(`[Payments] Order not found: ${params.orderId}`)
    return { handled: false }
  }

  // Never downgrade an order that was already paid
  if (order.paymentStatus === "PAID") {
    return { handled: true, duplicate: true }
  }

  await prisma.order.update({
    where: { id: order.id },
    data: {
      paymentStatus: "FAILED",
      paymentGateway: params.paymentGateway,
      ...(params.transactionId ? { transactionId: params.transactionId } : {}),
    },
  })

  const userName = order.user?.name || order.guestName || "Cliente"
  const userEmail = order.user?.email || order.guestEmail
  const gatewayLabel = formatPaymentGatewayLabel(params.paymentGateway)

  if (userEmail) {
    await sendTemplateEmail({
      to: userEmail,
      template: "orders/payment-failed",
      subjectVariables: { orderNumber: order.orderNumber },
      react: PaymentFailedTemplate({
        customerName: userName,
        orderNumber: order.orderNumber,
        amount: Number(order.total),
      }),
      metadata: { orderId: order.id },
    })
  }

  await createAdminNotification({
    type: "PAYMENT_FAILED",
    title: `Pago fallido (${gatewayLabel}) · Pedido #${order.orderNumber}`,
    message: `${Number(order.total).toFixed(2)} € · ${userName}`,
    relatedUrl: `/admin/orders/${order.id}`,
  })

  return { handled: true }
}

export async function fulfillOrderRefunded(params: {
  orderId: string
  paymentGateway: PaymentProcessor
  isChargeback?: boolean
  reason?: string
}) {
  const order = await prisma.order.findUnique({
    where: { id: params.orderId },
    include: {
      user: { select: { id: true, name: true, email: true } },
    },
  })

  if (!order) return { handled: false }

  await prisma.order.update({
    where: { id: order.id },
    data: { paymentStatus: "REFUNDED" },
  })

  if (order.referralCodeId) {
    await revertPaymentReferral({ orderId: order.id })
  }

  const gatewayLabel = formatPaymentGatewayLabel(params.paymentGateway)
  const userName = order.user?.name || order.guestName || "Cliente"

  await createAdminNotification({
    type: "PAYMENT_FAILED",
    title: params.isChargeback
      ? `Contracargo (${gatewayLabel}) · Pedido #${order.orderNumber}`
      : `Reembolso (${gatewayLabel}) · Pedido #${order.orderNumber}`,
    message: `${Number(order.total).toFixed(2)} € · ${userName}${params.reason ? ` · ${params.reason}` : ""}`,
    relatedUrl: `/admin/orders/${order.id}`,
  })

  return { handled: true }
}

// ─── Subscription Fulfillment ────────────────────────────────────────

function parseDateOrDefault(value: unknown, fallback: Date): Date {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    const ms = value < 1e12 ? value * 1000 : value
    const parsed = new Date(ms)
    if (!Number.isNaN(parsed.getTime())) {
      return parsed
    }
  } else if (typeof value === "string" && value.trim()) {
    const trimmed = value.trim()
    if (/^\d{10,13}$/.test(trimmed)) {
      const num = Number(trimmed)
      const ms = num < 1e12 ? num * 1000 : num
      const parsed = new Date(ms)
      if (!Number.isNaN(parsed.getTime())) {
        return parsed
      }
    }
    const parsed = new Date(trimmed)
    if (!Number.isNaN(parsed.getTime())) {
      return parsed
    }
  }
  return fallback
}

export async function fulfillSubscriptionActivated(params: {
  userId: string
  planId: string
  paymentGateway: PaymentProcessor
  transactionId: string
  gatewaySubscriptionId?: string | null
  hilowOrderId?: string | null
  referralCodeId?: string | null
  referralDiscountPercent?: number
  currentPeriodEnd?: string | number | null
  billingInterval?: BillingInterval | string | null
  durationDays?: number | null
  baseAmount?: number | null
  chargedAmount?: number | null
  promoCode?: string | null
}) {
  const [user, plan, planBillingConfig] = await Promise.all([
    prisma.user.findUnique({
      where: { id: params.userId },
      include: { SubscriptionPlan: true },
    }),
    prisma.subscriptionPlan.findUnique({ where: { id: params.planId } }),
    getPlanBillingConfig(params.planId),
  ])

  if (!user || !plan) {
    console.error(
      `[Payments] Subscription activation missing user=${params.userId} or plan=${params.planId}`
    )
    return { handled: false }
  }

  // Idempotency: skip if this exact transaction was already recorded
  if (params.transactionId) {
    const existingTx = await prisma.subscriptionHistory.findFirst({
      where: {
        userId: user.id,
        paymentGateway: params.paymentGateway,
        transactionId: params.transactionId,
      },
      select: { id: true },
    })
    if (existingTx) {
      return { handled: true, duplicate: true }
    }
  }

  // If upgrading/changing plan on Hilow (including switching to a one-time pass), cancel any different active recurring Hilow subscription
  if (params.paymentGateway === "hilow") {
    const previousHilowSub = await getUserHilowSubscription(user.id)
    if (
      previousHilowSub?.subscriptionId &&
      previousHilowSub.subscriptionId !== params.gatewaySubscriptionId
    ) {
      await cancelHilowSubscription(previousHilowSub.subscriptionId, true).catch((err) => {
        console.warn("[Hilow] Could not auto-cancel previous subscription on plan change:", err)
      })
      if (!params.gatewaySubscriptionId) {
        await clearUserHilowSubscription(user.id)
      }
    }
  }

  const resolvedBilling = resolveCheckoutBilling(
    plan,
    planBillingConfig,
    params.billingInterval,
    params.paymentGateway
  )
  const durationDays =
    typeof params.durationDays === "number" &&
    [30, 90, 365].includes(Math.round(params.durationDays))
      ? Math.round(params.durationDays)
      : resolvedBilling.durationDays

  const now = new Date()
  const defaultEnd = new Date(now)
  defaultEnd.setDate(defaultEnd.getDate() + durationDays)
  const subscriptionEnd = parseDateOrDefault(params.currentPeriodEnd, defaultEnd)

  await prisma.user.update({
    where: { id: user.id },
    data: {
      subscriptionPlanId: plan.id,
      subscriptionStart: now,
      subscriptionEnd,
      activeReferralCodeId: params.referralCodeId || null,
      ...(params.paymentGateway === "easierpay"
        ? { easierpaySubscriptionId: params.gatewaySubscriptionId || null }
        : {}),
    },
  })

  if (params.paymentGateway === "hilow" && params.gatewaySubscriptionId) {
    await saveUserHilowSubscription(user.id, {
      subscriptionId: params.gatewaySubscriptionId,
      hilowOrderId: params.hilowOrderId || null,
      planId: plan.id,
      cancelAtPeriodEnd: false,
      currentPeriodEnd: subscriptionEnd.toISOString(),
    })
  }

  const cycleBaseAmount = toPositivePrice(params.baseAmount) || resolvedBilling.basePrice
  const refDiscountPct = Number(params.referralDiscountPercent || 0)
  const explicitCharged = toPositivePrice(params.chargedAmount)
  const fallbackCharged =
    refDiscountPct > 0
      ? Math.max(0, Math.round(cycleBaseAmount * (1 - refDiscountPct / 100) * 100) / 100)
      : cycleBaseAmount
  const chargedAmount =
    explicitCharged && explicitCharged <= cycleBaseAmount
      ? explicitCharged
      : fallbackCharged
  const refDiscountAmount = Math.max(
    0,
    Math.round((cycleBaseAmount - chargedAmount) * 100) / 100
  )

  const history = await prisma.subscriptionHistory.create({
    data: {
      userId: user.id,
      planId: plan.id,
      startDate: now,
      endDate: subscriptionEnd,
      amount: chargedAmount,
      currency: "EUR",
      paymentGateway: params.paymentGateway,
      transactionId: params.transactionId,
      referralCodeId: params.referralCodeId || null,
    },
  })

  if (params.promoCode) {
    await recordPromoCodeRedemption(params.promoCode)
  }

  if (params.referralCodeId) {
    await attributePaymentReferral({
      referralCodeId: params.referralCodeId,
      type: "SUBSCRIPTION",
      userId: user.id,
      subscriptionHistoryId: history.id,
      amount: chargedAmount,
      discountAmount: refDiscountAmount,
    })
  }

  const features = Array.isArray(plan.features)
    ? (plan.features as { text: string; included: boolean }[])
        .filter((f) => f.included)
        .map((f) => f.text)
    : []

  const gatewayLabel = formatPaymentGatewayLabel(params.paymentGateway)

  await sendTemplateEmail({
    to: user.email,
    template: "subscriptions/activated",
    subjectVariables: { planName: plan.name },
    react: SubscriptionActivatedTemplate({
      customerName: user.name || "Cliente",
      planName: plan.name,
      features,
      startDate: now,
      nextBillingDate: subscriptionEnd,
      amount: chargedAmount,
    }),
    metadata: { userId: user.id, planId: plan.id },
  })

  await createAdminNotification({
    type: "NEW_SUBSCRIPTION",
    title: `Nueva suscripción ${plan.name} (${gatewayLabel})`,
    message: user.email || `User ${user.id}`,
    relatedUrl: `/admin/users/${user.id}`,
  })

  return { handled: true, duplicate: false }
}

export async function fulfillSubscriptionPaymentFailed(params: {
  userId: string
  planId?: string | null
  paymentGateway: PaymentProcessor
  reason?: string
  billingInterval?: BillingInterval | string | null
  baseAmount?: number | null
}) {
  const user = await prisma.user.findUnique({
    where: { id: params.userId },
    include: { SubscriptionPlan: true },
  })
  if (!user) return { handled: false }

  const plan = params.planId
    ? await prisma.subscriptionPlan.findUnique({ where: { id: params.planId } })
    : user.SubscriptionPlan
  if (!plan) return { handled: false }

  const planBillingConfig = await getPlanBillingConfig(plan.id)
  const resolvedBilling = resolveCheckoutBilling(
    plan,
    planBillingConfig,
    params.billingInterval,
    params.paymentGateway
  )
  const failedAmount = toPositivePrice(params.baseAmount) || resolvedBilling.basePrice

  const gatewayLabel = formatPaymentGatewayLabel(params.paymentGateway)

  await sendTemplateEmail({
    to: user.email,
    template: "subscriptions/payment-failed",
    subjectVariables: { planName: plan.name },
    react: SubscriptionPaymentFailedTemplate({
      customerName: user.name || "Cliente",
      planName: plan.name,
      amount: failedAmount,
      reason: params.reason || "We were unable to process your subscription payment",
    }),
    metadata: { userId: user.id, planId: plan.id },
  })

  await createAdminNotification({
    type: "PAYMENT_FAILED",
    title: `Pago de suscripción fallido (${gatewayLabel}) · ${plan.name}`,
    message: user.email,
    relatedUrl: `/admin/users/${user.id}`,
  })

  return { handled: true }
}

export async function fulfillSubscriptionRenewed(params: {
  userId: string
  planId?: string | null
  paymentGateway: PaymentProcessor
  transactionId: string
  gatewaySubscriptionId?: string | null
  currentPeriodEnd?: string | number | null
  billingInterval?: BillingInterval | string | null
  durationDays?: number | null
  baseAmount?: number | null
}) {
  const user = await prisma.user.findUnique({
    where: { id: params.userId },
    include: { SubscriptionPlan: true },
  })
  if (!user) return { handled: false }

  const plan = params.planId
    ? await prisma.subscriptionPlan.findUnique({ where: { id: params.planId } })
    : user.SubscriptionPlan
  if (!plan) return { handled: false }

  // Idempotency check on transactionId
  if (params.transactionId) {
    const existingTx = await prisma.subscriptionHistory.findFirst({
      where: {
        userId: user.id,
        paymentGateway: params.paymentGateway,
        transactionId: params.transactionId,
      },
      select: { id: true },
    })
    if (existingTx) {
      return { handled: true, duplicate: true }
    }
  }

  const planBillingConfig = await getPlanBillingConfig(plan.id)
  const resolvedBilling = resolveCheckoutBilling(
    plan,
    planBillingConfig,
    params.billingInterval,
    params.paymentGateway
  )
  const durationDays =
    typeof params.durationDays === "number" &&
    [30, 90, 365].includes(Math.round(params.durationDays))
      ? Math.round(params.durationDays)
      : resolvedBilling.durationDays

  const now = new Date()
  const currentEnd = user.subscriptionEnd || now
  const baseDate = currentEnd > now ? currentEnd : now
  const defaultNewEnd = new Date(baseDate)
  defaultNewEnd.setDate(defaultNewEnd.getDate() + durationDays)
  const newEnd = parseDateOrDefault(params.currentPeriodEnd, defaultNewEnd)

  await prisma.user.update({
    where: { id: user.id },
    data: {
      subscriptionPlanId: plan.id,
      subscriptionEnd: newEnd,
    },
  })

  if (params.paymentGateway === "hilow" && params.gatewaySubscriptionId) {
    const existingHilow = await getUserHilowSubscription(user.id)
    await saveUserHilowSubscription(user.id, {
      subscriptionId: params.gatewaySubscriptionId,
      hilowOrderId: existingHilow?.hilowOrderId || null,
      planId: plan.id,
      cancelAtPeriodEnd: false,
      currentPeriodEnd: newEnd.toISOString(),
    })
  }

  const renewalAmount = toPositivePrice(params.baseAmount) || resolvedBilling.basePrice
  const renewalReferralCodeId = await resolveActiveRenewalReferralCode(
    user.activeReferralCodeId
  )

  const history = await prisma.subscriptionHistory.create({
    data: {
      userId: user.id,
      planId: plan.id,
      startDate: now,
      endDate: newEnd,
      amount: renewalAmount,
      currency: "EUR",
      paymentGateway: params.paymentGateway,
      transactionId: params.transactionId,
      referralCodeId: renewalReferralCodeId,
    },
  })

  if (renewalReferralCodeId) {
    await attributePaymentReferral({
      referralCodeId: renewalReferralCodeId,
      type: "SUBSCRIPTION",
      isRenewal: true,
      userId: user.id,
      subscriptionHistoryId: history.id,
      amount: renewalAmount,
      discountAmount: 0,
    })
  }

  await sendTemplateEmail({
    to: user.email,
    template: "subscriptions/renewed",
    subjectVariables: { planName: plan.name },
    react: SubscriptionRenewedTemplate({
      customerName: user.name || "Cliente",
      planName: plan.name,
      renewedAt: now,
      nextBillingDate: newEnd,
      amount: renewalAmount,
    }),
    metadata: { userId: user.id, planId: plan.id },
  })

  return { handled: true, duplicate: false }
}

export async function fulfillSubscriptionRenewalFailed(params: {
  userId: string
  planId?: string | null
  paymentGateway: PaymentProcessor
  attemptCount?: number
  nextPaymentAttempt?: string | null
}) {
  const user = await prisma.user.findUnique({
    where: { id: params.userId },
    include: { SubscriptionPlan: true },
  })
  if (!user) return { handled: false }

  const plan = params.planId
    ? await prisma.subscriptionPlan.findUnique({ where: { id: params.planId } })
    : user.SubscriptionPlan
  if (!plan) return { handled: false }

  const gatewayLabel = formatPaymentGatewayLabel(params.paymentGateway)

  await sendTemplateEmail({
    to: user.email,
    template: "subscriptions/payment-failed",
    subjectVariables: { planName: plan.name },
    react: SubscriptionPaymentFailedTemplate({
      customerName: user.name || "Cliente",
      planName: plan.name,
      amount: Number(plan.monthlyPrice),
      reason: "We were unable to charge your monthly renewal",
    }),
    metadata: { userId: user.id, planId: plan.id },
  })

  const attemptText = params.attemptCount ? ` (intento #${params.attemptCount})` : ""
  await createAdminNotification({
    type: "PAYMENT_FAILED",
    title: `Renovación fallida (${gatewayLabel}) · ${plan.name}`,
    message: `${user.email}${attemptText} — ${gatewayLabel} reintentará automáticamente`,
    relatedUrl: `/admin/users/${user.id}`,
  })

  return { handled: true }
}

export async function fulfillSubscriptionCancelScheduled(params: {
  userId: string
  planId?: string | null
  paymentGateway: PaymentProcessor
  gatewaySubscriptionId?: string | null
  currentPeriodEnd?: string | number | null
}) {
  const user = await prisma.user.findUnique({
    where: { id: params.userId },
    include: { SubscriptionPlan: true },
  })
  if (!user) return { handled: false }

  const plan = params.planId
    ? await prisma.subscriptionPlan.findUnique({ where: { id: params.planId } })
    : user.SubscriptionPlan
  if (!plan) return { handled: false }

  const endDate = parseDateOrDefault(
    params.currentPeriodEnd,
    user.subscriptionEnd || new Date()
  )

  if (params.paymentGateway === "hilow") {
    const existing = await getUserHilowSubscription(user.id)
    const subId = params.gatewaySubscriptionId || existing?.subscriptionId
    if (subId) {
      await saveUserHilowSubscription(user.id, {
        subscriptionId: subId,
        hilowOrderId: existing?.hilowOrderId || null,
        planId: plan.id,
        cancelAtPeriodEnd: true,
        currentPeriodEnd: endDate.toISOString(),
      })
    }
  }

  const gatewayLabel = formatPaymentGatewayLabel(params.paymentGateway)

  await sendTemplateEmail({
    to: user.email,
    template: "subscriptions/cancelled",
    subjectVariables: { planName: plan.name },
    react: SubscriptionCancelledTemplate({
      customerName: user.name || "Cliente",
      planName: plan.name,
      endDate,
    }),
    metadata: { userId: user.id, planId: plan.id },
  })

  await createAdminNotification({
    type: "SUBSCRIPTION_CANCELLED",
    title: `Suscripción cancelada (${gatewayLabel})`,
    message: `${user.email} · Activa hasta ${endDate.toLocaleDateString("es-ES")}`,
    relatedUrl: `/admin/users/${user.id}`,
  })

  return { handled: true }
}

export async function fulfillSubscriptionDowngraded(params: {
  userId: string
  paymentGateway: PaymentProcessor
  gatewaySubscriptionId?: string | null
  reason?: string
  notifyAdmin?: boolean
  isRefundOrChargeback?: boolean
}) {
  const user = await prisma.user.findUnique({
    where: { id: params.userId },
    select: { id: true, email: true, easierpaySubscriptionId: true },
  })
  if (!user) return { handled: false }

  // Guard against stale webhook from an old subscription after user already upgraded to a new one
  if (params.paymentGateway === "hilow" && params.gatewaySubscriptionId) {
    const currentHilow = await getUserHilowSubscription(user.id)
    if (
      currentHilow?.subscriptionId &&
      currentHilow.subscriptionId !== params.gatewaySubscriptionId
    ) {
      return { handled: true, skippedStaleSubscription: true }
    }
  }

  const defaultPlan = await prisma.subscriptionPlan.findFirst({
    where: { isActive: true, isDefault: true },
  })

  await prisma.user.update({
    where: { id: user.id },
    data: {
      subscriptionPlanId: defaultPlan?.id || null,
      subscriptionEnd: null,
      activeReferralCodeId: null,
      ...(params.paymentGateway === "easierpay"
        ? { easierpaySubscriptionId: null }
        : {}),
    },
  })

  if (params.isRefundOrChargeback) {
    await revertPaymentReferral({ userId: user.id })
  }

  if (params.paymentGateway === "hilow") {
    await clearUserHilowSubscription(user.id)
  }

  if (params.notifyAdmin) {
    const gatewayLabel = formatPaymentGatewayLabel(params.paymentGateway)
    await createAdminNotification({
      type: "SUBSCRIPTION_CANCELLED",
      title: `Suscripción finalizada (${gatewayLabel})`,
      message: `${user.email}${params.reason ? ` · ${params.reason}` : ""}`,
      relatedUrl: `/admin/users/${user.id}`,
    })
  }

  return { handled: true }
}
