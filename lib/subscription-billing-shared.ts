import type { PaymentProcessor } from "@/lib/payment-settings"

export type BillingInterval = "monthly" | "quarterly" | "yearly"

export interface PlanBillingConfig {
  billingInterval: BillingInterval
  quarterlyPrice: number | null
}

export type PlanBillingConfigMap = Record<string, PlanBillingConfig>

export const DEFAULT_PLAN_BILLING_CONFIG: PlanBillingConfig = {
  billingInterval: "monthly",
  quarterlyPrice: null,
}

export interface PlanPriceSource {
  monthlyPrice: number | string | { toNumber(): number }
  yearlyPrice?: number | string | { toNumber(): number } | null
  isFree?: boolean
}

export interface ResolvedCheckoutBilling {
  interval: BillingInterval
  durationDays: number
  basePrice: number
  isRecurring: boolean
  hilowInterval?: "month" | "year"
}

export interface PlanIntervalOption {
  interval: BillingInterval
  price: number
  monthlyEquivalent: number
  savingsPercent: number
  durationDays: number
}

export function toPositivePrice(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0
  if (typeof value === "object" && value !== null && "toNumber" in value) {
    const num = (value as { toNumber: () => number }).toNumber()
    return Number.isFinite(num) && num > 0 ? Math.round(num * 100) / 100 : 0
  }
  const num = Number(value)
  return Number.isFinite(num) && num > 0 ? Math.round(num * 100) / 100 : 0
}

export function normalizeBillingInterval(
  value: unknown,
  fallback: BillingInterval = "monthly"
): BillingInterval {
  if (value === "monthly" || value === "quarterly" || value === "yearly") {
    return value
  }
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase()
    if (normalized === "month" || normalized === "monthly") return "monthly"
    if (normalized === "quarter" || normalized === "quarterly") return "quarterly"
    if (normalized === "year" || normalized === "yearly" || normalized === "annual") {
      return "yearly"
    }
  }
  return fallback
}

export function getIntervalDurationDays(interval: BillingInterval): number {
  switch (interval) {
    case "quarterly":
      return 90
    case "yearly":
      return 365
    case "monthly":
    default:
      return 30
  }
}

export function getIntervalMonths(interval: BillingInterval): number {
  switch (interval) {
    case "quarterly":
      return 3
    case "yearly":
      return 12
    case "monthly":
    default:
      return 1
  }
}

/**
 * Option 1 gateway billing rules:
 * - Hilow: monthly & yearly are recurring subscriptions; quarterly is a one-time 90-day pass.
 * - EasierPay: monthly is a recurring subscription; quarterly & yearly are one-time passes
 *   (no rebill_amount sent so EasierPay never rebills monthly by mistake).
 */
export function isIntervalRecurringForProcessor(
  interval: BillingInterval,
  processor: PaymentProcessor
): boolean {
  if (processor === "hilow") {
    return interval === "monthly" || interval === "yearly"
  }
  // EasierPay: only monthly uses rebill_amount until multi-interval rebill period is confirmed
  return interval === "monthly"
}

