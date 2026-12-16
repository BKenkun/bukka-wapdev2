import { prisma } from "@/lib/prisma"
import {
  DEFAULT_SUBSCRIPTION_COMMISSION_TIERS,
  sanitizeSubscriptionCommissionTiers,
  type SubscriptionCommissionTiersConfig,
} from "@/lib/referral-tiers-shared"

export {
  DEFAULT_SUBSCRIPTION_COMMISSION_TIERS,
  sanitizeSubscriptionCommissionTiers,
  type SubscriptionCommissionTiersConfig,
}

export const REFERRAL_SETTINGS_KEY = "referral_settings"
export const REFERRAL_CODE_TIERS_KEY = "referral_code_commission_tiers"

export interface ReferralSettings {
  minPayoutAmount: number
  /** Days a confirmed commission stays in warranty hold before becoming withdrawable (0 = immediate) */
  warrantyHoldDays: number
}

export const DEFAULT_REFERRAL_SETTINGS: ReferralSettings = {
  minPayoutAmount: 50,
  warrantyHoldDays: 15,
}

export async function getReferralSettings(): Promise<ReferralSettings> {
  try {
    const row = await prisma.siteSettings.findUnique({
      where: { key: REFERRAL_SETTINGS_KEY },
      select: { value: true },
    })
    if (!row?.value || typeof row.value !== "object") {
      return { ...DEFAULT_REFERRAL_SETTINGS }
    }
    const raw = row.value as Record<string, unknown>
    const parsedMin = Number(raw.minPayoutAmount)
    const parsedWarranty = Number(raw.warrantyHoldDays)
    return {
      minPayoutAmount:
        Number.isFinite(parsedMin) && parsedMin >= 0
          ? Math.round(parsedMin * 100) / 100
          : DEFAULT_REFERRAL_SETTINGS.minPayoutAmount,
      warrantyHoldDays:
        Number.isFinite(parsedWarranty) && parsedWarranty >= 0 && parsedWarranty <= 90
          ? Math.floor(parsedWarranty)
          : DEFAULT_REFERRAL_SETTINGS.warrantyHoldDays,
    }
  } catch (error) {
    console.error("[ReferralSettings] Failed to read settings:", error)
    return { ...DEFAULT_REFERRAL_SETTINGS }
  }
}

export async function saveReferralSettings(
  next: Partial<ReferralSettings>
): Promise<ReferralSettings> {
  const current = await getReferralSettings()
  const minPayoutAmount =
    next.minPayoutAmount !== undefined &&
    Number.isFinite(Number(next.minPayoutAmount)) &&
    Number(next.minPayoutAmount) >= 0
      ? Math.round(Number(next.minPayoutAmount) * 100) / 100
      : current.minPayoutAmount

  const warrantyHoldDays =
    next.warrantyHoldDays !== undefined &&
    Number.isFinite(Number(next.warrantyHoldDays)) &&
    Number(next.warrantyHoldDays) >= 0 &&
    Number(next.warrantyHoldDays) <= 90
      ? Math.floor(Number(next.warrantyHoldDays))
      : current.warrantyHoldDays

  const merged: ReferralSettings = { minPayoutAmount, warrantyHoldDays }

  await prisma.siteSettings.upsert({
    where: { key: REFERRAL_SETTINGS_KEY },
    create: {
      key: REFERRAL_SETTINGS_KEY,
      value: merged as unknown as object,
    },
    update: {
      value: merged as unknown as object,
    },
  })

  return merged
}

// ─── Per-Code Tiered Subscription Commissions (stored in SiteSettings) ───────

export async function getAllReferralCodeTiers(): Promise<
  Record<string, SubscriptionCommissionTiersConfig>
> {
  try {
    const row = await prisma.siteSettings.findUnique({
      where: { key: REFERRAL_CODE_TIERS_KEY },
      select: { value: true },
    })
    if (!row?.value || typeof row.value !== "object") {
      return {}
    }
    const raw = row.value as Record<string, unknown>
    const result: Record<string, SubscriptionCommissionTiersConfig> = {}
    for (const [codeId, cfg] of Object.entries(raw)) {
      if (codeId) {
        result[codeId] = sanitizeSubscriptionCommissionTiers(cfg)
      }
    }
    return result
  } catch (error) {
    console.error("[ReferralSettings] Failed to read code tiers:", error)
    return {}
  }
}

export async function getReferralCodeTiers(
  codeId: string
): Promise<SubscriptionCommissionTiersConfig> {
  const all = await getAllReferralCodeTiers()
  return all[codeId] ?? { ...DEFAULT_SUBSCRIPTION_COMMISSION_TIERS }
}

export async function saveReferralCodeTiers(
  codeId: string,
  tiers: Partial<SubscriptionCommissionTiersConfig>
): Promise<SubscriptionCommissionTiersConfig> {
  const all = await getAllReferralCodeTiers()
  const existing = all[codeId] ?? DEFAULT_SUBSCRIPTION_COMMISSION_TIERS
  const sanitized = sanitizeSubscriptionCommissionTiers({
    ...existing,
    ...tiers,
  })
  const updated = { ...all, [codeId]: sanitized }

  await prisma.siteSettings.upsert({
    where: { key: REFERRAL_CODE_TIERS_KEY },
    create: {
      key: REFERRAL_CODE_TIERS_KEY,
      value: updated as unknown as object,
    },
    update: {
      value: updated as unknown as object,
    },
  })

  return sanitized
}

export async function deleteReferralCodeTiers(codeId: string): Promise<void> {
  try {
    const all = await getAllReferralCodeTiers()
    if (!(codeId in all)) return
    const next = { ...all }
    delete next[codeId]
    await prisma.siteSettings.upsert({
      where: { key: REFERRAL_CODE_TIERS_KEY },
      create: {
        key: REFERRAL_CODE_TIERS_KEY,
        value: next as unknown as object,
      },
      update: {
        value: next as unknown as object,
      },
    })
  } catch (error) {
    console.error("[ReferralSettings] Failed to delete code tiers:", error)
  }
}
