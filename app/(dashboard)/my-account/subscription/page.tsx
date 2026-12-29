import { AccountNav } from "@/components/account-nav"
import { SectionHeader } from "@/components/section-header"
import { PersonalizedUpsellBanner } from "@/components/personalized-upsell-banner"
import { SubscriptionPlansClient } from "./subscription-plans-client"
import { CancelHilowSubscriptionButton } from "./cancel-hilow-subscription-button"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { getUserHilowSubscription } from "@/lib/hilow"
import { getPersonalizedUpsellOffer } from "@/lib/personalized-upsell"
import {
  formatPaymentGatewayLabel,
  getPaymentProcessorSettings,
  normalizePaymentProcessor,
} from "@/lib/payment-settings"
import {
  DEFAULT_PLAN_BILLING_CONFIG,
  getAllPlanBillingConfigs,
  getPlanAvailableIntervals,
  isIntervalRecurringForProcessor,
  resolveCheckoutBilling,
  type BillingInterval,
} from "@/lib/subscription-billing"
import { getRequestLocale, getTranslations } from "@/lib/i18n/server"
import { formatLocaleDate } from "@/lib/i18n/format"
import { redirect } from "next/navigation"
import Link from "next/link"

function formatDate(date: Date | null, locale: string, fallback: string): string {
  if (!date) return fallback
  return formatLocaleDate(date, locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
  })
}

function formatMonthYear(date: Date, locale: string): string {
  return formatLocaleDate(date, locale, {
    month: "long",
    year: "numeric",
  })
}

