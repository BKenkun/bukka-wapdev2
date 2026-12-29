import { prisma } from "@/lib/prisma"
import {
  sendEmail,
  CreatorReferralSaleTemplate,
  CreatorReferralMilestoneTemplate,
  CreatorMonthlySummaryTemplate,
} from "@/lib/email"
import type { Prisma } from "@prisma/client"

export type CreatorOwnerType = "performer" | "partner"

export interface CreatorNotificationPrefs {
  instantSale: boolean
  milestones: boolean
  monthlySummary: boolean
}

export const DEFAULT_CREATOR_NOTIFICATION_PREFS: CreatorNotificationPrefs = {
  instantSale: true,
  milestones: true,
  monthlySummary: false,
}

const PREFS_SETTINGS_KEY = "creator_notification_prefs"
const LOG_SETTINGS_KEY = "creator_milestone_log"
const APP_BASE_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://bukkakery.com").replace(/\/+$/, "")

interface CreatorMilestoneLogEntry {
  milestones: string[]
  monthlyDigests: string[]
}

function makeOwnerKey(accountType: CreatorOwnerType, accountId: string): string {
  return `${accountType}:${accountId}`
}

async function readPrefsMap(): Promise<Record<string, CreatorNotificationPrefs>> {
  const row = await prisma.siteSettings.findUnique({
    where: { key: PREFS_SETTINGS_KEY },
    select: { value: true },
  })
  if (!row?.value || typeof row.value !== "object" || Array.isArray(row.value)) {
    return {}
  }
  const result: Record<string, CreatorNotificationPrefs> = {}
  for (const [k, v] of Object.entries(row.value as Record<string, unknown>)) {
    if (!v || typeof v !== "object") continue
    const obj = v as Record<string, unknown>
    result[k] = {
      instantSale:
        typeof obj.instantSale === "boolean"
          ? obj.instantSale
          : DEFAULT_CREATOR_NOTIFICATION_PREFS.instantSale,
      milestones:
        typeof obj.milestones === "boolean"
          ? obj.milestones
          : DEFAULT_CREATOR_NOTIFICATION_PREFS.milestones,
      monthlySummary:
        typeof obj.monthlySummary === "boolean"
          ? obj.monthlySummary
          : DEFAULT_CREATOR_NOTIFICATION_PREFS.monthlySummary,
    }
  }
  return result
}

async function savePrefsMap(map: Record<string, CreatorNotificationPrefs>): Promise<void> {
  await prisma.siteSettings.upsert({
    where: { key: PREFS_SETTINGS_KEY },
    create: {
      key: PREFS_SETTINGS_KEY,
      value: map as unknown as Prisma.InputJsonValue,
    },
    update: {
      value: map as unknown as Prisma.InputJsonValue,
    },
  })
}

export async function getCreatorNotificationPrefs(
  accountType: CreatorOwnerType,
  accountId: string
): Promise<CreatorNotificationPrefs> {
  const map = await readPrefsMap()
  return map[makeOwnerKey(accountType, accountId)] ?? { ...DEFAULT_CREATOR_NOTIFICATION_PREFS }
}

export async function updateCreatorNotificationPrefs(
  accountType: CreatorOwnerType,
  accountId: string,
  patch: Partial<CreatorNotificationPrefs>
): Promise<CreatorNotificationPrefs> {
  const map = await readPrefsMap()
  const key = makeOwnerKey(accountType, accountId)
  const current = map[key] ?? { ...DEFAULT_CREATOR_NOTIFICATION_PREFS }
  const next: CreatorNotificationPrefs = {
    instantSale:
      typeof patch.instantSale === "boolean" ? patch.instantSale : current.instantSale,
    milestones:
      typeof patch.milestones === "boolean" ? patch.milestones : current.milestones,
    monthlySummary:
      typeof patch.monthlySummary === "boolean"
        ? patch.monthlySummary
        : current.monthlySummary,
  }
  map[key] = next
  await savePrefsMap(map)
  return next
}

async function readLogMap(): Promise<Record<string, CreatorMilestoneLogEntry>> {
  const row = await prisma.siteSettings.findUnique({
    where: { key: LOG_SETTINGS_KEY },
    select: { value: true },
  })
  if (!row?.value || typeof row.value !== "object" || Array.isArray(row.value)) {
    return {}
  }
  const result: Record<string, CreatorMilestoneLogEntry> = {}
  for (const [k, v] of Object.entries(row.value as Record<string, unknown>)) {
    if (!v || typeof v !== "object") continue
    const obj = v as Record<string, unknown>
    result[k] = {
      milestones: Array.isArray(obj.milestones)
        ? obj.milestones.filter((m): m is string => typeof m === "string")
        : [],
      monthlyDigests: Array.isArray(obj.monthlyDigests)
        ? obj.monthlyDigests.filter((m): m is string => typeof m === "string")
        : [],
    }
  }
  return result
}

