export interface SubscriptionCommissionTiersConfig {
  enabled: boolean
  /** Month 1 / initial subscription payment (%) */
  month1Percent: number
  /** Months 2 to 6 renewals (%) */
  months2To6Percent: number
  /** Months 7 to 12 renewals (%) */
  months7To12Percent: number
  /** Month 13+ lifetime renewals (%) */
  month13PlusPercent: number
}

export const DEFAULT_SUBSCRIPTION_COMMISSION_TIERS: SubscriptionCommissionTiersConfig = {
  enabled: false,
  month1Percent: 25,
  months2To6Percent: 15,
  months7To12Percent: 8,
  month13PlusPercent: 5,
}

function clampPercent(value: unknown, fallback: number): number {
  const num = Number(value)
  if (!Number.isFinite(num) || num < 0 || num > 100) return fallback
  return Math.round(num * 100) / 100
}

export function sanitizeSubscriptionCommissionTiers(
  raw: unknown
): SubscriptionCommissionTiersConfig {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_SUBSCRIPTION_COMMISSION_TIERS }
  }
  const obj = raw as Record<string, unknown>
  return {
    enabled: Boolean(obj.enabled),
    month1Percent: clampPercent(
      obj.month1Percent,
      DEFAULT_SUBSCRIPTION_COMMISSION_TIERS.month1Percent
    ),
    months2To6Percent: clampPercent(
      obj.months2To6Percent,
      DEFAULT_SUBSCRIPTION_COMMISSION_TIERS.months2To6Percent
    ),
    months7To12Percent: clampPercent(
      obj.months7To12Percent,
      DEFAULT_SUBSCRIPTION_COMMISSION_TIERS.months7To12Percent
    ),
    month13PlusPercent: clampPercent(
      obj.month13PlusPercent,
      DEFAULT_SUBSCRIPTION_COMMISSION_TIERS.month13PlusPercent
    ),
  }
}

/**
 * Resolves the commission percentage to apply to a subscription conversion.
 * When tiered commissions are disabled for the code, always uses the flat baseCommissionPercent.
 */
export function resolveSubscriptionCommissionPercent(params: {
  baseCommissionPercent: number
  tiers?: SubscriptionCommissionTiersConfig | null
  /** 1-based subscription payment index for this subscriber under this code (1 = initial, 2 = month 2, ...) */
  subscriptionPaymentNumber: number
}): number {
  const { baseCommissionPercent, tiers, subscriptionPaymentNumber } = params
  if (!tiers?.enabled) {
    return clampPercent(baseCommissionPercent, 0)
  }

  const n = Math.max(1, Math.floor(subscriptionPaymentNumber || 1))
  if (n <= 1) return tiers.month1Percent
  if (n <= 6) return tiers.months2To6Percent
  if (n <= 12) return tiers.months7To12Percent
  return tiers.month13PlusPercent
}

export function formatCommissionTiersCompact(
  tiers: SubscriptionCommissionTiersConfig
): string {
  return `${tiers.month1Percent}% / ${tiers.months2To6Percent}% / ${tiers.months7To12Percent}% / ${tiers.month13PlusPercent}%`
}

const MS_PER_DAY = 24 * 60 * 60 * 1000

export function getConversionAvailableAt(
  createdAt: Date | string,
  warrantyHoldDays: number
): Date {
  const base = createdAt instanceof Date ? createdAt : new Date(createdAt)
  const days = Math.max(0, Math.floor(Number(warrantyHoldDays) || 0))
  return new Date(base.getTime() + days * MS_PER_DAY)
}

export function isConversionInWarranty(
  createdAt: Date | string,
  warrantyHoldDays: number,
  now: Date = new Date()
): boolean {
  const days = Math.max(0, Math.floor(Number(warrantyHoldDays) || 0))
  if (days <= 0) return false
  return now.getTime() < getConversionAvailableAt(createdAt, days).getTime()
}

/**
 * Checks whether any buyer email matches any referral owner email (case-insensitive)
 * to prevent self-purchase commissions.
 */
export function isSelfReferralEmail(
  buyerEmails: Array<string | null | undefined>,
  ownerEmails: Array<string | null | undefined>
): boolean {
  const normalizedOwners = new Set(
    ownerEmails
      .map((e) => (typeof e === "string" ? e.trim().toLowerCase() : ""))
      .filter(Boolean)
  )
  if (normalizedOwners.size === 0) return false

  for (const raw of buyerEmails) {
    const clean = typeof raw === "string" ? raw.trim().toLowerCase() : ""
    if (clean && normalizedOwners.has(clean)) {
      return true
    }
  }
  return false
}
