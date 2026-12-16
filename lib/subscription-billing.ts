import { prisma } from "@/lib/prisma"
import {
  DEFAULT_PLAN_BILLING_CONFIG,
  normalizeBillingInterval,
  toPositivePrice,
  type BillingInterval,
  type PlanBillingConfig,
  type PlanBillingConfigMap,
} from "@/lib/subscription-billing-shared"

export * from "@/lib/subscription-billing-shared"

export const SUBSCRIPTION_PLAN_BILLING_CONFIG_KEY = "subscription_plan_billing_config"

function parsePlanBillingConfig(raw: unknown): PlanBillingConfig {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_PLAN_BILLING_CONFIG }
  }
  const obj = raw as Record<string, unknown>
  const billingInterval = normalizeBillingInterval(obj.billingInterval, "monthly")
  const quarterlyNum = toPositivePrice(obj.quarterlyPrice)
  return {
    billingInterval,
    quarterlyPrice: quarterlyNum > 0 ? quarterlyNum : null,
  }
}

export async function getAllPlanBillingConfigs(): Promise<PlanBillingConfigMap> {
  try {
    const setting = await prisma.siteSettings.findUnique({
      where: { key: SUBSCRIPTION_PLAN_BILLING_CONFIG_KEY },
    })

    if (!setting || !setting.value || typeof setting.value !== "object") {
      return {}
    }

    const raw = setting.value as Record<string, unknown>
    const result: PlanBillingConfigMap = {}

    for (const [planId, entry] of Object.entries(raw)) {
      if (typeof planId === "string" && planId.length > 0 && entry && typeof entry === "object") {
        result[planId] = parsePlanBillingConfig(entry)
      }
    }

    return result
  } catch (error) {
    console.error("[SubscriptionBilling] Error reading plan billing configs:", error)
    return {}
  }
}

export async function getPlanBillingConfig(planId: string): Promise<PlanBillingConfig> {
  const all = await getAllPlanBillingConfigs()
  return all[planId] ?? { ...DEFAULT_PLAN_BILLING_CONFIG }
}

export async function setPlanBillingConfig(
  planId: string,
  input: { billingInterval?: BillingInterval; quarterlyPrice?: number | null }
): Promise<PlanBillingConfig> {
  const all = await getAllPlanBillingConfigs()
  const existing = all[planId] ?? { ...DEFAULT_PLAN_BILLING_CONFIG }

  const nextBillingInterval =
    input.billingInterval !== undefined
      ? normalizeBillingInterval(input.billingInterval, "monthly")
      : existing.billingInterval

  let nextQuarterlyPrice = existing.quarterlyPrice
  if (input.quarterlyPrice !== undefined) {
    const parsed = toPositivePrice(input.quarterlyPrice)
    nextQuarterlyPrice = parsed > 0 ? parsed : null
  }

  // Only monthly plans store optional extra quarterlyPrice; standalone plans use monthlyPrice as primary price
  const nextConfig: PlanBillingConfig = {
    billingInterval: nextBillingInterval,
    quarterlyPrice: nextBillingInterval === "monthly" ? nextQuarterlyPrice : null,
  }

  const nextMap: PlanBillingConfigMap = {
    ...all,
    [planId]: nextConfig,
  }

  await prisma.siteSettings.upsert({
    where: { key: SUBSCRIPTION_PLAN_BILLING_CONFIG_KEY },
    create: {
      key: SUBSCRIPTION_PLAN_BILLING_CONFIG_KEY,
      value: nextMap as unknown as Record<string, unknown>,
    },
    update: {
      value: nextMap as unknown as Record<string, unknown>,
    },
  })

  return nextConfig
}

export async function deletePlanBillingConfig(planId: string): Promise<void> {
  const all = await getAllPlanBillingConfigs()
  if (!(planId in all)) return

  const nextMap: PlanBillingConfigMap = { ...all }
  delete nextMap[planId]

  await prisma.siteSettings.upsert({
    where: { key: SUBSCRIPTION_PLAN_BILLING_CONFIG_KEY },
    create: {
      key: SUBSCRIPTION_PLAN_BILLING_CONFIG_KEY,
      value: nextMap as unknown as Record<string, unknown>,
    },
    update: {
      value: nextMap as unknown as Record<string, unknown>,
    },
  })
}