async function saveLogMap(map: Record<string, CreatorMilestoneLogEntry>): Promise<void> {
  await prisma.siteSettings.upsert({
    where: { key: LOG_SETTINGS_KEY },
    create: {
      key: LOG_SETTINGS_KEY,
      value: map as unknown as Prisma.InputJsonValue,
    },
    update: {
      value: map as unknown as Prisma.InputJsonValue,
    },
  })
}

interface MilestoneDefinition {
  key: string
  badge: string
  title: string
  description: string
  ctaLabel?: string
  reached: (stats: { salesCount: number; totalEarnings: number }) => boolean
}

const MILESTONE_DEFINITIONS: MilestoneDefinition[] = [
  {
    key: "first_sale",
    badge: "PRIMER LOGRO · 1ª VENTA",
    title: "¡Has conseguido tu primera venta referida!",
    description:
      "tu código de referido acaba de generar su primera comisión confirmada en BUKKAKERY. ¡Este es solo el comienzo!",
    reached: ({ salesCount }) => salesCount >= 1,
  },
  {
    key: "payout_threshold_50",
    badge: "UMBRAL DE COBRO ALCANZADO",
    title: "¡Has superado los 50 € en comisiones!",
    description:
      "ya has alcanzado el umbral mínimo de 50 € en comisiones acumuladas. En cuanto pasen el periodo de garantía podrás solicitar tu pago desde el portal.",
    ctaLabel: "Ir a Pagos en el Portal",
    reached: ({ totalEarnings }) => totalEarnings >= 50,
  },
  {
    key: "sales_5",
    badge: "HITO · 5 VENTAS",
    title: "¡5 ventas confirmadas con tu código!",
    description:
      "ya son 5 compras o suscripciones confirmadas gracias a tus enlaces. Tu comunidad está respondiendo genial.",
    reached: ({ salesCount }) => salesCount >= 5,
  },
  {
    key: "sales_10",
    badge: "HITO · 10 VENTAS",
    title: "¡Has alcanzado las 10 ventas referidas!",
    description:
      "acabas de superar las 10 conversiones confirmadas en el programa de referidos de BUKKAKERY.",
    reached: ({ salesCount }) => salesCount >= 10,
  },
  {
    key: "sales_25",
    badge: "HITO · 25 VENTAS",
    title: "¡25 ventas referidas confirmadas!",
    description:
      "tu enlace ya suma 25 ventas confirmadas. Gracias por impulsar Bukkakery con tu audiencia.",
    reached: ({ salesCount }) => salesCount >= 25,
  },
  {
    key: "sales_50",
    badge: "HITO ÉLITE · 50 VENTAS",
    title: "¡50 ventas confirmadas en tu programa!",
    description:
      "has superado la barrera de las 50 ventas referidas confirmadas. ¡Rendimiento sobresaliente!",
    reached: ({ salesCount }) => salesCount >= 50,
  },
  {
    key: "earnings_100",
    badge: "HITO · 100 € GENERADOS",
    title: "¡Has superado los 100 € en comisiones!",
    description:
      "tus códigos de referido ya superan los 100 € en comisiones acumuladas.",
    reached: ({ totalEarnings }) => totalEarnings >= 100,
  },
  {
    key: "earnings_500",
    badge: "HITO · 500 € GENERADOS",
    title: "¡Has superado los 500 € en comisiones!",
    description:
      "has superado los 500 € acumulados con el programa de afiliadas de BUKKAKERY.",
    reached: ({ totalEarnings }) => totalEarnings >= 500,
  },
]

