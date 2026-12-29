"use client"

import { useEffect, useMemo, useState } from "react"
import { SubscriptionPlanCard } from "@/components/subscription-plan-card"
import {
  BillingCycleSelector,
  type BillingCycleTab,
} from "@/components/billing-cycle-selector"
import {
  ReferralCodeInput,
  type AppliedReferral,
} from "@/components/referral-code-input"
import { useTranslations } from "@/components/locale-provider"
import { toast } from "sonner"
import { safeParseJson } from "@/lib/safe-json"
import {
  isIntervalRecurringForProcessor,
  type BillingInterval,
  type PlanIntervalOption,
} from "@/lib/subscription-billing-shared"
import type { PaymentProcessor } from "@/lib/payment-settings"

interface TransformedPlan {
  id: string
  name: string
  slug: string
  price: string
  isFree?: boolean
  billingInterval?: BillingInterval
  availableIntervals?: PlanIntervalOption[]
  description: string
  features: { text: string; included: boolean }[]
  buttonText: string
  joinButtonText?: string
  isCurrentPlan: boolean
  monthlyPrice?: number
}

interface AppliedSubPromo {
  code: string
  discountType: "PERCENTAGE" | "FIXED_AMOUNT"
  discountValue: number
}

interface SubscriptionPlansClientProps {
  plans: TransformedPlan[]
  highlightedPlanSlug?: string | null
  initialPromoCode?: string | null
  subscriptionProcessor?: PaymentProcessor
  currentBillingInterval?: BillingInterval | null
}

const INTERVAL_ORDER: BillingInterval[] = ["monthly", "quarterly", "yearly"]

