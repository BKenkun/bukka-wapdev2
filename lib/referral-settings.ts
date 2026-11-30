import { prisma } from "@/lib/prisma"

export const REFERRAL_SETTINGS_KEY = "referral_settings"

export interface ReferralSettings {
  minPayoutAmount: number
}

export const DEFAULT_REFERRAL_SETTINGS: ReferralSettings = {
  minPayoutAmount: 50,
}

export async function getReferralSettings(): Promise<ReferralSettings> {
  try {
    const row = await prisma.siteSettings.findUnique({
      where: { key: REFERRAL_SETTINGS_KEY },
      select: { value: true },
    })
    if (!row?.value || typeof row.value !== "object") {
      return DEFAULT_REFERRAL_SETTINGS
    }
    const raw = row.value as Record<string, unknown>
    const parsedMin = Number(raw.minPayoutAmount)
    return {
      minPayoutAmount:
        Number.isFinite(parsedMin) && parsedMin >= 0
          ? Math.round(parsedMin * 100) / 100
          : DEFAULT_REFERRAL_SETTINGS.minPayoutAmount,
    }
  } catch (error) {
    console.error("[ReferralSettings] Failed to read settings:", error)
    return DEFAULT_REFERRAL_SETTINGS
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

  const merged: ReferralSettings = { minPayoutAmount }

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