export async function notifyCreatorConversionAndMilestones(params: {
  referralCodeId: string
  type: "SHOP_PURCHASE" | "SUBSCRIPTION"
  isRenewal: boolean
  amount: number
  commissionPercent: number
  commissionAmount: number
}): Promise<void> {
  try {
    const code = await prisma.referralCode.findUnique({
      where: { id: params.referralCodeId },
      select: {
        id: true,
        code: true,
        performerId: true,
        affiliateAccountId: true,
        performer: {
          select: { id: true, name: true, portalEmail: true },
        },
        affiliateAccount: {
          select: { id: true, name: true, portalEmail: true },
        },
      },
    })

    if (!code) return

    const ownerType: CreatorOwnerType | null = code.performer
      ? "performer"
      : code.affiliateAccount
        ? "partner"
        : null
    const ownerId = code.performer?.id ?? code.affiliateAccount?.id ?? null
    const ownerEmail = code.performer?.portalEmail ?? code.affiliateAccount?.portalEmail ?? null
    const ownerName = code.performer?.name ?? code.affiliateAccount?.name ?? "Creadora"

    if (!ownerType || !ownerId || !ownerEmail || !ownerEmail.includes("@")) {
      return
    }

    const prefs = await getCreatorNotificationPrefs(ownerType, ownerId)
    if (!prefs.instantSale && !prefs.milestones) {
      return
    }

    // Aggregate all confirmed conversions across all codes belonging to this creator/partner
    const ownerCodes = await prisma.referralCode.findMany({
      where:
        ownerType === "performer"
          ? { performerId: ownerId }
          : { affiliateAccountId: ownerId },
      select: { id: true },
    })
    const codeIds = ownerCodes.map((c) => c.id)

    const aggregate = await prisma.referralConversion.aggregate({
      where: {
        referralCodeId: { in: codeIds },
        status: "CONFIRMED",
      },
      _count: { id: true },
      _sum: { commissionAmount: true },
    })

    const totalConfirmedSales = aggregate._count.id
    const totalConfirmedEarnings = Math.round(Number(aggregate._sum.commissionAmount ?? 0) * 100) / 100
    const portalUrl = `${APP_BASE_URL}/creadoras`

    // 1. Instant Sale Alert
    if (prefs.instantSale) {
      await sendEmail({
        to: ownerEmail,
        subject: `+${params.commissionAmount.toFixed(2)} € de comisión con tu código ${code.code} · BUKKAKERY`,
        template: "performer/referral-sale",
        skipPreferenceCheck: true,
        react: CreatorReferralSaleTemplate({
          creatorName: ownerName,
          referralCode: code.code,
          conversionType: params.type,
          isRenewal: params.isRenewal,
          orderAmount: params.amount,
          commissionPercent: params.commissionPercent,
          commissionAmount: params.commissionAmount,
          totalConfirmedEarnings,
          totalConfirmedSales,
          portalUrl,
        }),
        metadata: {
          ownerType,
          ownerId,
          referralCode: code.code,
          commissionAmount: params.commissionAmount,
        },
      }).catch((err) => {
        console.error("[CreatorAlerts] Instant sale email failed:", err)
      })
    }

    // 2. Milestones Check (deduplicated per owner)
    if (prefs.milestones) {
      const logMap = await readLogMap()
      const ownerKey = makeOwnerKey(ownerType, ownerId)
      const entry = logMap[ownerKey] ?? { milestones: [], monthlyDigests: [] }
      const alreadySent = new Set(entry.milestones)

      const newlyUnlocked = MILESTONE_DEFINITIONS.filter(
        (m) =>
          !alreadySent.has(m.key) &&
          m.reached({
            salesCount: totalConfirmedSales,
            totalEarnings: totalConfirmedEarnings,
          })
      )

      if (newlyUnlocked.length > 0) {
        // Persist first to guarantee idempotency even under concurrent webhooks
        entry.milestones = Array.from(
          new Set([...entry.milestones, ...newlyUnlocked.map((m) => m.key)])
        )
        logMap[ownerKey] = entry
        await saveLogMap(logMap)

        for (const m of newlyUnlocked) {
          await sendEmail({
            to: ownerEmail,
            subject: `${m.title} · BUKKAKERY`,
            template: "performer/referral-milestone",
            skipPreferenceCheck: true,
            react: CreatorReferralMilestoneTemplate({
              creatorName: ownerName,
              milestoneBadge: m.badge,
              milestoneTitle: m.title,
              milestoneDescription: m.description,
              totalConfirmedSales,
              totalConfirmedEarnings,
              portalUrl,
              ctaLabel: m.ctaLabel,
            }),
            metadata: {
              ownerType,
              ownerId,
              milestoneKey: m.key,
            },
          }).catch((err) => {
            console.error(`[CreatorAlerts] Milestone email (${m.key}) failed:`, err)
          })
        }
      }
    }
  } catch (err) {
    console.error("[CreatorAlerts] Unexpected error in conversion hook:", err)
  }
}