export default async function SuscripcionPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; promo?: string }>
}) {
  const [session, locale] = await Promise.all([auth(), getRequestLocale()])

  if (!session?.user?.id) {
    redirect("/login")
  }

  const [t, tCommon] = await Promise.all([
    getTranslations("account", locale),
    getTranslations("common", locale),
  ])

  const [
    resolvedParams,
    user,
    subscriptionPlans,
    billingHistory,
    hilowSubscription,
    upsellOffer,
    billingConfigs,
    paymentSettings,
  ] = await Promise.all([
    searchParams,
    prisma.user.findUnique({
      where: { id: session.user.id },
      include: {
        SubscriptionPlan: true,
      },
    }),
    prisma.subscriptionPlan.findMany({
      where: { isActive: true },
      orderBy: { level: "asc" },
    }),
    prisma.subscriptionHistory.findMany({
      where: { userId: session.user.id },
      include: {
        SubscriptionPlan: {
          select: { id: true, slug: true, name: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    getUserHilowSubscription(session.user.id),
    getPersonalizedUpsellOffer(session.user.id, locale),
    getAllPlanBillingConfigs(),
    getPaymentProcessorSettings(),
  ])
  const highlightedPlanSlug = resolvedParams?.plan || upsellOffer?.targetPlanSlug || null
  const initialPromoCode = resolvedParams?.promo?.trim().toUpperCase() || null

  if (!user) {
    redirect("/login")
  }

  const isActive = Boolean(user.subscriptionEnd && new Date(user.subscriptionEnd) > new Date())
  const currentPlan = user.SubscriptionPlan
  const currentPlanName = currentPlan?.name || t("overview.visitorPlan")
  const isFreeOrNoPlan = !currentPlan || currentPlan.isFree
  const latestHistory = billingHistory[0] ?? null
  const latestGateway = latestHistory?.paymentGateway || (hilowSubscription ? "hilow" : null)
  const isActiveHilowSubscription = Boolean(
    isActive && !isFreeOrNoPlan && hilowSubscription?.subscriptionId && latestGateway === "hilow"
  )

  // Infer current billing interval from latest history duration or plan config
  const currentPlanBilling = currentPlan
    ? (billingConfigs[currentPlan.id] ?? DEFAULT_PLAN_BILLING_CONFIG)
    : DEFAULT_PLAN_BILLING_CONFIG
  let currentBillingInterval: BillingInterval = currentPlanBilling.billingInterval
  if (
    currentPlan &&
    latestHistory &&
    latestHistory.planId === currentPlan.id &&
    latestHistory.startDate &&
    latestHistory.endDate
  ) {
    const durationDays = Math.round(
      (new Date(latestHistory.endDate).getTime() - new Date(latestHistory.startDate).getTime()) /
        (1000 * 60 * 60 * 24)
    )
    if (durationDays >= 300) {
      currentBillingInterval = "yearly"
    } else if (durationDays >= 75) {
      currentBillingInterval = "quarterly"
    } else if (durationDays > 0) {
      currentBillingInterval = "monthly"
    }
  }

  const currentProcessor = normalizePaymentProcessor(
    latestGateway,
    paymentSettings.subscriptionProcessor
  )

  // Determine whether the active subscription auto-renews or is a one-time pass
  const isCurrentAutoRenew = isActive && !isFreeOrNoPlan
    ? latestGateway === "hilow"
      ? Boolean(hilowSubscription?.subscriptionId && !hilowSubscription.cancelAtPeriodEnd)
      : latestGateway === "easierpay"
        ? Boolean(user.easierpaySubscriptionId)
        : isIntervalRecurringForProcessor(currentBillingInterval, currentProcessor)
    : false

  // Get current plan price for the active billing interval
  const currentPlanPrice = currentPlan
    ? resolveCheckoutBilling(
        currentPlan,
        currentPlanBilling,
        currentBillingInterval,
        currentProcessor
      ).basePrice
    : 0

  const currentPeriodSuffix =
    currentBillingInterval === "quarterly"
      ? t("subscription.perQuarterly")
      : currentBillingInterval === "yearly"
        ? t("subscription.perYearly")
        : t("subscription.perMonthly")

  // El plan "Visitante" (sin cuenta) no aplica a usuarios logueados
  const visiblePlans = subscriptionPlans.filter(
    (plan) => !(plan.isFree && plan.isDefault && plan.level === 0)
  )

  // Transform plans for the card component
  const transformedPlans = visiblePlans.map((plan) => {
    const features = Array.isArray(plan.features) ? (plan.features as { text: string; included: boolean }[]) : []
    const planBillingConfig = billingConfigs[plan.id] ?? DEFAULT_PLAN_BILLING_CONFIG
    const availableIntervals = getPlanAvailableIntervals(plan, planBillingConfig)
    const monthlyPrice = Number(plan.monthlyPrice)

    // Format price
    let priceDisplay: string
    if (plan.isFree) {
      priceDisplay = t("subscription.freeLabel")
    } else {
      priceDisplay = `${monthlyPrice.toFixed(2)} €`
    }

    // Determine button text
    let buttonText: string
    if (plan.id === currentPlan?.id) {
      buttonText = t("subscription.currentButton")
    } else if (plan.isFree) {
      // Los planes gratuitos no se "compran"
      buttonText = ""
    } else {
      buttonText = t("subscription.joinPlan", { name: plan.name })
    }

    return {
      id: plan.id,
      name: plan.name,
      slug: plan.slug,
      price: priceDisplay,
      isFree: plan.isFree,
      billingInterval: planBillingConfig.billingInterval,
      availableIntervals,
      description: plan.description || "",
      features: features.map((f) => ({
        text: typeof f === "string" ? f : f.text,
        included: typeof f === "string" ? true : f.included,
      })),
      buttonText,
      joinButtonText: plan.isFree ? "" : t("subscription.joinPlan", { name: plan.name }),
      isCurrentPlan: plan.id === currentPlan?.id,
    }
  })

  // Transform billing history
  const transformedHistory = billingHistory.map((item) => ({
    plan: t("subscription.planHistoryItem", {
      name: item.SubscriptionPlan?.name || t("subscription.unknownPlan"),
      monthYear: formatMonthYear(item.startDate, locale),
    }),
    paidDate: t("subscription.paidOn", {
      date: formatLocaleDate(item.createdAt, locale, { day: "numeric", month: "short", year: "numeric" }),
    }),
    amount: `${Number(item.amount).toFixed(2)} €`,
    invoiceUrl: item.invoiceUrl,
  }))

  const notAvailable = tCommon("notAvailable")

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: "var(--global-bg)", color: "var(--text-primary)" }}>
      <main className="pt-8 flex flex-col flex-1 pb-12">
        <AccountNav />

        {/* SUBSCRIPCIÓN Section */}
        <div className="mt-12">
          <SectionHeader title={t("subscription.sectionHeader")} />

          <div className="mt-8 flex flex-col">
            {/* Current Plan Card */}
            <div className="w-full border border-[var(--border-color)] shadow-[0_1px_2px_0_rgba(0,0,0,0.05)] p-[33px_25px] flex flex-col justify-center items-start gap-[5px]">
              <div className="flex items-center justify-between w-full">
                <div className="flex items-center gap-4">
                  <div className="w-[60px] h-[60px] bg-[var(--brand-color)] flex items-center justify-center shrink-0">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="#FFFFFF"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                  </div>
                  <h3 className="font-montserrat text-[24px] font-bold leading-8" style={{ color: "var(--text-primary)" }}>
                    {t("subscription.planLabel", { name: currentPlanName })}
                  </h3>
                </div>

                {currentPlanPrice > 0 && (
                  <div className="flex items-baseline gap-1">
                    <span className="text-[var(--accent-color)] font-montserrat text-[32px] font-bold tabular-nums">
                      {Number.isInteger(currentPlanPrice)
                        ? currentPlanPrice.toFixed(0)
                        : currentPlanPrice.toFixed(2)}{" "}
                      €
                    </span>
                    <span className="font-montserrat text-[14px] font-normal" style={{ color: "var(--text-muted)" }}>
                      {currentPeriodSuffix}
                    </span>
                  </div>
                )}
              </div>

              <div className="ml-[76px] flex items-center gap-2 mt-[5px]">
                <span
                  className={`text-white text-[14px] font-medium px-3 py-1 ${
                    isActive ? "bg-[#00B1DE]" : isFreeOrNoPlan ? "bg-gray-500" : "bg-red-500"
                  }`}
                >
                  {isActive
                    ? t("subscription.statusActive")
                    : isFreeOrNoPlan
                    ? t("subscription.statusFree")
                    : t("subscription.statusExpired")}
                </span>
                {isActive && (
                  <span className="font-montserrat text-[14px] font-normal leading-5" style={{ color: "var(--text-muted)" }}>
                    {isCurrentAutoRenew
                      ? t("subscription.autoRenews")
                      : t("subscription.endsOn", { date: formatDate(user.subscriptionEnd, locale, notAvailable) })}
                  </span>
                )}
              </div>

              {/* Billing Info Cards */}
              <div className="mt-[30px] w-full grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 flex items-center gap-3" style={{ backgroundColor: "color-mix(in srgb, var(--brand-color) 20%, transparent)" }}>
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor" style={{ color: "var(--text-primary)" }}
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                    <line x1="16" y1="2" x2="16" y2="6"></line>
                    <line x1="8" y1="2" x2="8" y2="6"></line>
                    <line x1="3" y1="10" x2="21" y2="10"></line>
                  </svg>
                  <div className="flex flex-col">
                    <span className="font-montserrat text-[14px] font-medium leading-5" style={{ color: "var(--text-primary)" }}>
                      {t("subscription.nextBillingDate")}
                    </span>
                    <span className="font-montserrat text-[14px] font-medium leading-5" style={{ color: "var(--text-primary)" }}>
                      {user.subscriptionEnd ? formatDate(user.subscriptionEnd, locale, notAvailable) : notAvailable}
                    </span>
                  </div>
                </div>

                <div className="p-4 flex items-center gap-3" style={{ backgroundColor: "color-mix(in srgb, var(--brand-color) 20%, transparent)" }}>
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor" style={{ color: "var(--text-primary)" }}
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect x="1" y="4" width="22" height="16" rx="2" ry="2"></rect>
                    <line x1="1" y1="10" x2="23" y2="10"></line>
                  </svg>
                  <div className="flex flex-col">
                    <span className="font-montserrat text-[14px] font-medium leading-5" style={{ color: "var(--text-primary)" }}>
                      {t("subscription.paymentMethod")}
                    </span>
                    <span className="font-montserrat text-[14px] font-medium leading-5" style={{ color: "var(--text-primary)" }}>
                      {formatPaymentGatewayLabel(latestGateway)}
                    </span>
                  </div>
                </div>

                <div className="p-4 flex items-center gap-3" style={{ backgroundColor: "color-mix(in srgb, var(--brand-color) 20%, transparent)" }}>
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor" style={{ color: "var(--text-primary)" }}
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="12" r="10"></circle>
                    <polyline points="12 6 12 12 16 14"></polyline>
                  </svg>
                  <div className="flex flex-col">
                    <span className="font-montserrat text-[14px] font-medium leading-5" style={{ color: "var(--text-primary)" }}>
                      {t("subscription.memberSince")}
                    </span>
                    <span className="font-montserrat text-[14px] font-medium leading-5" style={{ color: "var(--text-primary)" }}>
                      {formatMonthYear(user.joinedAt, locale)}
                    </span>
                  </div>
                </div>
              </div>

              {isActive && (
                <div className="mt-[30px] flex items-start gap-3">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="18"
                    height="18"
                    viewBox="0 0 18 18"
                    fill="none"
                    className="flex-shrink-0 mt-[2px]"
                  >
                    <g clipPath="url(#clip0_191_7412)">
                      <path
                        d="M9 18C11.3869 18 13.6761 17.0518 15.364 15.364C17.0518 13.6761 18 11.3869 18 9C18 6.61305 17.0518 4.32387 15.364 2.63604C13.6761 0.948212 11.3869 0 9 0C6.61305 0 4.32387 0.948212 2.63604 2.63604C0.948212 4.32387 0 6.61305 0 9C0 11.3869 0.948212 13.6761 2.63604 15.364C4.32387 17.0518 6.61305 18 9 18ZM7.59375 11.8125H8.4375V9.5625H7.59375C7.12617 9.5625 6.75 9.18633 6.75 8.71875C6.75 8.25117 7.12617 7.875 7.59375 7.875H9.28125C9.74883 7.875 10.125 8.25117 10.125 8.71875V11.8125H10.4062C10.8738 11.8125 11.25 12.1887 11.25 12.6562C11.25 13.1238 10.8738 13.5 10.4062 13.5H7.59375C7.12617 13.5 6.75 13.1238 6.75 12.6562C6.75 12.1887 7.12617 11.8125 7.59375 11.8125ZM9 4.5C9.29837 4.5 9.58452 4.61853 9.7955 4.8295C10.0065 5.04048 10.125 5.32663 10.125 5.625C10.125 5.92337 10.0065 6.20952 9.7955 6.4205C9.58452 6.63147 9.29837 6.75 9 6.75C8.70163 6.75 8.41548 6.63147 8.2045 6.4205C7.99353 6.20952 7.875 5.92337 7.875 5.625C7.875 5.32663 7.99353 5.04048 8.2045 4.8295C8.41548 4.61853 8.70163 4.5 9 4.5Z"
                        fill="var(--brand-color)"
                      />
                    </g>
                    <defs>
                      <clipPath id="clip0_191_7412">
                        <rect width="18" height="18" fill="white" />
                      </clipPath>
                    </defs>
                  </svg>
                  <div className="flex flex-col gap-1">
                    <span className="font-montserrat text-[14px] font-medium leading-5" style={{ color: "var(--text-primary)" }}>
                      {t("subscription.billingCycleTitle")}
                    </span>
                    <span className="font-montserrat text-[14px] font-normal leading-5" style={{ color: "var(--text-primary)" }}>
                      {isActiveHilowSubscription && hilowSubscription?.cancelAtPeriodEnd
                        ? t("subscription.billingCancelledDesc", {
                            date: formatDate(user.subscriptionEnd, locale, notAvailable),
                          })
                        : isCurrentAutoRenew
                          ? t("subscription.billingAutoRenewDesc", {
                              date: formatDate(user.subscriptionEnd, locale, notAvailable),
                              amount: `${currentPlanPrice.toFixed(2)} €`,
                            })
                          : t("subscription.billingOneTimeDesc", {
                              date: formatDate(user.subscriptionEnd, locale, notAvailable),
                            })}
                    </span>
                    {isActiveHilowSubscription && hilowSubscription && (
                      <CancelHilowSubscriptionButton
                        cancelAtPeriodEnd={hilowSubscription.cancelAtPeriodEnd}
                        periodEndFormatted={formatDate(user.subscriptionEnd, locale, notAvailable)}
                      />
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Personalized Upsell Banner */}
            {upsellOffer && !upsellOffer.isHighestTier && (
              <div className="mt-10 w-full">
                <PersonalizedUpsellBanner offer={upsellOffer} compact />
              </div>
            )}

            {/* Pricing Table */}
            <div className="mt-12 w-full" id="plans">
              <SubscriptionPlansClient
                plans={transformedPlans}
                highlightedPlanSlug={highlightedPlanSlug}
                initialPromoCode={initialPromoCode}
                subscriptionProcessor={paymentSettings.subscriptionProcessor}
                currentBillingInterval={isActive && !isFreeOrNoPlan ? currentBillingInterval : null}
              />
            </div>

            {/* Billing History */}
            <div className="mt-12 w-full">
              <div className="flex items-center justify-between mb-[30px]">
                <h3 className="font-montserrat text-[20px] font-semibold leading-[28px]" style={{ color: "var(--text-primary)" }}>
                  {t("subscription.billingHistory")}
                </h3>
                <Link
                  href="/my-account/payment-history"
                  className="text-[var(--accent-color)] font-montserrat text-[14px] font-normal flex items-center gap-1 hover:underline"
                >
                  {tCommon("viewAll")}
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <line x1="5" y1="12" x2="19" y2="12"></line>
                    <polyline points="12 5 19 12 12 19"></polyline>
                  </svg>
                </Link>
              </div>

              {transformedHistory.length > 0 ? (
                <div className="flex flex-col">
                  {transformedHistory.map((item, index) => (
                    <div
                      key={index}
                      className="flex items-center justify-between py-4 border-b border-[var(--border-color)]"
                      style={{ background: "rgba(0, 0, 0, 0.00)" }}
                    >
                      <div className="flex items-center gap-4">
                        {/* Checkmark */}
                        <div className="w-[40px] h-[40px] bg-[var(--brand-color)] flex items-center justify-center p-[8px_13px]">
                          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="16" viewBox="0 0 14 16" fill="none">
                            <g clipPath="url(#clip0_191_7580)">
                              <path
                                d="M13.7062 3.29375C14.0968 3.68437 14.0968 4.31875 13.7062 4.70937L5.70615 12.7094C5.31553 13.1 4.68115 13.1 4.29053 12.7094L0.290527 8.70937C-0.100098 8.31875 -0.100098 7.68437 0.290527 7.29375C0.681152 6.90312 1.31553 6.90312 1.70615 7.29375L4.9999 10.5844L12.2937 3.29375C12.6843 2.90312 13.3187 2.90312 13.7093 3.29375H13.7062Z"
                                fill="white"
                              />
                            </g>
                            <defs>
                              <clipPath id="clip0_191_7580">
                                <path d="M0 0H14V16H0V0Z" fill="white" />
                              </clipPath>
                            </defs>
                          </svg>
                        </div>
                        {/* Plan info */}
                        <div className="flex flex-col">
                          <span className="font-montserrat text-[16px] font-medium leading-[24px]" style={{ color: "var(--text-primary)" }}>
                            {item.plan}
                          </span>
                          <span className="font-montserrat text-[14px] font-normal leading-[20px]" style={{ color: "var(--text-muted)" }}>
                            {item.paidDate}
                          </span>
                        </div>
                      </div>
                      {/* Price and download */}
                      <div className="flex flex-col items-end">
                        <span className="font-montserrat text-[16px] font-medium leading-[24px]" style={{ color: "var(--text-primary)" }}>
                          {item.amount}
                        </span>
                        {item.invoiceUrl && (
                          <a
                            href={item.invoiceUrl}
                            className="text-[var(--accent-color)] font-montserrat text-[14px] font-normal hover:underline"
                          >
                            {t("paymentHistory.downloadInvoice")}
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 font-montserrat text-[14px]">
                  {t("subscription.noBillingHistory")}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
