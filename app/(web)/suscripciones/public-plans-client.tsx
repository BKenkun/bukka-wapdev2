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
import { useAuthModal } from "@/components/auth/auth-modal-provider"
import { useTranslations } from "@/components/locale-provider"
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
  isCurrentPlan: boolean
}

interface AppliedPromo {
  code: string
  discountType: "PERCENTAGE" | "FIXED_AMOUNT"
  discountValue: number
  message?: string
}

interface PublicPlansClientProps {
  plans: TransformedPlan[]
  subscriptionProcessor?: PaymentProcessor
  initialPromoCode?: string | null
  highlightedPlanSlug?: string | null
}

const INTERVAL_ORDER: BillingInterval[] = ["monthly", "quarterly", "yearly"]

export function PublicPlansClient({
  plans,
  subscriptionProcessor = "easierpay",
  initialPromoCode = null,
  highlightedPlanSlug = null,
}: PublicPlansClientProps) {
  const { openAuthModal } = useAuthModal()
  const t = useTranslations("subscriptions")
  const tCheckout = useTranslations("checkout")
  const [appliedReferral, setAppliedReferral] = useState<AppliedReferral | null>(null)
  const [appliedPromo, setAppliedPromo] = useState<AppliedPromo | null>(null)
  const [selectedInterval, setSelectedInterval] = useState<BillingInterval>("monthly")

  // Show cycle switcher only when at least one plan offers multiple billing cycles (Case A)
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
          ? t("cycleQuarterly")
          : interval === "yearly"
            ? t("cycleYearly")
            : t("cycleMonthly"),
      savingsPercent: maxSavingsByInterval[interval],
    }))
  }, [hasMultiCyclePlan, plans, t])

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

  useEffect(() => {
    if (!initialPromoCode) return
    let active = true
    const validateInitial = async () => {
      try {
        const res = await fetch("/api/promo-codes/validate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            code: initialPromoCode,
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
        }>(res)
        if (active && res.ok && data?.valid && data.code && data.discountType) {
          setAppliedPromo({
            code: data.code,
            discountType: data.discountType,
            discountValue: Number(data.discountValue ?? 0),
            message: data.message,
          })
        }
      } catch {
        // Ignore silent pre-validation error
      }
    }
    void validateInitial()
    return () => {
      active = false
    }
  }, [initialPromoCode, referralAmount])

  const getPeriodLabel = (interval: BillingInterval): string => {
    if (interval === "quarterly") return t("perQuarterShort")
    if (interval === "yearly") return t("perYearShort")
    return t("perMonthShort")
  }

  const getBillingNote = (option: PlanIntervalOption): string => {
    const isRecurring = isIntervalRecurringForProcessor(
      option.interval,
      subscriptionProcessor
    )
    if (!isRecurring) {
      return t("oneTimePassDays", { days: option.durationDays })
    }
    return option.interval === "yearly"
      ? t("autoRenewsYearly")
      : t("autoRenewsMonthly")
  }

  // Visitante sin cuenta: cualquier plan pasa primero por el registro preservando ?promo y ?plan
  const handleSubscribe = (_planId: string) => {
    const qs = new URLSearchParams()
    if (highlightedPlanSlug) qs.set("plan", highlightedPlanSlug)
    const activePromo = appliedPromo?.code || initialPromoCode || ""
    if (activePromo) qs.set("promo", activePromo)
    const callbackUrl = qs.toString()
      ? `/my-account/subscription?${qs.toString()}`
      : "/my-account/subscription"
    openAuthModal({ view: "register", callbackUrl })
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

      {appliedPromo && (
        <div
          className="max-w-xl mx-auto border px-4 py-3 flex items-center justify-between gap-4"
          style={{
            borderColor: "var(--accent-color, #FA4860)",
            backgroundColor: "color-mix(in srgb, var(--accent-color, #FA4860) 10%, transparent)",
          }}
        >
          <div className="text-sm">
            <span className="font-mono font-bold tracking-wider mr-2" style={{ color: "var(--accent-color, #FA4860)" }}>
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
            onClick={() => setAppliedPromo(null)}
            className="text-xs underline cursor-pointer"
            style={{ color: "var(--text-muted)" }}
          >
            {tCheckout("remove")}
          </button>
        </div>
      )}

      <div className="max-w-md mx-auto">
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
            {t("referralFirstPaymentNote")}
          </p>
        )}
        {appliedPromo && appliedReferral && appliedReferral.discountPercent > 0 && (
          <p
            className="text-xs text-center mt-1.5"
            style={{ color: "var(--text-muted)" }}
          >
            {t("bestSingleDiscountNote")}
          </p>
        )}
      </div>

      <div className={gridClass}>
        {plans.map((plan) => {
          const option = resolveOptionForPlan(plan)
          const priceDisplay = option ? `${option.price.toFixed(2)} €` : plan.price
          const periodLabel = option ? getPeriodLabel(option.interval) : undefined

          let subPriceText: string | undefined
          if (option && option.interval !== "monthly") {
            const eq = t("equivalentPerMonth", {
              price: option.monthlyEquivalent.toFixed(2),
            })
            subPriceText =
              option.savingsPercent > 0
                ? `${eq} · ${t("savePercent", { percent: option.savingsPercent })}`
                : eq
          }

          const billingNote = option ? getBillingNote(option) : undefined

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
              buttonText={plan.buttonText}
              isCurrentPlan={plan.isCurrentPlan}
              isRecommended={highlightedPlanSlug === plan.slug}
              recommendedBadgeText={t("recommendedBadge")}
              planId={plan.id}
              onSubscribe={handleSubscribe}
              subscribing={false}
            />
          )
        })}
      </div>
    </div>
  )
}