export async function processMonthlyCreatorSummaries(
  now: Date = new Date(),
  options?: { force?: boolean }
): Promise<{ sent: number; skipped: number }> {
  // Run automatically on the 1st of each month (UTC) unless forced
  if (!options?.force && now.getUTCDate() !== 1) {
    return { sent: 0, skipped: 0 }
  }

  const prevMonthStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1, 0, 0, 0)
  )
  const currentMonthStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0)
  )
  const monthKey = `${prevMonthStart.getUTCFullYear()}-${String(
    prevMonthStart.getUTCMonth() + 1
  ).padStart(2, "0")}`

  const monthLabel = prevMonthStart.toLocaleDateString("es-ES", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  })

  const prefsMap = await readPrefsMap()
  const optedInKeys = Object.entries(prefsMap)
    .filter(([, p]) => p.monthlySummary === true)
    .map(([key]) => key)

  if (optedInKeys.length === 0) {
    return { sent: 0, skipped: 0 }
  }

  const logMap = await readLogMap()
  let sent = 0
  let skipped = 0
  let logDirty = false
  const portalUrl = `${APP_BASE_URL}/creadoras`

  for (const ownerKey of optedInKeys) {
    const [rawType, ownerId] = ownerKey.split(":")
    if ((rawType !== "performer" && rawType !== "partner") || !ownerId) continue
    const ownerType = rawType as CreatorOwnerType

    const entry = logMap[ownerKey] ?? { milestones: [], monthlyDigests: [] }
    if (entry.monthlyDigests.includes(monthKey)) {
      skipped++
      continue
    }

    const owner =
      ownerType === "performer"
        ? await prisma.performer.findUnique({
            where: { id: ownerId },
            select: { id: true, name: true, portalEmail: true },
          })
        : await prisma.affiliateAccount.findUnique({
            where: { id: ownerId },
            select: { id: true, name: true, portalEmail: true },
          })

    if (!owner?.portalEmail || !owner.portalEmail.includes("@")) {
      skipped++
      continue
    }

    const ownerCodes = await prisma.referralCode.findMany({
      where:
        ownerType === "performer"
          ? { performerId: ownerId }
          : { affiliateAccountId: ownerId },
      select: { id: true },
    })
    const codeIds = ownerCodes.map((c) => c.id)

    let clicks = 0
    let salesCount = 0
    let newSubscriptions = 0
    let renewals = 0
    let shopOrders = 0
    let monthlyCommission = 0
    let totalConfirmedEarnings = 0

    if (codeIds.length > 0) {
      const [monthClicks, monthConvs, totalAgg] = await Promise.all([
        prisma.referralClick.count({
          where: {
            referralCodeId: { in: codeIds },
            createdAt: { gte: prevMonthStart, lt: currentMonthStart },
          },
        }),
        prisma.referralConversion.findMany({
          where: {
            referralCodeId: { in: codeIds },
            status: "CONFIRMED",
            createdAt: { gte: prevMonthStart, lt: currentMonthStart },
          },
          select: { type: true, isRenewal: true, commissionAmount: true },
        }),
        prisma.referralConversion.aggregate({
          where: { referralCodeId: { in: codeIds }, status: "CONFIRMED" },
          _sum: { commissionAmount: true },
        }),
      ])

      clicks = monthClicks
      salesCount = monthConvs.length
      for (const c of monthConvs) {
        monthlyCommission += Number(c.commissionAmount ?? 0)
        if (c.type === "SHOP_PURCHASE") shopOrders++
        else if (c.isRenewal) renewals++
        else newSubscriptions++
      }
      monthlyCommission = Math.round(monthlyCommission * 100) / 100
      totalConfirmedEarnings = Math.round(Number(totalAgg._sum.commissionAmount ?? 0) * 100) / 100
    }

    entry.monthlyDigests = [...entry.monthlyDigests, monthKey]
    logMap[ownerKey] = entry
    logDirty = true

    const res = await sendEmail({
      to: owner.portalEmail,
      subject: `Tu resumen de referidos de ${monthLabel} · BUKKAKERY`,
      template: "performer/monthly-summary",
      skipPreferenceCheck: true,
      react: CreatorMonthlySummaryTemplate({
        creatorName: owner.name,
        monthLabel,
        clicks,
        salesCount,
        newSubscriptions,
        renewals,
        shopOrders,
        monthlyCommission,
        totalConfirmedEarnings,
        portalUrl,
      }),
      metadata: {
        ownerType,
        ownerId,
        monthKey,
      },
    }).catch(() => ({ success: false }))

    if (res.success) sent++
    else skipped++
  }

  if (logDirty) {
    await saveLogMap(logMap)
  }

  return { sent, skipped }
}
