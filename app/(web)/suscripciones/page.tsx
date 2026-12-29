import { redirect } from "next/navigation"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { SectionHeader } from "@/components/section-header"
import { PublicPlansClient } from "./public-plans-client"
import { getRequestLocale, getTranslations } from "@/lib/i18n/server"
import { getPaymentProcessorSettings } from "@/lib/payment-settings"
import {
  DEFAULT_PLAN_BILLING_CONFIG,
  getAllPlanBillingConfigs,
  getPlanAvailableIntervals,
} from "@/lib/subscription-billing"

export async function generateMetadata() {
  const locale = await getRequestLocale()
  const t = await getTranslations("subscriptions", locale)
  return {
    title: t("metaTitle"),
  }
}

export default async function PublicSubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<{ promo?: string; plan?: string }>
}) {
  const [session, resolvedParams] = await Promise.all([auth(), searchParams])
  const promoParam = resolvedParams?.promo?.trim().toUpperCase() || ""
  const planParam = resolvedParams?.plan?.trim() || ""

  // Usuarios logueados gestionan su plan desde su cuenta, preservando ?promo y ?plan
  if (session?.user?.id) {
    const qs = new URLSearchParams()
    if (planParam) qs.set("plan", planParam)
    if (promoParam) qs.set("promo", promoParam)
    const suffix = qs.toString() ? `?${qs.toString()}` : ""
    redirect(`/my-account/subscription${suffix}`)
  }

  const locale = await getRequestLocale()
  const t = await getTranslations("subscriptions", locale)

  const [subscriptionPlans, billingConfigs, paymentSettings] = await Promise.all([
    prisma.subscriptionPlan.findMany({
      where: { isActive: true },
      orderBy: { level: "asc" },
    }),
    getAllPlanBillingConfigs(),
    getPaymentProcessorSettings(),
  ])

  const transformedPlans = subscriptionPlans.map((plan) => {
    const features = Array.isArray(plan.features)
      ? (plan.features as { text: string; included: boolean }[])
      : []
    const billingConfig = billingConfigs[plan.id] ?? DEFAULT_PLAN_BILLING_CONFIG
    const availableIntervals = getPlanAvailableIntervals(plan, billingConfig)
    const monthlyPrice = Number(plan.monthlyPrice)

    const priceDisplay = plan.isFree ? t("free") : `${monthlyPrice.toFixed(2)} €`

    // Planes gratuitos no tienen botón de compra; el resto invita a registrarse
    const buttonText = plan.isFree ? "" : t("joinPlan", { name: plan.name })

    return {
      id: plan.id,
      name: plan.name,
      slug: plan.slug,
      price: priceDisplay,
      isFree: plan.isFree,
      billingInterval: billingConfig.billingInterval,
      availableIntervals,
      description: plan.description || "",
      features: features.map((f) => ({
        text: typeof f === "string" ? f : f.text,
        included: typeof f === "string" ? true : f.included,
      })),
      buttonText,
      isCurrentPlan: false,
    }
  })

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: "var(--global-bg)", color: "var(--text-primary)" }}
    >
      <main className="pt-8 flex flex-col flex-1 pb-12 px-4 md:px-8">
        <SectionHeader title={t("headerTitle")} />
        <p
          className="mt-4 text-center text-sm"
          style={{ color: "var(--text-muted)", fontFamily: "var(--global-font)" }}
        >
          {t("choosePlanSubtitle")}
        </p>
        <div className="mt-10 max-w-[1400px] w-full mx-auto">
          <PublicPlansClient
            plans={transformedPlans}
            subscriptionProcessor={paymentSettings.subscriptionProcessor}
            initialPromoCode={promoParam || null}
            highlightedPlanSlug={planParam || null}
          />
        </div>
      </main>
    </div>
  )
}