export function SubscriptionPlansClient({
  plans,
  highlightedPlanSlug = null,
  initialPromoCode = null,
  subscriptionProcessor = "easierpay",
  currentBillingInterval = null,
}: SubscriptionPlansClientProps) {
  const tSubs = useTranslations("subscriptions")
  const tAcc = useTranslations("account")
  const tCheckout = useTranslations("checkout")
  const [subscribingPlanId, setSubscribingPlanId] = useState<string | null>(null)
  const [appliedReferral, setAppliedReferral] = useState<AppliedReferral | null>(null)
  const [appliedPromo, setAppliedPromo] = useState<AppliedSubPromo | null>(null)
  const [promoInput, setPromoInput] = useState(initialPromoCode || "")
  const [promoLoading, setPromoLoading] = useState(false)
  const [promoError, setPromoError] = useState<string | null>(null)
  const [selectedInterval, setSelectedInterval] = useState<BillingInterval>(
    currentBillingInterval ?? "monthly"
  )

  const hasMultiCyclePlan = useMemo(
    () => plans.some((p) => (p.availableIntervals?.length ?? 0) > 1),
    [plans]
  )

  const cycleTabs = useMemo<BillingCycleTab[]>(() => {
    if (!hasMultiCyclePlan) return []

    const maxSavingsByInterval: Partial<Record<BillingInterval, number>> = {}
    const present = new Set<BillingInterval>()

    for (const plan of plans) {
      for (const opt of plan.availableIntervals ?? []) {
        present.add(opt.interval)
        const prev = maxSavingsByInterval[opt.interval] ?? 0
        if (opt.savingsPercent > prev) {
          maxSavingsByInterval[opt.interval] = opt.savingsPercent
        }
      }
    }

    return INTERVAL_ORDER.filter((interval) => present.has(interval)).map((interval) => ({
      interval,
      label:
        interval === "quarterly"
          ? tSubs("cycleQuarterly")
          : interval === "yearly"
            ? tSubs("cycleYearly")
            : tSubs("cycleMonthly"),
      savingsPercent: maxSavingsByInterval[interval],
    }))
  }, [hasMultiCyclePlan, plans, tSubs])

  const resolveOptionForPlan = (plan: TransformedPlan): PlanIntervalOption | null => {
    const options = plan.availableIntervals ?? []
    if (options.length === 0) return null
    if (hasMultiCyclePlan) {
      return options.find((opt) => opt.interval === selectedInterval) ?? options[0]
    }
    return options[0]
  }

  const referralAmount = useMemo(() => {
    const prices = plans
      .map((p) => resolveOptionForPlan(p)?.price ?? 0)
      .filter((n) => n > 0)
    if (!prices.length) return 0
    return Math.min(...prices)
  }, [plans, selectedInterval, hasMultiCyclePlan])

  const validateAndApplyPromo = async (codeToValidate: string, silent = false) => {
    const trimmed = codeToValidate.trim().toUpperCase()
    if (!trimmed) return
    setPromoLoading(true)
    setPromoError(null)
    try {
      const res = await fetch("/api/promo-codes/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          code: trimmed,
          context: "subscription",
          subtotal: referralAmount || 10,
        }),
      })
      const data = await safeParseJson<{
        valid?: boolean
        code?: string
        discountType?: "PERCENTAGE" | "FIXED_AMOUNT"
        discountValue?: number
        message?: string
        error?: string
      }>(res)
      if (res.ok && data?.valid && data.code && data.discountType) {
        setAppliedPromo({
          code: data.code,
          discountType: data.discountType,
          discountValue: Number(data.discountValue ?? 0),
        })
        if (!silent && data.message) toast.success(data.message)
      } else if (!silent) {
        setPromoError(data?.error || tCheckout("errInvalidCode"))
      }
    } catch {
      if (!silent) setPromoError(tCheckout("errValidateCode"))
    } finally {
      setPromoLoading(false)
    }
  }

  useEffect(() => {
    if (initialPromoCode) {
      void validateAndApplyPromo(initialPromoCode, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPromoCode])

  const getPeriodLabel = (interval: BillingInterval): string => {
    if (interval === "quarterly") return tSubs("perQuarterShort")
    if (interval === "yearly") return tSubs("perYearShort")
    return tSubs("perMonthShort")
  }

  const getBillingNote = (option: PlanIntervalOption): string => {
    const isRecurring = isIntervalRecurringForProcessor(
      option.interval,
      subscriptionProcessor
    )
    if (!isRecurring) {
      return tSubs("oneTimePassDays", { days: option.durationDays })
    }
    return option.interval === "yearly"
      ? tSubs("autoRenewsYearly")
      : tSubs("autoRenewsMonthly")
  }

  const handleSubscribe = async (planId: string, interval?: BillingInterval) => {
    setSubscribingPlanId(planId)

    try {
      const res = await fetch("/api/payments/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          planId,
          billingInterval: interval,
          referralCode: appliedReferral?.code || undefined,
          promoCode: appliedPromo?.code || undefined,
        }),
      })

      const data = await safeParseJson<{ payLink?: string; error?: string }>(res)

      if (res.ok && data?.payLink) {
        toast.info(tAcc("subscription.redirectingToGateway"))
        window.location.href = data.payLink
        return
      }

      toast.error(data?.error || tAcc("subscription.subscribeError"))
    } catch (error) {
      console.warn("Error subscribing:", error)
      toast.error(tAcc("subscription.subscribeError"))
    } finally {
      setSubscribingPlanId(null)
    }
  }

  const gridClass =
    plans.length === 1
      ? "max-w-[460px] mx-auto grid grid-cols-1 gap-6"
      : plans.length === 2
        ? "max-w-[920px] mx-auto grid grid-cols-1 md:grid-cols-2 gap-6"
        : "grid grid-cols-1 md:grid-cols-3 gap-6"

  return (
    <div className="space-y-8">
      {cycleTabs.length > 1 && (
        <BillingCycleSelector
          tabs={cycleTabs}
          value={selectedInterval}
          onChange={setSelectedInterval}
        />
      )}

      <div className="max-w-2xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
        <div
          className="p-4 border"
          style={{
            borderColor: appliedPromo ? "var(--accent-color, #FA4860)" : "var(--border-color)",
            backgroundColor: "var(--surface-bg)",
          }}
        >
          <p className="text-xs font-bold uppercase tracking-wider mb-2" style={{ color: "var(--text-primary)" }}>
            {tCheckout("promoCodeTitle")}
          </p>
          {appliedPromo ? (
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm">
                <span className="font-mono font-bold mr-2" style={{ color: "var(--accent-color, #FA4860)" }}>
                  {appliedPromo.code}
                </span>
                <span style={{ color: "var(--text-primary)" }}>
                  {appliedPromo.discountType === "PERCENTAGE"
                    ? `-${appliedPromo.discountValue}%`
                    : `-${appliedPromo.discountValue.toFixed(2)} €`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAppliedPromo(null)
                  setPromoInput("")
                }}
                className="text-xs underline cursor-pointer"
                style={{ color: "var(--text-muted)" }}
              >
                {tCheckout("remove")}
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <input
                type="text"
                value={promoInput}
                onChange={(e) => {
                  setPromoInput(e.target.value.toUpperCase())
                  setPromoError(null)
                }}
                placeholder={tCheckout("enterCodePlaceholder")}
                className="flex-1 px-3 py-2 text-xs font-mono uppercase focus:outline-none"
                style={{
                  backgroundColor: "var(--form-input-bg)",
                  border: "1px solid var(--form-input-border)",
                  color: "var(--form-input-text)",
                }}
              />
              <button
                type="button"
                disabled={promoLoading || !promoInput.trim()}
                onClick={() => validateAndApplyPromo(promoInput)}
                className="px-3 py-2 text-xs font-bold uppercase tracking-wider disabled:opacity-50 cursor-pointer"
                style={{
                  backgroundColor: "var(--accent-color, #FA4860)",
                  color: "#ffffff",
                }}
              >
                {promoLoading ? "..." : tCheckout("apply")}
              </button>
            </div>
          )}
          {promoError && (
            <p className="text-xs mt-1.5" style={{ color: "var(--error-color, #ef4444)" }}>
              {promoError}
            </p>
          )}
        </div>

        <div>
          <ReferralCodeInput
            context="subscription"
            amount={referralAmount}
            applied={appliedReferral}
            onApply={setAppliedReferral}
            onRemove={() => setAppliedReferral(null)}
            title={tCheckout("referralTitle")}
          />
          {appliedReferral && appliedReferral.discountPercent > 0 && (
            <p
              className="text-xs text-center mt-2"
              style={{ color: "var(--text-muted)" }}
            >
              {tSubs("referralFirstPaymentNote")}
            </p>
          )}
        </div>
      </div>

      {appliedPromo && appliedReferral && appliedReferral.discountPercent > 0 && (
        <p
          className="text-xs text-center max-w-2xl mx-auto"
          style={{ color: "var(--text-muted)" }}
        >
          {tSubs("bestSingleDiscountNote")}
        </p>
      )}

      <div className={gridClass}>
        {plans.map((plan) => {
          const option = resolveOptionForPlan(plan)
          const priceDisplay = option ? `${option.price.toFixed(2)} €` : plan.price
          const periodLabel = option ? getPeriodLabel(option.interval) : undefined

          let subPriceText: string | undefined
          if (option && option.interval !== "monthly") {
            const eq = tSubs("equivalentPerMonth", {
              price: option.monthlyEquivalent.toFixed(2),
            })
            subPriceText =
              option.savingsPercent > 0
                ? `${eq} · ${tSubs("savePercent", { percent: option.savingsPercent })}`
                : eq
          }

          const billingNote = option ? getBillingNote(option) : undefined
          const isCurrentCycleSelection =
            plan.isCurrentPlan &&
            (!hasMultiCyclePlan ||
              !currentBillingInterval ||
              !option ||
              option.interval === currentBillingInterval)
          const effectiveButtonText =
            plan.isCurrentPlan && !isCurrentCycleSelection && plan.joinButtonText
              ? plan.joinButtonText
              : plan.buttonText

          return (
            <SubscriptionPlanCard
              key={plan.slug}
              name={plan.name}
              price={priceDisplay}
              periodLabel={periodLabel}
              subPriceText={subPriceText}
              billingNote={billingNote}
              description={plan.description}
              features={plan.features}
              buttonText={effectiveButtonText}
              isCurrentPlan={isCurrentCycleSelection}
              isRecommended={!isCurrentCycleSelection && highlightedPlanSlug === plan.slug}
              currentPlanBadgeText={tAcc("subscription.currentPlanBadge")}
              recommendedBadgeText={tSubs("recommendedBadge")}
              processingText={tAcc("subscription.processing")}
              planId={plan.id}
              onSubscribe={(id) => handleSubscribe(id, option?.interval)}
              subscribing={subscribingPlanId === plan.id}
            />
          )
        })}
      </div>
    </div>
  )
}
