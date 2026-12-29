import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import {
  sendTemplateEmail,
  PaymentReceivedTemplate,
  PaymentFailedTemplate,
  SubscriptionActivatedTemplate,
  SubscriptionRenewedTemplate,
  SubscriptionCancelledTemplate,
  SubscriptionPaymentFailedTemplate,
} from "@/lib/email"
import { createAdminNotification } from "@/lib/admin-notifications"
import {
  attributePaymentReferral,
  resolveActiveRenewalReferralCode,
  revertPaymentReferral,
} from "@/lib/payment-fulfillment"
import {
  getPlanBillingConfig,
  resolveCheckoutBilling,
  toPositivePrice,
} from "@/lib/subscription-billing"
import { recordPromoCodeRedemption } from "@/lib/promo-codes"

// EasierPay webhook actions
type EasierPayAction = "BAJA" | "RENOVACION" | "VENTA" | "DEVOLUCION" | "REEMBOLSO"

interface EasierPayWebhookPayload {
  action: EasierPayAction
  result: "OK" | "KO"
  id_transaccion: number   // Unique EasierPay transaction ID (integer per docs)
  id_suscripcion: number   // Unique EasierPay subscription ID (integer per docs)
  id_referencia: number    // Referenced transaction ID (integer per docs)
  email: string
  usuario?: string
  usuario_id?: string | number
  producto?: string
  procesadora?: string
  custom?: {
    type: "order" | "subscription"
    orderId?: string
    orderNumber?: string
    planId?: string
    userId?: string
    referralCodeId?: string
    referralDiscountPercent?: number
    billingInterval?: string
    durationDays?: number
    baseAmount?: number
    chargedAmount?: number
    promoCode?: string
    promoDiscountAmount?: number
    autoRenew?: boolean
  } | null
}

export async function POST(request: Request) {
  try {
    const body: EasierPayWebhookPayload = await request.json()

    console.log(
      `[EasierPay Webhook] action=${body.action} result=${body.result} tx=${body.id_transaccion}`
    )

    const customData = body.custom
    if (!customData?.type) {
      console.warn("[EasierPay Webhook] No custom data or type, ignoring")
      return buildResponse(String(body.id_transaccion), "OK")
    }

    if (customData.type === "order") {
      await handleOrderWebhook(body, customData)
    } else if (customData.type === "subscription") {
      await handleSubscriptionWebhook(body, customData)
    }

    return buildResponse(String(body.id_transaccion), "OK")
  } catch (error) {
    console.error("[EasierPay Webhook] Error:", error)
    // Still return 200 to prevent EasierPay retries for processing errors
    return buildResponse("unknown", "KO", "Internal processing error")
  }
}

// ─── Order Handlers ──────────────────────────────────────────────────

