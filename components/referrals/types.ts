import type { SubscriptionCommissionTiersConfig } from "@/lib/referral-tiers-shared"

export type { SubscriptionCommissionTiersConfig }

export type DatePresetValue =
  | "7d"
  | "30d"
  | "month"
  | "quarter"
  | "year"
  | "12m"
  | "all"
  | "custom"

export interface DashboardRange {
  preset: DatePresetValue
  from: string | null
  to: string
  granularity: "day" | "month"
  label: string
}

export interface DashboardSummary {
  clicks: number
  legacyLifetimeClicks: number
  conversions: number
  shopCount: number
  newSubCount: number
  renewalCount: number
  refundedCount: number
  revenue: number
  refundedRevenue: number
  commissionEarned: number
  discountsGiven: number
  conversionRate: number
}

export interface DashboardWallet {
  lifetimeCommission: number
  inWarrantyBalance: number
  warrantyHoldDays: number
  requestedAmount: number
  approvedAmount: number
  paidAmount: number
  availableBalance: number
  minPayoutAmount: number
  canRequestPayout: boolean
}

export interface SeriesPoint {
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

export interface RankingOwner {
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

export interface CodeSummary {
  id: string
  code: string
  performer: {
    id: string
    name: string
    slug: string
    profileImage: string | null
  } | null
  partnerName: string | null
  ownerType: "performer" | "partner"
  ownerName: string
  discountPercent: number
  commissionPercent: number
  commissionTiers?: SubscriptionCommissionTiersConfig
  continueRecurringOnDisable: boolean
  label: string | null
  isActive: boolean
  maxUses: number | null
  usedCount: number
  totalClicks: number
  totalRevenue: number
  startDate: string | null
  endDate: string | null
  createdAt: string
}

export interface ConversionRow {
  id: string
  code: string
  referralCodeId: string
  type: "SHOP_PURCHASE" | "SUBSCRIPTION"
  status: "CONFIRMED" | "REFUNDED"
  isRenewal: boolean
  amount: number
  discountAmount: number
  commissionPercent: number
  commissionAmount: number
  customerLabel: string
  detailLabel: string
  orderId: string | null
  refundedAt: string | null
  inWarranty?: boolean
  availableAt?: string | null
  createdAt: string
}

export interface PayoutRow {
  id: string
  performerId: string | null
  referralCodeId: string | null
  ownerName: string
  performer: {
    id: string
    name: string
    slug: string
    profileImage: string | null
  } | null
  code: string | null
  amount: number
  status: "REQUESTED" | "APPROVED" | "PAID" | "REJECTED"
  paymentMethod: string | null
  paymentDetails: string | null
  reference: string | null
  rejectionReason: string | null
  adminNotes: string | null
  requestedAt: string
  approvedAt: string | null
  paidAt: string | null
  rejectedAt: string | null
}

export interface ReferralDashboardPayload {
  range: DashboardRange
  settings: {
    minPayoutAmount: number
    warrantyHoldDays: number
  }
  summary: DashboardSummary
  wallet: DashboardWallet
  series: SeriesPoint[]
  ranking: RankingOwner[]
  codes: CodeSummary[]
  conversions: ConversionRow[]
  payouts: PayoutRow[]
}

export function formatEuro(value: number): string {
  return `${Number(value || 0).toFixed(2)} €`
}

export const DATE_PRESETS: { value: DatePresetValue; label: string }[] = [
  { value: "7d", label: "7 días" },
  { value: "30d", label: "30 días" },
  { value: "month", label: "Este mes" },
  { value: "quarter", label: "Trimestre" },
  { value: "year", label: "Año actual" },
  { value: "12m", label: "12 meses" },
  { value: "all", label: "Histórico" },
  { value: "custom", label: "Personalizado" },
]

export const PAYOUT_STATUS_META: Record<
  PayoutRow["status"],
  { label: string; tone: string }
> = {
  REQUESTED: {
    label: "Solicitado",
    tone: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  },
  APPROVED: {
    label: "Confirmado (en pago)",
    tone: "bg-sky-500/15 text-sky-400 border-sky-500/30",
  },
  PAID: {
    label: "Pagado",
    tone: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  },
  REJECTED: {
    label: "Rechazado",
    tone: "bg-rose-500/15 text-rose-400 border-rose-500/30",
  },
}
