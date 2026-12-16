import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import {
  DEFAULT_SUBSCRIPTION_COMMISSION_TIERS,
  getAllReferralCodeTiers,
  getReferralSettings,
} from "@/lib/referral-settings"
import {
  getConversionAvailableAt,
  isConversionInWarranty,
} from "@/lib/referral-tiers-shared"

export type DateRangePreset =
  | "7d"
  | "30d"
  | "month"
  | "quarter"
  | "year"
  | "12m"
  | "all"
  | "custom"

export interface ResolvedDateRange {
  preset: DateRangePreset
  from: Date | null
  to: Date
  fromIso: string | null
  toIso: string
  granularity: "day" | "month"
  label: string
}

const VALID_PRESETS = new Set<DateRangePreset>([
  "7d",
  "30d",
  "month",
  "quarter",
  "year",
  "12m",
  "all",
  "custom",
])

export function resolveDateRange(
  presetInput?: string | null,
  fromInput?: string | null,
  toInput?: string | null
): ResolvedDateRange {
  const now = new Date()
  const todayEnd = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999)
  )

  const preset: DateRangePreset = VALID_PRESETS.has(presetInput as DateRangePreset)
    ? (presetInput as DateRangePreset)
    : "30d"

  let from: Date | null = null
  let to: Date = todayEnd
  let label = "Últimos 30 días"

  if (preset === "custom" && fromInput) {
    const parsedFrom = new Date(`${fromInput.slice(0, 10)}T00:00:00.000Z`)
    const parsedTo = toInput
      ? new Date(`${toInput.slice(0, 10)}T23:59:59.999Z`)
      : todayEnd
    if (!Number.isNaN(parsedFrom.getTime())) {
      from = parsedFrom
      to = !Number.isNaN(parsedTo.getTime()) && parsedTo >= parsedFrom ? parsedTo : todayEnd
      label = `${fromInput.slice(0, 10)} · ${to.toISOString().slice(0, 10)}`
    }
  } else if (preset === "7d") {
    from = new Date(todayEnd)
    from.setUTCDate(from.getUTCDate() - 6)
    from.setUTCHours(0, 0, 0, 0)
    label = "Últimos 7 días"
  } else if (preset === "30d") {
    from = new Date(todayEnd)
    from.setUTCDate(from.getUTCDate() - 29)
    from.setUTCHours(0, 0, 0, 0)
    label = "Últimos 30 días"
  } else if (preset === "month") {
    from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0))
    label = "Este mes"
  } else if (preset === "quarter") {
    const qMonth = Math.floor(now.getUTCMonth() / 3) * 3
    from = new Date(Date.UTC(now.getUTCFullYear(), qMonth, 1, 0, 0, 0, 0))
    label = "Este trimestre"
  } else if (preset === "year") {
    from = new Date(Date.UTC(now.getUTCFullYear(), 0, 1, 0, 0, 0, 0))
    label = `Año ${now.getUTCFullYear()}`
  } else if (preset === "12m") {
    from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1, 0, 0, 0, 0))
    label = "Últimos 12 meses"
  } else if (preset === "all") {
    from = null
    label = "Todo el histórico"
  }

  let granularity: "day" | "month" = "day"
  if (!from || preset === "year" || preset === "12m" || preset === "all") {
    granularity = "month"
  } else {
    const diffDays = (to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24)
    if (diffDays > 62) granularity = "month"
  }

  return {
    preset,
    from,
    to,
    fromIso: from ? from.toISOString().slice(0, 10) : null,
    toIso: to.toISOString().slice(0, 10),
    granularity,
    label,
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function anonymizeCustomerLabel(
  userId: string | null,
  conversionId: string,
  hasOrder: boolean
): string {
  const seed = (userId || conversionId).replace(/[^a-zA-Z0-9]/g, "")
  const shortTag = seed.slice(-4).toUpperCase().padStart(4, "0")
  return userId ? `Fan #${shortTag}` : hasOrder ? `Invitado #${shortTag}` : `Cliente #${shortTag}`
}

function getBucketKey(date: Date, granularity: "day" | "month"): string {
  const iso = date.toISOString()
  return granularity === "day" ? iso.slice(0, 10) : iso.slice(0, 7)
}

function formatBucketLabel(key: string, granularity: "day" | "month"): string {
  if (granularity === "day") {
    const d = new Date(`${key}T00:00:00Z`)
    return d.toLocaleDateString("es-ES", { day: "2-digit", month: "short", timeZone: "UTC" })
  }
  const d = new Date(`${key}-01T00:00:00Z`)
  return d.toLocaleDateString("es-ES", { month: "short", year: "2-digit", timeZone: "UTC" })
}

function generateInitialBuckets(
  range: ResolvedDateRange
): Map<
  string,
  {
    key: string
    label: string
    clicks: number
    revenue: number
    commission: number
    conversions: number
    shopCount: number
    newSubCount: number
    renewalCount: number
  }
> {
  const map = new Map<
    string,
    {
      key: string
      label: string
      clicks: number
      revenue: number
      commission: number
      conversions: number
      shopCount: number
      newSubCount: number
      renewalCount: number
    }
  >()

  if (!range.from) return map

  const cursor = new Date(range.from)
  const end = new Date(range.to)

  if (range.granularity === "day") {
    let guard = 0
    while (cursor <= end && guard < 120) {
      const key = cursor.toISOString().slice(0, 10)
      map.set(key, {
        key,
        label: formatBucketLabel(key, "day"),
        clicks: 0,
        revenue: 0,
        commission: 0,
        conversions: 0,
        shopCount: 0,
        newSubCount: 0,
        renewalCount: 0,
      })
      cursor.setUTCDate(cursor.getUTCDate() + 1)
      guard++
    }
  } else {
    cursor.setUTCDate(1)
    let guard = 0
    while (cursor <= end && guard < 48) {
      const key = cursor.toISOString().slice(0, 7)
      map.set(key, {
        key,
        label: formatBucketLabel(key, "month"),
        clicks: 0,
        revenue: 0,
        commission: 0,
        conversions: 0,
        shopCount: 0,
        newSubCount: 0,
        renewalCount: 0,
      })
      cursor.setUTCMonth(cursor.getUTCMonth() + 1)
      guard++
    }
  }

  return map
}

export interface DashboardQueryOptions {
  preset?: string | null
  from?: string | null
  to?: string | null
  performerId?: string | null
  affiliateAccountId?: string | null
  referralCodeId?: string | null
  ownerType?: "all" | "performer" | "partner"
  conversionType?: "all" | "SHOP_PURCHASE" | "SUBSCRIPTION_NEW" | "SUBSCRIPTION_RENEWAL"
  anonymizeCustomers?: boolean
}

export async function getReferralDashboardData(options: DashboardQueryOptions) {
  await ensureDbSchemaSynced()
  const range = resolveDateRange(options.preset, options.from, options.to)
  const [settings, codeTiersMap] = await Promise.all([
    getReferralSettings(),
    getAllReferralCodeTiers(),
  ])
  const now = new Date()

  const codeWhere: Record<string, unknown> = {}
  if (options.performerId) {
    codeWhere.performerId = options.performerId
  }
  if (options.affiliateAccountId) {
    codeWhere.affiliateAccountId = options.affiliateAccountId
  }
  if (options.referralCodeId) {
    codeWhere.id = options.referralCodeId
  }
  if (options.ownerType === "performer") {
    codeWhere.performerId = { not: null }
  } else if (options.ownerType === "partner") {
    codeWhere.performerId = null
  }

  const codes = await prisma.referralCode.findMany({
    where: codeWhere,
    orderBy: { createdAt: "desc" },
    include: {
      performer: {
        select: {
          id: true,
          name: true,
          slug: true,
          profileImage: true,
          portalEmail: true,
          portalActive: true,
          portalPayoutMethod: true,
          portalPayoutDetails: true,
        },
      },
      affiliateAccount: {
        select: {
          id: true,
          name: true,
          portalEmail: true,
          portalActive: true,
          portalPayoutMethod: true,
          portalPayoutDetails: true,
        },
      },
    },
  })

  const codeIds = codes.map((c) => c.id)
  const codeMap = new Map(codes.map((c) => [c.id, c]))

  const dateFilter = range.from
    ? { gte: range.from, lte: range.to }
    : { lte: range.to }

  const dailyDateFilter = range.from
    ? {
        gte: new Date(`${range.from.toISOString().slice(0, 10)}T00:00:00.000Z`),
        lte: new Date(`${range.to.toISOString().slice(0, 10)}T00:00:00.000Z`),
      }
    : { lte: new Date(`${range.to.toISOString().slice(0, 10)}T00:00:00.000Z`) }

  const conversionWhere: Record<string, unknown> = {
    referralCodeId: { in: codeIds.length > 0 ? codeIds : ["__none__"] },
    createdAt: dateFilter,
  }
  if (options.conversionType === "SHOP_PURCHASE") {
    conversionWhere.type = "SHOP_PURCHASE"
  } else if (options.conversionType === "SUBSCRIPTION_NEW") {
    conversionWhere.type = "SUBSCRIPTION"
    conversionWhere.isRenewal = false
  } else if (options.conversionType === "SUBSCRIPTION_RENEWAL") {
    conversionWhere.type = "SUBSCRIPTION"
    conversionWhere.isRenewal = true
  }

  const payoutWhere: Record<string, unknown> = {}
  if (options.performerId) {
    payoutWhere.performerId = options.performerId
  } else if (options.affiliateAccountId) {
    payoutWhere.OR = [
      { affiliateAccountId: options.affiliateAccountId },
      ...(codeIds.length > 0 ? [{ referralCodeId: { in: codeIds } }] : []),
    ]
  } else if (options.referralCodeId) {
    payoutWhere.referralCodeId = options.referralCodeId
  } else if (options.ownerType === "performer") {
    payoutWhere.performerId = { not: null }
  } else if (options.ownerType === "partner") {
    payoutWhere.performerId = null
  }

  const [dailyStats, conversionsInRange, allLifetimeConfirmed, payouts] =
    await Promise.all([
      codeIds.length > 0
        ? prisma.referralDailyStat.findMany({
            where: {
              referralCodeId: { in: codeIds },
              date: dailyDateFilter,
            },
            orderBy: { date: "asc" },
          })
        : Promise.resolve([]),
      codeIds.length > 0
        ? prisma.referralConversion.findMany({
            where: conversionWhere,
            orderBy: { createdAt: "desc" },
            include: {
              user: { select: { id: true, name: true, email: true } },
              order: {
                select: {
                  id: true,
                  orderNumber: true,
                  paymentStatus: true,
                },
              },
              subscriptionHistory: {
                select: {
                  id: true,
                  SubscriptionPlan: { select: { id: true, name: true, slug: true } },
                },
              },
            },
          })
        : Promise.resolve([]),
      codeIds.length > 0
        ? prisma.referralConversion.findMany({
            where: {
              referralCodeId: { in: codeIds },
              status: "CONFIRMED",
            },
            select: {
              referralCodeId: true,
              amount: true,
              commissionPercent: true,
              commissionAmount: true,
              createdAt: true,
            },
          })
        : Promise.resolve([]),
      prisma.referralPayout.findMany({
        where: payoutWhere,
        orderBy: { requestedAt: "desc" },
        take: 150,
        include: {
          performer: {
            select: { id: true, name: true, slug: true, profileImage: true },
          },
          referralCode: { select: { id: true, code: true } },
        },
      }),
    ])

  const effectiveCommission = (
    referralCodeId: string,
    amount: number,
    storedCommission: number,
    storedPercent: number
  ): number => {
    if (storedCommission > 0) return storedCommission
    if (storedPercent > 0) return round2((amount * storedPercent) / 100)
    const fallbackPct = Number(codeMap.get(referralCodeId)?.commissionPercent ?? 0)
    return fallbackPct > 0 ? round2((amount * fallbackPct) / 100) : 0
  }

  // Time-series buckets
  const seriesMap = generateInitialBuckets(range)
  const ensureBucket = (key: string) => {
    let bucket = seriesMap.get(key)
    if (!bucket) {
      bucket = {
        key,
        label: formatBucketLabel(key, range.granularity),
        clicks: 0,
        revenue: 0,
        commission: 0,
        conversions: 0,
        shopCount: 0,
        newSubCount: 0,
        renewalCount: 0,
      }
      seriesMap.set(key, bucket)
    }
    return bucket
  }

  let periodClicks = 0
  const clicksByCodeInRange = new Map<string, number>()
  for (const stat of dailyStats) {
    periodClicks += stat.clicks
    clicksByCodeInRange.set(
      stat.referralCodeId,
      (clicksByCodeInRange.get(stat.referralCodeId) ?? 0) + stat.clicks
    )
    const key = getBucketKey(stat.date, range.granularity)
    ensureBucket(key).clicks += stat.clicks
  }

  // Fallback for lifetime all-time clicks accumulated before ReferralDailyStat existed
  const legacyLifetimeClicks = codes.reduce((acc, c) => acc + c.totalClicks, 0)
  if (range.preset === "all" && periodClicks === 0 && legacyLifetimeClicks > 0) {
    periodClicks = legacyLifetimeClicks
  }

  // Period metrics & ranking aggregation
  let confirmedConversions = 0
  let shopCount = 0
  let newSubCount = 0
  let renewalCount = 0
  let refundedCount = 0
  let revenue = 0
  let refundedRevenue = 0
  let commissionEarned = 0
  let discountsGiven = 0

  const ownerStatsMap = new Map<
    string,
    {
      ownerKey: string
      ownerType: "performer" | "partner"
      performerId: string | null
      name: string
      slug: string | null
      profileImage: string | null
      portalEmail: string | null
      portalActive: boolean
      codes: string[]
      codeIds: string[]
      clicks: number
      conversions: number
      shopCount: number
      newSubCount: number
      renewalCount: number
      refundedCount: number
      revenue: number
      commission: number
      lifetimeCommission: number
      inWarrantyBalance: number
      requestedAmount: number
      approvedAmount: number
      paidAmount: number
      availableBalance: number
      pendingPayoutCount: number
    }
  >()

  const getOwnerKey = (codeId: string) => {
    const code = codeMap.get(codeId)
    if (!code) return `unknown:${codeId}`
    if (code.performerId) return `performer:${code.performerId}`
    if (code.affiliateAccountId) return `partner_account:${code.affiliateAccountId}`
    return `partner:${(code.partnerName || code.code).trim().toLowerCase()}`
  }

  for (const c of codes) {
    const ownerKey = getOwnerKey(c.id)
    let entry = ownerStatsMap.get(ownerKey)
    if (!entry) {
      entry = {
        ownerKey,
        ownerType: c.performer ? "performer" : "partner",
        performerId: c.performer?.id ?? null,
        name: c.performer?.name ?? c.affiliateAccount?.name ?? c.partnerName ?? "Sin asignar",
        slug: c.performer?.slug ?? null,
        profileImage: c.performer?.profileImage ?? null,
        portalEmail: c.performer?.portalEmail ?? c.affiliateAccount?.portalEmail ?? null,
        portalActive: c.performer?.portalActive ?? c.affiliateAccount?.portalActive ?? false,
        codes: [],
        codeIds: [],
        clicks: 0,
        conversions: 0,
        shopCount: 0,
        newSubCount: 0,
        renewalCount: 0,
        refundedCount: 0,
        revenue: 0,
        commission: 0,
        lifetimeCommission: 0,
        inWarrantyBalance: 0,
        requestedAmount: 0,
        approvedAmount: 0,
        paidAmount: 0,
        availableBalance: 0,
        pendingPayoutCount: 0,
      }
      ownerStatsMap.set(ownerKey, entry)
    }
    entry.codes.push(c.code)
    entry.codeIds.push(c.id)
    const rangeClicks = clicksByCodeInRange.get(c.id) ?? 0
    entry.clicks +=
      range.preset === "all" && rangeClicks === 0 ? c.totalClicks : rangeClicks
  }

  for (const conv of conversionsInRange) {
    const amount = Number(conv.amount)
    const discount = Number(conv.discountAmount)
    const comm = effectiveCommission(
      conv.referralCodeId,
      amount,
      Number(conv.commissionAmount),
      Number(conv.commissionPercent)
    )
    const owner = ownerStatsMap.get(getOwnerKey(conv.referralCodeId))

    if (conv.status === "REFUNDED") {
      refundedCount++
      refundedRevenue += amount
      if (owner) owner.refundedCount++
      continue
    }

    confirmedConversions++
    revenue += amount
    commissionEarned += comm
    discountsGiven += discount

    const bucket = ensureBucket(getBucketKey(conv.createdAt, range.granularity))
    bucket.revenue = round2(bucket.revenue + amount)
    bucket.commission = round2(bucket.commission + comm)
    bucket.conversions += 1

    if (conv.type === "SHOP_PURCHASE") {
      shopCount++
      bucket.shopCount += 1
      if (owner) owner.shopCount++
    } else if (conv.isRenewal) {
      renewalCount++
      bucket.renewalCount += 1
      if (owner) owner.renewalCount++
    } else {
      newSubCount++
      bucket.newSubCount += 1
      if (owner) owner.newSubCount++
    }

    if (owner) {
      owner.conversions++
      owner.revenue = round2(owner.revenue + amount)
      owner.commission = round2(owner.commission + comm)
    }
  }

  // Lifetime commission per owner + global wallet (separating commissions still in warranty hold)
  let lifetimeCommissionTotal = 0
  let inWarrantyTotal = 0
  for (const lc of allLifetimeConfirmed) {
    const comm = effectiveCommission(
      lc.referralCodeId,
      Number(lc.amount),
      Number(lc.commissionAmount),
      Number(lc.commissionPercent)
    )
    const inWarranty = isConversionInWarranty(
      lc.createdAt,
      settings.warrantyHoldDays,
      now
    )
    lifetimeCommissionTotal += comm
    if (inWarranty) {
      inWarrantyTotal += comm
    }
    const owner = ownerStatsMap.get(getOwnerKey(lc.referralCodeId))
    if (owner) {
      owner.lifetimeCommission = round2(owner.lifetimeCommission + comm)
      if (inWarranty) {
        owner.inWarrantyBalance = round2(owner.inWarrantyBalance + comm)
      }
    }
  }

  let requestedTotal = 0
  let approvedTotal = 0
  let paidTotal = 0

  for (const p of payouts) {
    const amt = Number(p.amount)
    let owner = p.performerId
      ? ownerStatsMap.get(`performer:${p.performerId}`)
      : p.affiliateAccountId
        ? ownerStatsMap.get(`partner_account:${p.affiliateAccountId}`)
        : p.referralCodeId
          ? ownerStatsMap.get(getOwnerKey(p.referralCodeId))
          : undefined
    if (!owner && p.referralCodeId) {
      owner = ownerStatsMap.get(getOwnerKey(p.referralCodeId))
    }

    if (p.status === "REQUESTED") {
      requestedTotal += amt
      if (owner) {
        owner.requestedAmount = round2(owner.requestedAmount + amt)
        owner.pendingPayoutCount++
      }
    } else if (p.status === "APPROVED") {
      approvedTotal += amt
      if (owner) {
        owner.approvedAmount = round2(owner.approvedAmount + amt)
        owner.pendingPayoutCount++
      }
    } else if (p.status === "PAID") {
      paidTotal += amt
      if (owner) {
        owner.paidAmount = round2(owner.paidAmount + amt)
      }
    }
  }

  for (const owner of ownerStatsMap.values()) {
    owner.availableBalance = Math.max(
      0,
      round2(
        owner.lifetimeCommission -
          owner.inWarrantyBalance -
          owner.requestedAmount -
          owner.approvedAmount -
          owner.paidAmount
      )
    )
  }

  const availableBalanceTotal = Math.max(
    0,
    round2(
      lifetimeCommissionTotal -
        inWarrantyTotal -
        requestedTotal -
        approvedTotal -
        paidTotal
    )
  )

  const series = [...seriesMap.values()].sort((a, b) =>
    a.key < b.key ? -1 : a.key > b.key ? 1 : 0
  )

  const ranking = [...ownerStatsMap.values()].sort(
    (a, b) => b.revenue - a.revenue || b.commission - a.commission || b.clicks - a.clicks
  )

  const conversionRate =
    periodClicks > 0 ? round2((confirmedConversions / periodClicks) * 100) : 0

  const anonymize = Boolean(options.anonymizeCustomers)

  return {
    range: {
      preset: range.preset,
      from: range.fromIso,
      to: range.toIso,
      granularity: range.granularity,
      label: range.label,
    },
    settings,
    summary: {
      clicks: periodClicks,
      legacyLifetimeClicks,
      conversions: confirmedConversions,
      shopCount,
      newSubCount,
      renewalCount,
      refundedCount,
      revenue: round2(revenue),
      refundedRevenue: round2(refundedRevenue),
      commissionEarned: round2(commissionEarned),
      discountsGiven: round2(discountsGiven),
      conversionRate,
    },
    wallet: {
      lifetimeCommission: round2(lifetimeCommissionTotal),
      inWarrantyBalance: round2(inWarrantyTotal),
      warrantyHoldDays: settings.warrantyHoldDays,
      requestedAmount: round2(requestedTotal),
      approvedAmount: round2(approvedTotal),
      paidAmount: round2(paidTotal),
      availableBalance: availableBalanceTotal,
      minPayoutAmount: settings.minPayoutAmount,
      canRequestPayout: availableBalanceTotal >= settings.minPayoutAmount && settings.minPayoutAmount >= 0,
    },
    series,
    ranking,
    codes: codes.map((c) => ({
      id: c.id,
      code: c.code,
      performer: c.performer
        ? {
            id: c.performer.id,
            name: c.performer.name,
            slug: c.performer.slug,
            profileImage: c.performer.profileImage,
          }
        : null,
      partnerName: c.partnerName,
      ownerType: c.performer ? ("performer" as const) : ("partner" as const),
      ownerName: c.performer?.name ?? c.partnerName ?? "—",
      discountPercent: Number(c.discountPercent),
      commissionPercent: Number(c.commissionPercent),
      commissionTiers:
        codeTiersMap[c.id] ?? { ...DEFAULT_SUBSCRIPTION_COMMISSION_TIERS },
      continueRecurringOnDisable: c.continueRecurringOnDisable,
      label: c.label,
      isActive: c.isActive,
      maxUses: c.maxUses,
      usedCount: c.usedCount,
      totalClicks: c.totalClicks,
      totalRevenue: Number(c.totalRevenue),
      startDate: c.startDate?.toISOString() ?? null,
      endDate: c.endDate?.toISOString() ?? null,
      createdAt: c.createdAt.toISOString(),
    })),
    conversions: conversionsInRange.slice(0, 250).map((conv) => {
      const amount = Number(conv.amount)
      const comm = effectiveCommission(
        conv.referralCodeId,
        amount,
        Number(conv.commissionAmount),
        Number(conv.commissionPercent)
      )
      const codeObj = codeMap.get(conv.referralCodeId)
      const customerLabel = anonymize
        ? anonymizeCustomerLabel(conv.userId, conv.id, Boolean(conv.order))
        : conv.user
          ? conv.user.name || conv.user.email
          : conv.order
            ? "Invitado"
            : "—"

      const inWarranty =
        conv.status === "CONFIRMED" &&
        isConversionInWarranty(conv.createdAt, settings.warrantyHoldDays, now)
      const availableAt =
        conv.status === "CONFIRMED" && settings.warrantyHoldDays > 0
          ? getConversionAvailableAt(conv.createdAt, settings.warrantyHoldDays).toISOString()
          : null

      return {
        id: conv.id,
        code: codeObj?.code ?? "—",
        referralCodeId: conv.referralCodeId,
        type: conv.type,
        status: conv.status,
        isRenewal: conv.isRenewal,
        amount: round2(amount),
        discountAmount: round2(Number(conv.discountAmount)),
        commissionPercent:
          Number(conv.commissionPercent) || Number(codeObj?.commissionPercent ?? 0),
        commissionAmount: round2(comm),
        customerLabel,
        detailLabel: conv.order
          ? anonymize
            ? "Pedido tienda"
            : `#${conv.order.orderNumber}`
          : conv.subscriptionHistory?.SubscriptionPlan?.name ?? "Suscripción",
        orderId: anonymize ? null : conv.order?.id ?? null,
        refundedAt: conv.refundedAt?.toISOString() ?? null,
        inWarranty,
        availableAt,
        createdAt: conv.createdAt.toISOString(),
      }
    }),
    payouts: payouts.map((p) => ({
      id: p.id,
      performerId: p.performerId,
      referralCodeId: p.referralCodeId,
      ownerName: p.performer?.name ?? p.ownerName,
      performer: p.performer,
      code: p.referralCode?.code ?? null,
      amount: round2(Number(p.amount)),
      status: p.status,
      paymentMethod: p.paymentMethod,
      paymentDetails: p.paymentDetails,
      reference: p.reference,
      rejectionReason: p.rejectionReason,
      adminNotes: p.adminNotes,
      requestedAt: p.requestedAt.toISOString(),
      approvedAt: p.approvedAt?.toISOString() ?? null,
      paidAt: p.paidAt?.toISOString() ?? null,
      rejectedAt: p.rejectedAt?.toISOString() ?? null,
    })),
  }
}