async function handleOrderWebhook(
  body: EasierPayWebhookPayload,
  custom: NonNullable<EasierPayWebhookPayload["custom"]>
) {
  const { action, result, id_transaccion } = body
  const orderId = custom.orderId

  if (!orderId) {
    console.warn("[EasierPay Webhook] Order webhook without orderId")
    return
  }

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      user: { select: { id: true, name: true, email: true } },
    },
  })

  if (!order) {
    console.error(`[EasierPay Webhook] Order not found: ${orderId}`)
    return
  }

  const userName = order.user?.name || order.guestName || "Cliente"
  const userEmail = order.user?.email || order.guestEmail
  if (!userEmail) {
    console.warn(`[EasierPay Webhook] Order ${order.orderNumber} has no email; skipping notifications`)
  }

  switch (action) {
    case "VENTA": {
      if (result === "OK") {
        await prisma.order.update({
          where: { id: orderId },
          data: {
            paymentStatus: "PAID",
            transactionId: String(id_transaccion),
          },
        })

        if (order.referralCodeId) {
          await attributePaymentReferral({
            referralCodeId: order.referralCodeId,
            type: "SHOP_PURCHASE",
            userId: order.userId,
            orderId: order.id,
            amount: Number(order.total),
            discountAmount: Number(order.discount),
          })
        }

        if (userEmail) await sendTemplateEmail({
          to: userEmail,
          template: "orders/payment-received",
          subjectVariables: { orderNumber: order.orderNumber },
          react: PaymentReceivedTemplate({
            customerName: userName,
            orderNumber: order.orderNumber,
            amount: Number(order.total),
            paymentMethod: "EasierPay",
            transactionId: String(id_transaccion),
          }),
          metadata: { orderId: order.id },
        })

        console.log(`[EasierPay Webhook] Order ${order.orderNumber} marked as PAID`)
        await createAdminNotification({
          type: "ORDER_PAID",
          title: `Pago recibido · Pedido #${order.orderNumber}`,
          message: `${Number(order.total).toFixed(2)} € · ${userName}`,
          relatedUrl: `/admin/orders/${order.id}`,
        })
      } else {
        await prisma.order.update({
          where: { id: orderId },
          data: {
            paymentStatus: "FAILED",
            transactionId: String(id_transaccion),
          },
        })

        if (userEmail) await sendTemplateEmail({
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

        console.log(`[EasierPay Webhook] Order ${order.orderNumber} payment FAILED`)
        await createAdminNotification({
          type: "PAYMENT_FAILED",
          title: `Pago fallido · Pedido #${order.orderNumber}`,
          message: `${Number(order.total).toFixed(2)} € · ${userName}`,
          relatedUrl: `/admin/orders/${order.id}`,
        })
      }
      break
    }

    case "DEVOLUCION":
    case "REEMBOLSO": {
      if (result === "OK") {
        await prisma.order.update({
          where: { id: orderId },
          data: { paymentStatus: "REFUNDED" },
        })
        if (order.referralCodeId) {
          await revertPaymentReferral({ orderId: order.id })
        }
        console.log(`[EasierPay Webhook] Order ${order.orderNumber} REFUNDED`)
      }
      break
    }

    default:
      console.log(
        `[EasierPay Webhook] Unhandled order action: ${action}`
      )
  }
}

// ─── Subscription Handlers ───────────────────────────────────────────

async function handleSubscriptionWebhook(
  body: EasierPayWebhookPayload,
  custom: NonNullable<EasierPayWebhookPayload["custom"]>
) {
  const { action, result, id_transaccion, id_suscripcion } = body
  const planId = custom.planId
  const userId = custom.userId

  if (!userId) {
    console.warn("[EasierPay Webhook] Subscription webhook without userId")
    return
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { SubscriptionPlan: true },
  })

  if (!user) {
    console.error(`[EasierPay Webhook] User not found: ${userId}`)
    return
  }

  const plan = planId
    ? await prisma.subscriptionPlan.findUnique({ where: { id: planId } })
    : user.SubscriptionPlan

  if (!plan) {
    console.error(`[EasierPay Webhook] Plan not found: ${planId}`)
    return
  }

  const userName = user.name || "Cliente"
  const userEmail = user.email
  const planBillingConfig = await getPlanBillingConfig(plan.id)
  const resolvedBilling = resolveCheckoutBilling(
    plan,
    planBillingConfig,
    custom.billingInterval,
    "easierpay"
  )
  const durationDays =
    typeof custom.durationDays === "number" &&
    [30, 90, 365].includes(Math.round(custom.durationDays))
      ? Math.round(custom.durationDays)
      : resolvedBilling.durationDays
  const cycleBaseAmount = toPositivePrice(custom.baseAmount) || resolvedBilling.basePrice
  const isRecurring =
    typeof custom.autoRenew === "boolean" ? custom.autoRenew : resolvedBilling.isRecurring

  switch (action) {
    case "VENTA": {
      if (result === "OK") {
        const txIdStr = String(id_transaccion)
        if (txIdStr && txIdStr !== "0") {
          const existingTx = await prisma.subscriptionHistory.findFirst({
            where: {
              userId,
              paymentGateway: "easierpay",
              transactionId: txIdStr,
            },
            select: { id: true },
          })
          if (existingTx) {
            console.log(`[EasierPay Webhook] Duplicate subscription VENTA ignored: tx=${txIdStr}`)
            return
          }
        }

        const now = new Date()
        const subscriptionEnd = new Date(now)
        subscriptionEnd.setDate(subscriptionEnd.getDate() + durationDays)

        // Activate subscription (only persist easierpaySubscriptionId when recurring)
        await prisma.user.update({
          where: { id: userId },
          data: {
            subscriptionPlanId: plan.id,
            subscriptionStart: now,
            subscriptionEnd,
            easierpaySubscriptionId: isRecurring
              ? String(id_suscripcion || id_transaccion)
              : null,
            activeReferralCodeId: custom.referralCodeId || null,
          },
        })

        // Compute real charged amount (supports promo code OR referral discount cleanly)
        const refDiscountPct = Number(custom.referralDiscountPercent || 0)
        const explicitCharged = toPositivePrice(custom.chargedAmount)
        const fallbackCharged =
          refDiscountPct > 0
            ? Math.max(0, Math.round(cycleBaseAmount * (1 - refDiscountPct / 100) * 100) / 100)
            : cycleBaseAmount
        const chargedAmount =
          explicitCharged && explicitCharged <= cycleBaseAmount
            ? explicitCharged
            : fallbackCharged
        const effectiveDiscountAmount = Math.max(
          0,
          Math.round((cycleBaseAmount - chargedAmount) * 100) / 100
        )

        // Create history record with the real net amount charged
        const history = await prisma.subscriptionHistory.create({
          data: {
            userId,
            planId: plan.id,
            startDate: now,
            endDate: subscriptionEnd,
            amount: chargedAmount,
            currency: "EUR",
            paymentGateway: "easierpay",
            transactionId: txIdStr,
            referralCodeId: custom.referralCodeId || null,
          },
        })

        if (custom.promoCode) {
          await recordPromoCodeRedemption(custom.promoCode)
        }

        if (custom.referralCodeId) {
          await attributePaymentReferral({
            referralCodeId: custom.referralCodeId,
            type: "SUBSCRIPTION",
            isRenewal: false,
            userId,
            subscriptionHistoryId: history.id,
            amount: chargedAmount,
            discountAmount: effectiveDiscountAmount,
          })
        }

        // Get plan features for email
        const features = Array.isArray(plan.features)
          ? (plan.features as { text: string; included: boolean }[])
              .filter((f) => f.included)
              .map((f) => f.text)
          : []

        await sendTemplateEmail({
          to: userEmail,
          template: "subscriptions/activated",
          subjectVariables: { planName: plan.name },
          react: SubscriptionActivatedTemplate({
            customerName: userName,
            planName: plan.name,
            features,
            startDate: now,
            nextBillingDate: subscriptionEnd,
            amount: chargedAmount,
          }),
          metadata: { userId, planId: plan.id },
        })

        console.log(
          `[EasierPay Webhook] Subscription activated: user=${userId} plan=${plan.name} days=${durationDays} recurring=${isRecurring}`
        )
        await createAdminNotification({
          type: "NEW_SUBSCRIPTION",
          title: `Nueva suscripción ${plan.name}`,
          message: userEmail || `User ${userId}`,
          relatedUrl: `/admin/users/${userId}`,
        })
        console.log(
          `[EasierPay Webhook] Subscription activated (notif sent)`
        )
      } else {
        console.log(
          `[EasierPay Webhook] Subscription payment failed: user=${userId} plan=${plan.name}`
        )
        await sendTemplateEmail({
          to: userEmail,
          template: "subscriptions/payment-failed",
          subjectVariables: { planName: plan.name },
          react: SubscriptionPaymentFailedTemplate({
            customerName: userName,
            planName: plan.name,
            amount: cycleBaseAmount,
            reason: "We were unable to process your subscription payment",
          }),
          metadata: { userId, planId: plan.id },
        })
        await createAdminNotification({
          type: "PAYMENT_FAILED",
          title: `Pago de suscripción fallido · ${plan.name}`,
          message: userEmail,
          relatedUrl: `/admin/users/${userId}`,
        })
      }
      break
    }

    case "RENOVACION": {
      if (result === "OK") {
        // Extend subscription by cycle durationDays from current end or now
        const currentEnd = user.subscriptionEnd || new Date()
        const baseDate = currentEnd > new Date() ? currentEnd : new Date()
        const newEnd = new Date(baseDate)
        newEnd.setDate(newEnd.getDate() + durationDays)

        await prisma.user.update({
          where: { id: userId },
          data: { subscriptionEnd: newEnd },
        })

        const renewalReferralCodeId = await resolveActiveRenewalReferralCode(
          user.activeReferralCodeId
        )

        const history = await prisma.subscriptionHistory.create({
          data: {
            userId,
            planId: plan.id,
            startDate: new Date(),
            endDate: newEnd,
            amount: cycleBaseAmount,
            currency: "EUR",
            paymentGateway: "easierpay",
            transactionId: String(id_transaccion),
            referralCodeId: renewalReferralCodeId,
          },
        })

        if (renewalReferralCodeId) {
          await attributePaymentReferral({
            referralCodeId: renewalReferralCodeId,
            type: "SUBSCRIPTION",
            isRenewal: true,
            userId,
            subscriptionHistoryId: history.id,
            amount: cycleBaseAmount,
            discountAmount: 0,
          })
        }

        await sendTemplateEmail({
          to: userEmail,
          template: "subscriptions/renewed",
          subjectVariables: { planName: plan.name },
          react: SubscriptionRenewedTemplate({
            customerName: userName,
            planName: plan.name,
            renewedAt: new Date(),
            nextBillingDate: newEnd,
            amount: cycleBaseAmount,
          }),
          metadata: { userId, planId: plan.id },
        })

        console.log(
          `[EasierPay Webhook] Subscription renewed: user=${userId} days=${durationDays} until=${newEnd.toISOString()}`
        )
      } else {
        console.warn(
          `[EasierPay Webhook] Subscription renewal failed: user=${userId} (EasierPay will retry)`
        )
        // EasierPay reintenta la renovación de forma automática. Avisamos al
        // user + admin para que sepan que habrá un reintento y puedan
        // actualizar el método de pago si hace falta.
        await sendTemplateEmail({
          to: userEmail,
          template: "subscriptions/payment-failed",
          subjectVariables: { planName: plan.name },
          react: SubscriptionPaymentFailedTemplate({
            customerName: userName,
            planName: plan.name,
            amount: cycleBaseAmount,
            reason: "We were unable to charge your subscription renewal",
          }),
          metadata: { userId, planId: plan.id },
        })
        await createAdminNotification({
          type: "PAYMENT_FAILED",
          title: `Renovación fallida · ${plan.name}`,
          message: `${userEmail} — EasierPay reintentará`,
          relatedUrl: `/admin/users/${userId}`,
        })
      }
      break
    }

    case "BAJA": {
      // Subscription cancelled - keep active until subscriptionEnd
      await sendTemplateEmail({
        to: userEmail,
        template: "subscriptions/cancelled",
        subjectVariables: { planName: plan.name },
        react: SubscriptionCancelledTemplate({
          customerName: userName,
          planName: plan.name,
          endDate: user.subscriptionEnd || new Date(),
        }),
        metadata: { userId, planId: plan.id },
      })

      console.log(
        `[EasierPay Webhook] Subscription cancelled: user=${userId} (active until ${user.subscriptionEnd?.toISOString()})`
      )
      await createAdminNotification({
        type: "SUBSCRIPTION_CANCELLED",
        title: "Suscripción cancelada",
        message: userEmail || `User ${userId}`,
        relatedUrl: `/admin/users/${userId}`,
      })
      console.log(
        `[EasierPay Webhook] Subscription cancelled (notif sent)`
      )
      break
    }

    case "DEVOLUCION":
    case "REEMBOLSO": {
      if (result === "OK") {
        // Immediate downgrade on refund
        const defaultPlan = await prisma.subscriptionPlan.findFirst({
          where: { isActive: true, isDefault: true },
        })

        await prisma.user.update({
          where: { id: userId },
          data: {
            subscriptionPlanId: defaultPlan?.id || null,
            subscriptionEnd: null,
            easierpaySubscriptionId: null,
            activeReferralCodeId: null,
          },
        })

        await revertPaymentReferral({ userId })

        console.log(
          `[EasierPay Webhook] Subscription refunded and downgraded: user=${userId}`
        )
      }
      break
    }

    default:
      console.log(
        `[EasierPay Webhook] Unhandled subscription action: ${action}`
      )
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────

function buildResponse(
  transactionId: string,
  result: "OK" | "KO",
  message?: string
) {
  return NextResponse.json(
    {
      status: 200,
      id_transaction: transactionId,
      data: {
        result,
        message: message || "Processed successfully",
      },
    },
    { status: 200 }
  )
}