export function resolveCheckoutBilling(
  plan: PlanPriceSource,
  config: PlanBillingConfig | null | undefined,
  requestedInterval: unknown,
  processor: PaymentProcessor
): ResolvedCheckoutBilling {
  const planInterval = normalizeBillingInterval(config?.billingInterval, "monthly")
  const primaryPrice = toPositivePrice(plan.monthlyPrice)
  const quarterlyPrice = toPositivePrice(config?.quarterlyPrice)
  const yearlyPrice = toPositivePrice(plan.yearlyPrice)

  let interval: BillingInterval = planInterval
  let basePrice = primaryPrice

  if (planInterval === "quarterly") {
    // Standalone quarterly plan: server locks interval to quarterly
    interval = "quarterly"
    basePrice = primaryPrice > 0 ? primaryPrice : quarterlyPrice
  } else if (planInterval === "yearly") {
    // Standalone yearly plan: server locks interval to yearly
    interval = "yearly"
    basePrice = primaryPrice > 0 ? primaryPrice : yearlyPrice
  } else {
    // Monthly plan that may also offer quarterly / yearly cycles
    const requested = normalizeBillingInterval(requestedInterval, "monthly")
    if (requested === "quarterly" && quarterlyPrice > 0) {
      interval = "quarterly"
      basePrice = quarterlyPrice
    } else if (requested === "yearly" && yearlyPrice > 0) {
      interval = "yearly"
      basePrice = yearlyPrice
    } else {
      interval = "monthly"
      basePrice = primaryPrice
    }
  }

  const durationDays = getIntervalDurationDays(interval)
  const isRecurring = isIntervalRecurringForProcessor(interval, processor)
  const hilowInterval: "month" | "year" | undefined =
    processor === "hilow" && isRecurring
      ? interval === "yearly"
        ? "year"
        : "month"
      : undefined

  return {
    interval,
    durationDays,
    basePrice,
    isRecurring,
    hilowInterval,
  }
}

export function getPlanAvailableIntervals(
  plan: PlanPriceSource,
  config?: PlanBillingConfig | null
): PlanIntervalOption[] {
  if (plan.isFree) return []

  const planInterval = normalizeBillingInterval(config?.billingInterval, "monthly")
  const primaryPrice = toPositivePrice(plan.monthlyPrice)
  const quarterlyPrice = toPositivePrice(config?.quarterlyPrice)
  const yearlyPrice = toPositivePrice(plan.yearlyPrice)

  if (planInterval === "quarterly") {
    const price = primaryPrice > 0 ? primaryPrice : quarterlyPrice
    if (price <= 0) return []
    return [
      {
        interval: "quarterly",
        price,
        monthlyEquivalent: Math.round((price / 3) * 100) / 100,
        savingsPercent: 0,
        durationDays: 90,
      },
    ]
  }

  if (planInterval === "yearly") {
    const price = primaryPrice > 0 ? primaryPrice : yearlyPrice
    if (price <= 0) return []
    return [
      {
        interval: "yearly",
        price,
        monthlyEquivalent: Math.round((price / 12) * 100) / 100,
        savingsPercent: 0,
        durationDays: 365,
      },
    ]
  }

  const options: PlanIntervalOption[] = []
  if (primaryPrice > 0) {
    options.push({
      interval: "monthly",
      price: primaryPrice,
      monthlyEquivalent: primaryPrice,
      savingsPercent: 0,
      durationDays: 30,
    })
  }

  if (quarterlyPrice > 0) {
    const fullPrice = primaryPrice * 3
    const savingsPercent =
      fullPrice > 0 ? Math.max(0, Math.round((1 - quarterlyPrice / fullPrice) * 100)) : 0
    options.push({
      interval: "quarterly",
      price: quarterlyPrice,
      monthlyEquivalent: Math.round((quarterlyPrice / 3) * 100) / 100,
      savingsPercent,
      durationDays: 90,
    })
  }

  if (yearlyPrice > 0) {
    const fullPrice = primaryPrice * 12
    const savingsPercent =
      fullPrice > 0 ? Math.max(0, Math.round((1 - yearlyPrice / fullPrice) * 100)) : 0
    options.push({
      interval: "yearly",
      price: yearlyPrice,
      monthlyEquivalent: Math.round((yearlyPrice / 12) * 100) / 100,
      savingsPercent,
      durationDays: 365,
    })
  }

  return options
}

export function computeDiscountedCyclePrice(
  monthlyPrice: number,
  interval: "quarterly" | "yearly",
  discountPercent: number
): number {
  if (!Number.isFinite(monthlyPrice) || monthlyPrice <= 0) return 0
  const months = interval === "quarterly" ? 3 : 12
  const multiplier = Math.max(0, 1 - discountPercent / 100)
  return Math.round(monthlyPrice * months * multiplier * 100) / 100
}
