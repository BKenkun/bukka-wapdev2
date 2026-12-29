"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Input } from "@/components/ui/input"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import { LocaleSwitcher } from "@/components/locale-switcher"
import { useLocale, useTranslations } from "@/components/locale-provider"
import {
  PeriodFilterBar,
  type PeriodFilterLabels,
} from "@/components/referrals/period-filter-bar"
import {
  ReferralAnalyticsCharts,
  type ReferralChartLabels,
} from "@/components/referrals/referral-analytics-charts"
import {
  formatEuro,
  type DatePresetValue,
  type PayoutRow,
  type ReferralDashboardPayload,
} from "@/components/referrals/types"
import { formatCommissionTiersCompact } from "@/lib/referral-tiers-shared"
import {
  Wallet,
  TrendingUp,
  MousePointerClick,
  Repeat,
  Copy,
  Check,
  LogOut,
  Clock,
  Send,
  Loader2,
  ShieldCheck,
  KeyRound,
  Mail,
  Bell,
  ArrowUpRight,
  Share2,
} from "lucide-react"
import { toast } from "sonner"

export interface CreatorIdentity {
  accountType?: "performer" | "partner"
  accountId?: string
  performerId: string | null
  affiliateAccountId?: string | null
  name: string
  slug: string
  profileImage: string | null
  portalEmail: string
  portalPayoutMethod: string | null
  portalPayoutDetails: string | null
}

export interface CreatorNotificationPrefsState {
  instantSale: boolean
  milestones: boolean
  monthlySummary: boolean
}

export interface CreatorCampaignLandingSummary {
  id: string
  slug: string
  title: string
  headline: string
  promoCode: string | null
  expiresAt: string | null
}

interface CreatorDashboardClientProps {
  initialPerformer: CreatorIdentity
  initialData: ReferralDashboardPayload
  initialNotificationPrefs?: CreatorNotificationPrefsState
  initialCampaignLandings?: CreatorCampaignLandingSummary[]
}

type CreatorTab = "overview" | "conversions" | "payouts" | "settings"

const inputStyle: React.CSSProperties = {
  backgroundColor: "var(--form-input-bg)",
  borderColor: "var(--form-input-border)",
  color: "var(--form-input-text)",
}

const surfaceStyle: React.CSSProperties = {
  backgroundColor: "var(--surface-bg)",
  borderColor: "var(--border-color)",
  color: "var(--text-primary)",
}

const labelStyle: React.CSSProperties = {
  color: "var(--form-label-color, var(--text-primary))",
}

export function CreatorDashboardClient({
  initialPerformer,
  initialData,
  initialNotificationPrefs,
  initialCampaignLandings = [],
}: CreatorDashboardClientProps) {
  const router = useRouter()
  const t = useTranslations("affiliatePortal")
  const { locale } = useLocale()
  const activeLocale = locale || "en"

  const [performer, setPerformer] = React.useState(initialPerformer)
  const [data, setData] = React.useState(initialData)
  const [tab, setTab] = React.useState<CreatorTab>("overview")
  const [loading, setLoading] = React.useState(false)

  // Period filters
  const [preset, setPreset] = React.useState<DatePresetValue>(
    initialData.range.preset || "30d"
  )
  const [from, setFrom] = React.useState(initialData.range.from || "")
  const [to, setTo] = React.useState(initialData.range.to || "")
  const [conversionType, setConversionType] = React.useState("all")
  const [selectedCodeId, setSelectedCodeId] = React.useState("all")

  // Copy states
  const [copiedCode, setCopiedCode] = React.useState<string | null>(null)
  const [copiedMessageCode, setCopiedMessageCode] = React.useState<string | null>(
    null
  )
  const [campaignLandings, setCampaignLandings] = React.useState<
    CreatorCampaignLandingSummary[]
  >(initialCampaignLandings)
  const [copiedCampaignSlug, setCopiedCampaignSlug] = React.useState<string | null>(
    null
  )
  const [campaignShareCode, setCampaignShareCode] = React.useState<string>(
    () =>
      initialData.codes.find((c) => c.isActive)?.code ||
      initialData.codes[0]?.code ||
      ""
  )

  // Payout modal
  const [payoutOpen, setPayoutOpen] = React.useState(false)
  const [payoutMethod, setPayoutMethod] = React.useState(
    initialPerformer.portalPayoutMethod || ""
  )
  const [payoutDetails, setPayoutDetails] = React.useState(
    initialPerformer.portalPayoutDetails || ""
  )
  const [payoutAmount, setPayoutAmount] = React.useState("")
  const [requestingPayout, setRequestingPayout] = React.useState(false)

  // Settings tab
  const [settingsMethod, setSettingsMethod] = React.useState(
    initialPerformer.portalPayoutMethod || ""
  )
  const [settingsDetails, setSettingsDetails] = React.useState(
    initialPerformer.portalPayoutDetails || ""
  )
  const [currentPassword, setCurrentPassword] = React.useState("")
  const [newPassword, setNewPassword] = React.useState("")
  const [savingSettings, setSavingSettings] = React.useState(false)
  const [notificationPrefs, setNotificationPrefs] =
    React.useState<CreatorNotificationPrefsState>(
      initialNotificationPrefs ?? {
        instantSale: true,
        milestones: true,
        monthlySummary: false,
      }
    )
  const [savingNotifications, setSavingNotifications] = React.useState(false)

  // Email change state
  const [newEmailInput, setNewEmailInput] = React.useState("")
  const [emailCurrentPassword, setEmailCurrentPassword] = React.useState("")
  const [savingEmail, setSavingEmail] = React.useState(false)
  const [cancellingEmail, setCancellingEmail] = React.useState(false)
  const [pendingEmailChange, setPendingEmailChange] = React.useState<{
    newEmail: string
    expiresAt: string
  } | null>(null)

  const periodLabels = React.useMemo<PeriodFilterLabels>(
    () => ({
      presets: {
        "7d": t("preset7d"),
        "30d": t("preset30d"),
        month: t("presetMonth"),
        quarter: t("presetQuarter"),
        year: t("presetYear"),
        "12m": t("preset12m"),
        all: t("presetAll"),
        custom: t("presetCustom"),
      },
      typePlaceholder: t("colType"),
      allTypes: t("filterAllTypes"),
      newSub: t("filterNewSub"),
      renewal: t("filterRenewal"),
      shop: t("filterShop"),
    }),
    [t]
  )

  const chartLabels = React.useMemo<ReferralChartLabels>(
    () => ({
      revenueTitle: t("chartRevenueTitle"),
      revenueLabel: t("chartRevenueLabel"),
      commissionLabel: t("chartCommissionLabel"),
      breakdownTitle: t("chartBreakdownTitle"),
      trafficTitle: t("chartTrafficTitle"),
      breakdownSub: t("chartBreakdownSub"),
      trafficSub: t("chartTrafficSub"),
      tabConversions: t("chartTabConversions"),
      tabClicks: t("chartTabClicks"),
      empty: t("chartEmpty"),
      clicksLegend: t("chartTabClicks"),
      newSubLegend: t("typeNewSub"),
      renewalLegend: t("typeRenewal"),
      shopLegend: t("typeShop"),
    }),
    [t]
  )

  const refreshDashboard = React.useCallback(
    async (
      nextPreset: DatePresetValue,
      nextFrom: string,
      nextTo: string,
      nextType: string,
      nextCodeId: string
    ) => {
      setLoading(true)
      try {
        const qs = new URLSearchParams({
          preset: nextPreset,
          conversionType: nextType,
        })
        if (nextPreset === "custom" && nextFrom) qs.set("from", nextFrom)
        if (nextPreset === "custom" && nextTo) qs.set("to", nextTo)
        if (nextCodeId !== "all") qs.set("codeId", nextCodeId)

        const res = await fetch(`/api/creator/dashboard?${qs.toString()}`)
        if (res.status === 401) {
          router.push("/creadoras/login")
          return
        }
        const json = await res.json()
        if (json?.performer) setPerformer(json.performer)
        if (json?.summary) setData(json)
        if (json?.notificationPrefs) {
          setNotificationPrefs({
            instantSale: Boolean(json.notificationPrefs.instantSale),
            milestones: Boolean(json.notificationPrefs.milestones),
            monthlySummary: Boolean(json.notificationPrefs.monthlySummary),
          })
        }
        if (Array.isArray(json?.activeCampaignLandings)) {
          setCampaignLandings(json.activeCampaignLandings)
        }
      } catch {
        toast.error(t("errMetricsFailed"))
      } finally {
        setLoading(false)
      }
    },
    [router, t]
  )

  React.useEffect(() => {
    if (preset === "custom" && !from) return
    refreshDashboard(preset, from, to, conversionType, selectedCodeId)
  }, [preset, from, to, conversionType, selectedCodeId, refreshDashboard])

  React.useEffect(() => {
    if (tab !== "settings") return
    let active = true
    fetch("/api/creator/settings/email-change")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json) return
        if (typeof json.currentEmail === "string" && json.currentEmail) {
          setPerformer((prev) => ({ ...prev, portalEmail: json.currentEmail }))
        }
        setPendingEmailChange(json.pending ?? null)
      })
      .catch(() => null)
    return () => {
      active = false
    }
  }, [tab])

  async function handleLogout() {
    await fetch("/api/creator/auth/logout", { method: "POST" }).catch(() => null)
    router.push("/creadoras/login")
    router.refresh()
  }

  function copyReferralLink(code: string) {
    const url = `${window.location.origin}/?ref=${encodeURIComponent(code)}`
    navigator.clipboard
      .writeText(url)
      .then(() => {
        setCopiedCode(code)
        toast.success(t("toastLinkCopied", { code }))
        setTimeout(() => setCopiedCode(null), 2000)
      })
      .catch(() => toast.error(t("toastCopyFailed")))
  }

  function copyShareMessage(code: string, discountPercent: number) {
    const url = `${window.location.origin}/?ref=${encodeURIComponent(code)}`
    const message =
      discountPercent > 0
        ? t("shareMessageWithDiscount", {
            discount: discountPercent,
            code,
            url,
          })
        : t("shareMessageNoDiscount", { url })
    navigator.clipboard
      .writeText(message)
      .then(() => {
        setCopiedMessageCode(code)
        toast.success(t("toastMessageCopied"))
        setTimeout(() => setCopiedMessageCode(null), 2000)
      })
      .catch(() => toast.error(t("toastCopyFailed")))
  }

  function copyCampaignLandingLink(slug: string, code: string) {
    if (!code) return
    const url = `${window.location.origin}/oferta/${encodeURIComponent(slug)}?ref=${encodeURIComponent(code)}`
    navigator.clipboard
      .writeText(url)
      .then(() => {
        setCopiedCampaignSlug(slug)
        toast.success(t("toastCampaignLinkCopied", { code }))
        setTimeout(() => setCopiedCampaignSlug(null), 2000)
      })
      .catch(() => toast.error(t("toastCopyFailed")))
  }

  function openPayoutModal() {
    setPayoutAmount(data.wallet.availableBalance.toFixed(2))
    setPayoutMethod(performer.portalPayoutMethod || "")
    setPayoutDetails(performer.portalPayoutDetails || "")
    setPayoutOpen(true)
  }

  async function submitPayoutRequest(e: React.FormEvent) {
    e.preventDefault()
    const numAmount = Number(payoutAmount)
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      toast.error(t("errValidAmount"))
      return
    }
    setRequestingPayout(true)
    try {
      const res = await fetch("/api/creator/payouts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: numAmount,
          paymentMethod: payoutMethod.trim(),
          paymentDetails: payoutDetails.trim(),
        }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(json?.error || t("errValidAmount"))
      }

      toast.success(t("toastPayoutRequested"))
      setPayoutOpen(false)
      setSettingsMethod(payoutMethod.trim())
      setSettingsDetails(payoutDetails.trim())
      await refreshDashboard(preset, from, to, conversionType, selectedCodeId)
      setTab("payouts")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("errValidAmount"))
    } finally {
      setRequestingPayout(false)
    }
  }

  async function savePayoutSettings(e: React.FormEvent) {
    e.preventDefault()
    setSavingSettings(true)
    try {
      const res = await fetch("/api/creator/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          portalPayoutMethod: settingsMethod.trim() || null,
          portalPayoutDetails: settingsDetails.trim() || null,
        }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || t("errActivateFailed"))
      setPerformer((prev) => ({
        ...prev,
        portalPayoutMethod: json.portalPayoutMethod ?? null,
        portalPayoutDetails: json.portalPayoutDetails ?? null,
      }))
      toast.success(t("toastPayoutSaved"))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("errActivateFailed"))
    } finally {
      setSavingSettings(false)
    }
  }

  async function saveNotificationPrefs(e: React.FormEvent) {
    e.preventDefault()
    setSavingNotifications(true)
    try {
      const res = await fetch("/api/creator/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationPrefs }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || t("errNotificationsFailed"))
      if (json?.notificationPrefs) {
        setNotificationPrefs({
          instantSale: Boolean(json.notificationPrefs.instantSale),
          milestones: Boolean(json.notificationPrefs.milestones),
          monthlySummary: Boolean(json.notificationPrefs.monthlySummary),
        })
      }
      toast.success(t("toastNotificationsSaved"))
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t("errNotificationsFailed")
      )
    } finally {
      setSavingNotifications(false)
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault()
    if (newPassword.length < 8) {
      toast.error(t("errShortPassword"))
      return
    }
    setSavingSettings(true)
    try {
      const res = await fetch("/api/creator/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || t("errActivateFailed"))
      setCurrentPassword("")
      setNewPassword("")
      toast.success(t("toastPasswordUpdated"))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("errActivateFailed"))
    } finally {
      setSavingSettings(false)
    }
  }

  async function requestEmailChange(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = newEmailInput.trim().toLowerCase()
    if (!trimmed || !emailCurrentPassword) return
    setSavingEmail(true)
    try {
      const res = await fetch("/api/creator/settings/email-change", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          newEmail: trimmed,
          currentPassword: emailCurrentPassword,
        }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(json?.error || t("errEmailChangeFailed"))
      }
      setPendingEmailChange(json?.pending ?? null)
      setNewEmailInput("")
      setEmailCurrentPassword("")
      toast.success(t("toastEmailChangeSent", { email: trimmed }))
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t("errEmailChangeFailed")
      )
    } finally {
      setSavingEmail(false)
    }
  }

  async function cancelPendingEmail() {
    setCancellingEmail(true)
    try {
      const res = await fetch("/api/creator/settings/email-change", {
        method: "DELETE",
      })
      if (!res.ok) {
        throw new Error(t("errEmailChangeFailed"))
      }
      setPendingEmailChange(null)
      toast.success(t("toastEmailChangeCancelled"))
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t("errEmailChangeFailed")
      )
    } finally {
      setCancellingEmail(false)
    }
  }

  const navItems: { id: CreatorTab; label: string }[] = [
    { id: "overview", label: t("navOverview") },
    { id: "conversions", label: t("navActivity") },
    { id: "payouts", label: t("navPayouts") },
    { id: "settings", label: t("navSettings") },
  ]

  const minPayout = data.wallet.minPayoutAmount
  const thresholdProgress =
    minPayout > 0
      ? Math.min(100, Math.round((data.wallet.availableBalance / minPayout) * 100))
      : 100

  function getPayoutStatusMeta(status: PayoutRow["status"]) {
    switch (status) {
      case "REQUESTED":
        return { label: t("statusRequested"), color: "#d97706" }
      case "APPROVED":
        return { label: t("statusApproved"), color: "#0284c7" }
      case "PAID":
        return { label: t("statusPaid"), color: "#16a34a" }
      case "REJECTED":
        return { label: t("statusRejected"), color: "#dc2626" }
    }
  }

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{
        backgroundColor: "var(--global-bg)",
        color: "var(--text-primary)",
      }}
    >
      {/* Top 3-zone header matching Bukkakery main navigation */}
      <header
        className="sticky top-0 z-30"
        style={{
          backgroundColor: "var(--global-bg)",
          borderBottom: "1px solid var(--border-color)",
        }}
      >
        <div className="mx-auto max-w-[1400px] px-4 sm:px-6 md:px-8 h-16 flex items-center justify-between gap-4">
          {/* Zone 1: Brand + Portal Kicker */}
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/"
              className="font-[900] tracking-tight text-lg sm:text-xl whitespace-nowrap shrink-0"
              style={{ color: "var(--text-primary)" }}
            >
              BUKKAKERY
            </Link>
            <span
              className="select-none opacity-40"
              style={{ color: "var(--text-muted)" }}
            >
              /
            </span>
            <span
              className="text-[11px] font-bold uppercase tracking-[0.16em] whitespace-nowrap truncate"
              style={{ color: "var(--accent-color, var(--brand-color))" }}
            >
              {performer.accountType === "partner"
                ? t("partnerPortal")
                : t("creatorPortal")}
            </span>
          </div>

          {/* Zone 2: Clean underline navigation tabs */}
          <nav className="hidden md:flex items-center gap-6 h-full">
            {navItems.map((item) => {
              const active = tab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className="h-full flex items-center text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap"
                  style={{
                    color: active
                      ? "var(--accent-color, var(--text-primary))"
                      : "var(--text-muted)",
                    borderBottom: active
                      ? "2px solid var(--accent-color, var(--brand-color))"
                      : "2px solid transparent",
                  }}
                >
                  {item.label}
                </button>
              )
            })}
          </nav>

          {/* Zone 3: Language Switcher + Account + Sign Out */}
          <div className="flex items-center gap-3 shrink-0">
            <LocaleSwitcher />

            <div
              className="flex items-center gap-2.5 min-w-0 pl-3 border-l"
              style={{ borderColor: "var(--border-color)" }}
            >
              <Avatar
                className="size-8 rounded-none border"
                style={{ borderColor: "var(--border-color)" }}
              >
                <AvatarImage
                  src={performer.profileImage || undefined}
                  alt={performer.name}
                  referrerPolicy="no-referrer"
                  className="object-cover"
                />
                <AvatarFallback
                  className="rounded-none text-xs font-bold"
                  style={{
                    backgroundColor: "var(--btn-primary-bg, #35b1a4)",
                    color: "var(--btn-primary-text, #FFFFFF)",
                  }}
                >
                  {performer.name.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="hidden lg:block text-right leading-tight">
                <p
                  className="text-xs font-bold truncate max-w-[140px]"
                  style={{ color: "var(--text-primary)" }}
                >
                  {performer.name}
                </p>
                <p
                  className="text-[11px] truncate max-w-[140px]"
                  style={{ color: "var(--text-muted)" }}
                >
                  {performer.portalEmail}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="h-9 px-3 border text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 hover:opacity-80 transition-opacity cursor-pointer whitespace-nowrap"
              style={{
                borderColor: "var(--border-color)",
                backgroundColor: "var(--surface-bg)",
                color: "var(--text-primary)",
              }}
              title={t("signOut")}
            >
              <LogOut className="size-3.5" />
              <span className="hidden sm:inline">{t("signOut")}</span>
            </button>
          </div>
        </div>

        {/* Mobile sub-nav */}
        <div
          className="md:hidden border-t px-4 flex gap-5 overflow-x-auto"
          style={{ borderColor: "var(--border-color)" }}
        >
          {navItems.map((item) => {
            const active = tab === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className="py-3 text-xs font-bold uppercase tracking-wider whitespace-nowrap transition-colors cursor-pointer"
                style={{
                  color: active
                    ? "var(--accent-color, var(--text-primary))"
                    : "var(--text-muted)",
                  borderBottom: active
                    ? "2px solid var(--accent-color, var(--brand-color))"
                    : "2px solid transparent",
                }}
              >
                {item.label}
              </button>
            )
          })}
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-[1400px] px-4 sm:px-6 md:px-8 py-6 sm:py-8 space-y-6">
        {/* Wallet & Payout Threshold Hero Strip */}
        <section className="border p-5 sm:p-6" style={surfaceStyle}>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-3">
              <div
                className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em]"
                style={{ color: "var(--accent-color, var(--brand-color))" }}
              >
                <Wallet className="size-3.5" />
                {t("availableBalanceLabel")}
              </div>

              <div className="flex items-baseline gap-5 flex-wrap">
                <span
                  className="text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums"
                  style={{ color: "var(--text-primary)" }}
                >
                  {formatEuro(data.wallet.availableBalance)}
                </span>

                <div
                  className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs tabular-nums"
                  style={{ color: "var(--text-muted)" }}
                >
                  <span>
                    {t("lifetimeEarned")}{" "}
                    <strong style={{ color: "var(--text-primary)" }}>
                      {formatEuro(data.wallet.lifetimeCommission)}
                    </strong>
                  </span>
                  {(data.wallet.warrantyHoldDays ?? 0) > 0 && (
                    <span>
                      {t("inWarrantyLabel", {
                        days: data.wallet.warrantyHoldDays,
                      })}{" "}
                      <strong className="text-sky-600">
                        {formatEuro(data.wallet.inWarrantyBalance ?? 0)}
                      </strong>
                    </span>
                  )}
                  <span>
                    {t("inReviewApproved")}{" "}
                    <strong className="text-amber-600">
                      {formatEuro(
                        data.wallet.requestedAmount + data.wallet.approvedAmount
                      )}
                    </strong>
                  </span>
                  <span>
                    {t("alreadyPaid")}{" "}
                    <strong className="text-emerald-600">
                      {formatEuro(data.wallet.paidAmount)}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="pt-1 max-w-md space-y-1.5">
                <div
                  className="flex items-center justify-between text-xs tabular-nums"
                  style={{ color: "var(--text-muted)" }}
                >
                  <span>
                    {t("minPayoutProgress", { amount: formatEuro(minPayout) })}
                  </span>
                  <span
                    className="font-semibold"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {thresholdProgress}%
                  </span>
                </div>
                <div
                  className="h-1.5 w-full overflow-hidden"
                  style={{ backgroundColor: "var(--border-color)" }}
                >
                  <div
                    className="h-full transition-all duration-300"
                    style={{
                      width: `${thresholdProgress}%`,
                      backgroundColor: "var(--btn-primary-bg, #35b1a4)",
                    }}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:items-end gap-2.5 shrink-0">
              <button
                type="button"
                disabled={
                  !data.wallet.canRequestPayout || data.wallet.availableBalance <= 0
                }
                onClick={openPayoutModal}
                className="btn-primary uppercase tracking-wider flex items-center justify-center gap-2 px-6 py-3 text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Send className="size-3.5" />
                {t("requestPayout")}
              </button>
              <p
                className="text-xs flex items-center gap-1.5"
                style={{ color: "var(--text-muted)" }}
              >
                <Clock
                  className="size-3.5 shrink-0"
                  style={{ color: "var(--btn-primary-bg, #35b1a4)" }}
                />
                {t("payoutSlaNote")}
              </p>
            </div>
          </div>
        </section>

        {tab === "overview" && (
          <>
            {/* Active Referral Links Strip */}
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h2
                  className="text-xs font-bold uppercase tracking-[0.16em]"
                  style={{ color: "var(--text-primary)" }}
                >
                  {t("yourCodesTitle")}
                </h2>
                {data.codes.length > 1 && (
                  <Select value={selectedCodeId} onValueChange={setSelectedCodeId}>
                    <SelectTrigger
                      className="h-8 w-[190px] rounded-none text-xs"
                      style={inputStyle}
                    >
                      <SelectValue placeholder={t("allCodesFilter")} />
                    </SelectTrigger>
                    <SelectContent className="rounded-none" style={surfaceStyle}>
                      <SelectItem value="all">{t("allCodesFilter")}</SelectItem>
                      {data.codes.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.code}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>

              {data.codes.length === 0 ? (
                <div
                  className="border p-6 text-sm"
                  style={{
                    ...surfaceStyle,
                    color: "var(--text-muted)",
                  }}
                >
                  {t("noCodesEmpty")}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {data.codes.map((c) => (
                    <div
                      key={c.id}
                      className="border p-4 flex flex-col justify-between gap-4"
                      style={surfaceStyle}
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2.5">
                              <span
                                className="font-mono text-base font-extrabold tracking-wide"
                                style={{ color: "var(--text-primary)" }}
                              >
                                {c.code}
                              </span>
                              <span
                                className="text-[11px] font-bold uppercase tracking-wider"
                                style={{
                                  color: c.isActive
                                    ? "var(--success-color, #16A34A)"
                                    : "var(--text-muted)",
                                }}
                              >
                                {c.isActive ? t("codeActive") : t("codePaused")}
                              </span>
                            </div>
                            <p
                              className="text-xs mt-1.5"
                              style={{ color: "var(--text-muted)" }}
                            >
                              {t("fanDiscount")}{" "}
                              <strong style={{ color: "var(--text-primary)" }}>
                                {c.discountPercent}%
                              </strong>{" "}
                              · {t("yourCommission")}{" "}
                              <strong
                                style={{
                                  color: "var(--accent-color, #FA4860)",
                                }}
                              >
                                {c.commissionTiers?.enabled
                                  ? formatCommissionTiersCompact(c.commissionTiers)
                                  : `${c.commissionPercent}%`}
                              </strong>
                            </p>
                            {c.commissionTiers?.enabled && (
                              <p
                                className="text-[11px] mt-0.5 tabular-nums"
                                style={{ color: "var(--text-muted)" }}
                              >
                                {t("tieredCommissionHint", {
                                  m1: c.commissionTiers.month1Percent,
                                  m2: c.commissionTiers.months2To6Percent,
                                  m7: c.commissionTiers.months7To12Percent,
                                  m13: c.commissionTiers.month13PlusPercent,
                                  shop: c.commissionPercent,
                                })}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => copyReferralLink(c.code)}
                            className="h-8 px-3 border text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 hover:opacity-80 transition-opacity cursor-pointer"
                            style={{
                              borderColor: "var(--border-color)",
                              backgroundColor: "var(--form-input-bg)",
                              color: "var(--text-primary)",
                            }}
                          >
                            {copiedCode === c.code ? (
                              <Check className="size-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="size-3.5 opacity-70" />
                            )}
                            {t("copyLink")}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              copyShareMessage(c.code, c.discountPercent)
                            }
                            className="h-8 px-3 border text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 hover:opacity-80 transition-opacity cursor-pointer"
                            style={{
                              borderColor: "var(--border-color)",
                              backgroundColor: "var(--form-input-bg)",
                              color: "var(--text-primary)",
                            }}
                          >
                            {copiedMessageCode === c.code ? (
                              <Check className="size-3.5 text-emerald-600" />
                            ) : (
                              <Share2
                                className="size-3.5"
                                style={{ color: "var(--btn-primary-bg, #35b1a4)" }}
                              />
                            )}
                            {t("copyMessage")}
                          </button>
                        </div>
                      </div>

                      <div
                        className="flex items-center justify-between gap-2 text-[11px] pt-3 border-t"
                        style={{
                          borderColor: "var(--border-color)",
                          color: "var(--text-muted)",
                        }}
                      >
                        <span className="tabular-nums">
                          {t("usesCount", { count: c.usedCount })} ·{" "}
                          {formatEuro(c.totalRevenue)}
                        </span>
                        <span className="truncate">
                          {c.continueRecurringOnDisable
                            ? t("keepsRenewals")
                            : t("renewalsWhileActive")}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Active Launch Campaign Landings for 1-Click Referral Sharing */}
            {campaignLandings.length > 0 && data.codes.length > 0 && (() => {
              const activeCodeList = data.codes.filter((c) => c.isActive)
              const selectableCodes =
                activeCodeList.length > 0 ? activeCodeList : data.codes
              const activeShareCode =
                selectableCodes.find((c) => c.code === campaignShareCode)?.code ||
                selectableCodes[0]?.code ||
                ""

              return (
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2
                        className="text-xs font-bold uppercase tracking-[0.16em]"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {t("activeCampaignsTitle")}
                      </h2>
                      <p
                        className="text-xs mt-0.5"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {t("activeCampaignsDesc")}
                      </p>
                    </div>
                    {selectableCodes.length > 1 && (
                      <Select
                        value={activeShareCode}
                        onValueChange={setCampaignShareCode}
                      >
                        <SelectTrigger
                          className="h-8 w-[190px] rounded-none text-xs font-mono"
                          style={inputStyle}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="rounded-none" style={surfaceStyle}>
                          {selectableCodes.map((c) => (
                            <SelectItem key={c.id} value={c.code} className="font-mono">
                              {c.code}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>

                  <div
                    className="border divide-y"
                    style={{
                      ...surfaceStyle,
                      borderColor: "var(--border-color)",
                    }}
                  >
                    {campaignLandings.map((landing) => {
                      const expiryStr = landing.expiresAt
                        ? new Date(landing.expiresAt).toLocaleDateString(activeLocale, {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })
                        : null
                      const fullPath = `/oferta/${landing.slug}?ref=${encodeURIComponent(activeShareCode)}`

                      return (
                        <div
                          key={landing.id}
                          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                        >
                          <div className="min-w-0 space-y-1">
                            <div
                              className="text-sm font-bold truncate"
                              style={{ color: "var(--text-primary)" }}
                            >
                              {landing.title}
                            </div>
                            <div
                              className="text-xs flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums"
                              style={{ color: "var(--text-muted)" }}
                            >
                              <span className="font-mono">{fullPath}</span>
                              {landing.promoCode && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {t("campaignPromoLabel")}{" "}
                                    <strong
                                      className="font-mono"
                                      style={{ color: "var(--accent-color, #FA4860)" }}
                                    >
                                      {landing.promoCode}
                                    </strong>
                                  </span>
                                </>
                              )}
                              {expiryStr && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {t("campaignEndsLabel", { date: expiryStr })}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                copyCampaignLandingLink(landing.slug, activeShareCode)
                              }
                              className="h-9 px-3.5 border text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 hover:opacity-80 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
                              style={{
                                borderColor: "var(--border-color)",
                                backgroundColor: "var(--form-input-bg)",
                                color: "var(--text-primary)",
                              }}
                            >
                              {copiedCampaignSlug === landing.slug ? (
                                <Check className="size-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="size-3.5 opacity-70" />
                              )}
                              {t("copyCampaignLink")}
                            </button>
                            <a
                              href={fullPath}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={landing.title}
                              className="h-9 w-9 border inline-flex items-center justify-center hover:opacity-80 transition-opacity shrink-0"
                              style={{
                                borderColor: "var(--border-color)",
                                backgroundColor: "var(--form-input-bg)",
                                color: "var(--text-primary)",
                              }}
                            >
                              <ArrowUpRight className="size-4" />
                            </a>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </section>
              )
            })()}

            {/* Period Filters */}
            <PeriodFilterBar
              preset={preset}
              onPresetChange={setPreset}
              from={from}
              to={to}
              onFromChange={setFrom}
              onToChange={setTo}
              conversionType={conversionType}
              onConversionTypeChange={setConversionType}
              darkSurface
              labels={periodLabels}
            />

            {/* KPI Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard
                label={t("kpiCommission")}
                value={formatEuro(data.summary.commissionEarned)}
                sub={t("kpiConversionsSub", { count: data.summary.conversions })}
                icon={
                  <TrendingUp
                    className="size-4"
                    style={{ color: "var(--accent-color, #FA4860)" }}
                  />
                }
                loading={loading}
              />
              <KpiCard
                label={t("kpiRevenue")}
                value={formatEuro(data.summary.revenue)}
                sub={
                  data.summary.refundedCount > 0
                    ? t("kpiRefundsSub", { count: data.summary.refundedCount })
                    : t("kpiNetBaseSub")
                }
                icon={
                  <Wallet
                    className="size-4"
                    style={{ color: "var(--btn-primary-bg, #35b1a4)" }}
                  />
                }
                loading={loading}
              />
              <KpiCard
                label={t("kpiSubs")}
                value={`${data.summary.newSubCount} + ${data.summary.renewalCount}`}
                sub={t("kpiSubsSub", {
                  newCount: data.summary.newSubCount,
                  renewCount: data.summary.renewalCount,
                  shopCount: data.summary.shopCount,
                })}
                icon={<Repeat className="size-4 text-emerald-600" />}
                loading={loading}
              />
              <KpiCard
                label={t("kpiClicks")}
                value={data.summary.clicks.toLocaleString(activeLocale)}
                sub={t("kpiConversionRate", {
                  rate: data.summary.conversionRate.toFixed(1),
                })}
                icon={
                  <MousePointerClick
                    className="size-4"
                    style={{ color: "var(--text-muted)" }}
                  />
                }
                loading={loading}
              />
            </div>

            {/* Charts */}
            <ReferralAnalyticsCharts
              series={data.series}
              rangeLabel={data.range.label}
              darkSurface
              labels={chartLabels}
            />

            {/* Recent Anonymized Conversions Preview */}
            <section className="border" style={surfaceStyle}>
              <div
                className="p-5 border-b flex flex-wrap items-center justify-between gap-3"
                style={{ borderColor: "var(--border-color)" }}
              >
                <div>
                  <h3
                    className="text-sm font-bold uppercase tracking-wider"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {t("recentActivityTitle")}
                  </h3>
                  <p
                    className="text-xs mt-1"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {t("recentActivityDesc")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab("conversions")}
                  className="text-xs font-bold uppercase tracking-wider hover:underline inline-flex items-center gap-1 cursor-pointer"
                  style={{ color: "var(--accent-color, var(--link-color))" }}
                >
                  {t("viewAll")}
                  <ArrowUpRight className="size-3.5" />
                </button>
              </div>
              <ConversionsTable
                rows={data.conversions.slice(0, 8)}
                locale={activeLocale}
                t={t}
              />
            </section>
          </>
        )}

        {tab === "conversions" && (
          <div className="space-y-4">
            <PeriodFilterBar
              preset={preset}
              onPresetChange={setPreset}
              from={from}
              to={to}
              onFromChange={setFrom}
              onToChange={setTo}
              conversionType={conversionType}
              onConversionTypeChange={setConversionType}
              darkSurface
              labels={periodLabels}
            />

            <section className="border" style={surfaceStyle}>
              <div
                className="p-5 border-b"
                style={{ borderColor: "var(--border-color)" }}
              >
                <h3
                  className="text-sm font-bold uppercase tracking-wider"
                  style={{ color: "var(--text-primary)" }}
                >
                  {t("fullHistoryTitle", { count: data.conversions.length })}
                </h3>
                <p
                  className="text-xs mt-1"
                  style={{ color: "var(--text-muted)" }}
                >
                  {t("fullHistoryDesc")}
                </p>
              </div>
              <ConversionsTable
                rows={data.conversions}
                locale={activeLocale}
                t={t}
              />
            </section>
          </div>
        )}

        {tab === "payouts" && (
          <section className="border" style={surfaceStyle}>
            <div
              className="p-5 border-b flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
              style={{ borderColor: "var(--border-color)" }}
            >
              <div>
                <h3
                  className="text-sm font-bold uppercase tracking-wider"
                  style={{ color: "var(--text-primary)" }}
                >
                  {t("payoutHistoryTitle")}
                </h3>
                <p
                  className="text-xs mt-1"
                  style={{ color: "var(--text-muted)" }}
                >
                  {t("payoutHistoryDesc", { min: formatEuro(minPayout) })}
                </p>
              </div>
              <button
                type="button"
                disabled={
                  !data.wallet.canRequestPayout || data.wallet.availableBalance <= 0
                }
                onClick={openPayoutModal}
                className="btn-primary uppercase tracking-wider inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
              >
                <Send className="size-3.5" />
                {t("requestPayout")}
              </button>
            </div>

            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow
                    className="hover:bg-transparent"
                    style={{ borderColor: "var(--border-color)" }}
                  >
                    <TableHead
                      className="text-[11px] font-bold uppercase tracking-wider"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {t("colRequested")}
                    </TableHead>
                    <TableHead
                      className="text-[11px] font-bold uppercase tracking-wider"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {t("colMethod")}
                    </TableHead>
                    <TableHead
                      className="text-[11px] font-bold uppercase tracking-wider"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {t("colStatus")}
                    </TableHead>
                    <TableHead
                      className="text-[11px] font-bold uppercase tracking-wider"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {t("colReference")}
                    </TableHead>
                    <TableHead
                      className="text-right text-[11px] font-bold uppercase tracking-wider"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {t("colAmount")}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.payouts.length === 0 ? (
                    <TableRow style={{ borderColor: "var(--border-color)" }}>
                      <TableCell
                        colSpan={5}
                        className="text-center py-12 text-sm"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {t("emptyPayouts")}
                      </TableCell>
                    </TableRow>
                  ) : (
                    data.payouts.map((p) => {
                      const meta = getPayoutStatusMeta(p.status)
                      return (
                        <TableRow
                          key={p.id}
                          style={{ borderColor: "var(--border-color)" }}
                        >
                          <TableCell className="text-xs tabular-nums">
                            <div style={{ color: "var(--text-primary)" }}>
                              {new Date(p.requestedAt).toLocaleDateString(
                                activeLocale
                              )}
                            </div>
                            {p.paidAt && (
                              <div className="text-[11px] text-emerald-600 mt-0.5">
                                {t("paidOn", {
                                  date: new Date(p.paidAt).toLocaleDateString(
                                    activeLocale
                                  ),
                                })}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="text-xs">
                            <div
                              className="font-semibold"
                              style={{ color: "var(--text-primary)" }}
                            >
                              {p.paymentMethod || "—"}
                            </div>
                            {p.paymentDetails && (
                              <div
                                className="text-[11px] truncate max-w-[240px]"
                                style={{ color: "var(--text-muted)" }}
                              >
                                {p.paymentDetails}
                              </div>
                            )}
                          </TableCell>
                          <TableCell>
                            <span
                              className="text-xs font-bold uppercase tracking-wider"
                              style={{ color: meta.color }}
                            >
                              {meta.label}
                            </span>
                          </TableCell>
                          <TableCell
                            className="text-xs"
                            style={{ color: "var(--text-muted)" }}
                          >
                            {p.reference ? (
                              <span
                                className="font-mono"
                                style={{ color: "var(--text-primary)" }}
                              >
                                {p.reference}
                              </span>
                            ) : p.rejectionReason ? (
                              <span className="text-rose-600">
                                {p.rejectionReason}
                              </span>
                            ) : (
                              "—"
                            )}
                          </TableCell>
                          <TableCell
                            className="text-right font-bold tabular-nums"
                            style={{ color: "var(--text-primary)" }}
                          >
                            {formatEuro(p.amount)}
                          </TableCell>
                        </TableRow>
                      )
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </section>
        )}

        {tab === "settings" && (
          <div className="space-y-6">
            <section className="border p-6 space-y-5" style={surfaceStyle}>
              <div>
                <h3
                  className="text-sm font-bold uppercase tracking-wider"
                  style={{ color: "var(--text-primary)" }}
                >
                  {t("settingsPayoutTitle")}
                </h3>
                <p
                  className="text-xs mt-1"
                  style={{ color: "var(--text-muted)" }}
                >
                  {t("settingsPayoutDesc")}
                </p>
              </div>

              <form onSubmit={savePayoutSettings} className="space-y-4">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label
                      className="block text-xs font-bold uppercase tracking-wider"
                      style={labelStyle}
                    >
                      {t("preferredMethodLabel")}
                    </label>
                    <Input
                      value={settingsMethod}
                      onChange={(e) => setSettingsMethod(e.target.value)}
                      placeholder={t("preferredMethodPlaceholder")}
                      className="rounded-none h-11"
                      style={inputStyle}
                    />
                  </div>
                  <div className="space-y-2">
                    <label
                      className="block text-xs font-bold uppercase tracking-wider"
                      style={labelStyle}
                    >
                      {t("payoutDetailsLabel")}
                    </label>
                    <Textarea
                      rows={3}
                      value={settingsDetails}
                      onChange={(e) => setSettingsDetails(e.target.value)}
                      placeholder={t("payoutDetailsPlaceholder")}
                      className="rounded-none"
                      style={inputStyle}
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="btn-primary uppercase tracking-wider inline-flex items-center justify-center gap-2 px-6 py-3 text-xs font-bold disabled:opacity-50"
                >
                  {savingSettings && <Loader2 className="size-4 animate-spin" />}
                  {t("savePayoutBtn")}
                </button>
              </form>
            </section>

            <section className="border p-6 space-y-5" style={surfaceStyle}>
              <div>
                <h3
                  className="text-sm font-bold uppercase tracking-wider flex items-center gap-2"
                  style={{ color: "var(--text-primary)" }}
                >
                  <Bell
                    className="size-4"
                    style={{ color: "var(--accent-color, #FA4860)" }}
                  />
                  {t("settingsNotificationsTitle")}
                </h3>
                <p
                  className="text-xs mt-1 leading-relaxed"
                  style={{ color: "var(--text-muted)" }}
                >
                  {t("settingsNotificationsDesc")}
                </p>
              </div>

              <form onSubmit={saveNotificationPrefs} className="space-y-4">
                <div
                  className="divide-y border"
                  style={{ borderColor: "var(--border-color)" }}
                >
                  <div className="p-4 flex items-center justify-between gap-4">
                    <div className="space-y-0.5 min-w-0">
                      <div
                        className="text-xs font-bold uppercase tracking-wider"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {t("notifInstantSaleTitle")}
                      </div>
                      <p
                        className="text-xs leading-relaxed"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {t("notifInstantSaleDesc")}
                      </p>
                    </div>
                    <Switch
                      checked={notificationPrefs.instantSale}
                      onCheckedChange={(checked) =>
                        setNotificationPrefs((prev) => ({
                          ...prev,
                          instantSale: Boolean(checked),
                        }))
                      }
                      aria-label={t("notifInstantSaleTitle")}
                    />
                  </div>

                  <div className="p-4 flex items-center justify-between gap-4">
                    <div className="space-y-0.5 min-w-0">
                      <div
                        className="text-xs font-bold uppercase tracking-wider"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {t("notifMilestonesTitle")}
                      </div>
                      <p
                        className="text-xs leading-relaxed"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {t("notifMilestonesDesc")}
                      </p>
                    </div>
                    <Switch
                      checked={notificationPrefs.milestones}
                      onCheckedChange={(checked) =>
                        setNotificationPrefs((prev) => ({
                          ...prev,
                          milestones: Boolean(checked),
                        }))
                      }
                      aria-label={t("notifMilestonesTitle")}
                    />
                  </div>

                  <div className="p-4 flex items-center justify-between gap-4">
                    <div className="space-y-0.5 min-w-0">
                      <div
                        className="text-xs font-bold uppercase tracking-wider"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {t("notifMonthlySummaryTitle")}
                      </div>
                      <p
                        className="text-xs leading-relaxed"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {t("notifMonthlySummaryDesc")}
                      </p>
                    </div>
                    <Switch
                      checked={notificationPrefs.monthlySummary}
                      onCheckedChange={(checked) =>
                        setNotificationPrefs((prev) => ({
                          ...prev,
                          monthlySummary: Boolean(checked),
                        }))
                      }
                      aria-label={t("notifMonthlySummaryTitle")}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={savingNotifications}
                  className="btn-primary uppercase tracking-wider inline-flex items-center justify-center gap-2 px-6 py-3 text-xs font-bold disabled:opacity-50"
                >
                  {savingNotifications && (
                    <Loader2 className="size-4 animate-spin" />
                  )}
                  {t("saveNotificationsBtn")}
                </button>
              </form>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="border p-6 space-y-5" style={surfaceStyle}>
                <div>
                  <h3
                    className="text-sm font-bold uppercase tracking-wider flex items-center gap-2"
                    style={{ color: "var(--text-primary)" }}
                  >
                    <Mail
                      className="size-4"
                      style={{ color: "var(--accent-color, #FA4860)" }}
                    />
                    {t("settingsEmailTitle")}
                  </h3>
                  <p
                    className="text-xs mt-1 leading-relaxed"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {t("settingsEmailDesc")}
                  </p>
                </div>

                <div
                  className="border px-3.5 py-2.5 flex items-center justify-between gap-3"
                  style={{
                    borderColor: "var(--border-color)",
                    backgroundColor: "var(--form-input-bg)",
                  }}
                >
                  <div className="min-w-0">
                    <div
                      className="text-[10px] font-bold uppercase tracking-wider"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {t("currentEmailLabel")}
                    </div>
                    <div
                      className="text-xs font-semibold truncate mt-0.5"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {performer.portalEmail}
                    </div>
                  </div>
                </div>

                {pendingEmailChange && (
                  <div
                    className="border p-3.5 space-y-2.5"
                    style={{
                      borderColor: "rgba(217, 119, 6, 0.45)",
                      backgroundColor: "rgba(217, 119, 6, 0.08)",
                    }}
                  >
                    <div className="space-y-1 min-w-0">
                      <p
                        className="text-[11px] font-bold uppercase tracking-wider"
                        style={{ color: "#d97706" }}
                      >
                        {t("pendingEmailTitle")}
                      </p>
                      <p
                        className="text-xs leading-relaxed break-words"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {t("pendingEmailDesc", {
                          email: pendingEmailChange.newEmail,
                        })}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={cancelPendingEmail}
                      disabled={cancellingEmail}
                      className="text-[11px] font-bold uppercase tracking-wider underline hover:opacity-80 cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {cancellingEmail && (
                        <Loader2 className="size-3 animate-spin" />
                      )}
                      {t("cancelEmailChangeBtn")}
                    </button>
                  </div>
                )}

                <form onSubmit={requestEmailChange} className="space-y-4">
                  <div className="space-y-2">
                    <label
                      className="block text-xs font-bold uppercase tracking-wider"
                      style={labelStyle}
                    >
                      {t("newEmailLabel")}
                    </label>
                    <Input
                      type="email"
                      autoComplete="email"
                      value={newEmailInput}
                      onChange={(e) => setNewEmailInput(e.target.value)}
                      placeholder={t("newEmailPlaceholder")}
                      className="rounded-none h-11"
                      style={inputStyle}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <label
                      className="block text-xs font-bold uppercase tracking-wider"
                      style={labelStyle}
                    >
                      {t("currentPasswordLabel")}
                    </label>
                    <Input
                      type="password"
                      autoComplete="current-password"
                      value={emailCurrentPassword}
                      onChange={(e) => setEmailCurrentPassword(e.target.value)}
                      className="rounded-none h-11"
                      style={inputStyle}
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingEmail}
                    className="px-6 py-3 border text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2 hover:opacity-80 transition-opacity cursor-pointer disabled:opacity-50"
                    style={{
                      borderColor: "var(--border-color)",
                      backgroundColor: "var(--form-input-bg)",
                      color: "var(--text-primary)",
                    }}
                  >
                    {savingEmail && <Loader2 className="size-4 animate-spin" />}
                    {t("requestEmailChangeBtn")}
                  </button>
                </form>
              </section>

              <section className="border p-6 space-y-5" style={surfaceStyle}>
                <div>
                  <h3
                    className="text-sm font-bold uppercase tracking-wider flex items-center gap-2"
                    style={{ color: "var(--text-primary)" }}
                  >
                    <KeyRound
                      className="size-4"
                      style={{ color: "var(--accent-color, #FA4860)" }}
                    />
                    {t("settingsSecurityTitle")}
                  </h3>
                  <p
                    className="text-xs mt-1 leading-relaxed"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {t("settingsSecurityDesc")}
                  </p>
                </div>

                <form onSubmit={changePassword} className="space-y-4">
                  <div className="space-y-2">
                    <label
                      className="block text-xs font-bold uppercase tracking-wider"
                      style={labelStyle}
                    >
                      {t("currentPasswordLabel")}
                    </label>
                    <Input
                      type="password"
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="rounded-none h-11"
                      style={inputStyle}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <label
                      className="block text-xs font-bold uppercase tracking-wider"
                      style={labelStyle}
                    >
                      {t("newPasswordLabel")}
                    </label>
                    <Input
                      type="password"
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder={t("newPasswordPlaceholder")}
                      className="rounded-none h-11"
                      style={inputStyle}
                      required
                      minLength={8}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="px-6 py-3 border text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2 hover:opacity-80 transition-opacity cursor-pointer disabled:opacity-50"
                    style={{
                      borderColor: "var(--border-color)",
                      backgroundColor: "var(--form-input-bg)",
                      color: "var(--text-primary)",
                    }}
                  >
                    {savingSettings && (
                      <Loader2 className="size-4 animate-spin" />
                    )}
                    {t("updatePasswordBtn")}
                  </button>
                </form>
              </section>
            </div>
          </div>
        )}

        <footer
          className="pt-6 border-t flex flex-wrap items-center justify-between gap-2 text-xs"
          style={{
            borderColor: "var(--border-color)",
            color: "var(--text-muted)",
          }}
        >
          <span className="flex items-center gap-1.5">
            <ShieldCheck
              className="size-3.5"
              style={{ color: "var(--accent-color, #FA4860)" }}
            />
            {t("footerPrivacyNote")}
          </span>
          <span className="tabular-nums">
            {t("footerMinPayout", { amount: formatEuro(minPayout) })}
          </span>
        </footer>
      </main>

      {/* Payout Request Modal */}
      <Dialog open={payoutOpen} onOpenChange={setPayoutOpen}>
        <DialogContent
          className="rounded-none max-w-md"
          style={surfaceStyle}
        >
          <DialogHeader>
            <DialogTitle
              className="text-base font-bold uppercase tracking-wider"
              style={{ color: "var(--text-primary)" }}
            >
              {t("modalPayoutTitle")}
            </DialogTitle>
            <DialogDescription
              className="text-xs leading-relaxed"
              style={{ color: "var(--text-muted)" }}
            >
              {t("modalPayoutDesc", {
                balance: formatEuro(data.wallet.availableBalance),
              })}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitPayoutRequest} className="space-y-4 pt-2">
            <div className="space-y-2">
              <label
                className="block text-xs font-bold uppercase tracking-wider"
                style={labelStyle}
              >
                {t("modalAmountLabel")}
              </label>
              <Input
                type="number"
                step="0.01"
                min={minPayout}
                max={data.wallet.availableBalance}
                value={payoutAmount}
                onChange={(e) => setPayoutAmount(e.target.value)}
                className="rounded-none h-11 tabular-nums"
                style={inputStyle}
                required
              />
            </div>

            <div className="space-y-2">
              <label
                className="block text-xs font-bold uppercase tracking-wider"
                style={labelStyle}
              >
                {t("modalMethodLabel")}
              </label>
              <Input
                value={payoutMethod}
                onChange={(e) => setPayoutMethod(e.target.value)}
                placeholder={t("preferredMethodPlaceholder")}
                className="rounded-none h-11"
                style={inputStyle}
                required
              />
            </div>

            <div className="space-y-2">
              <label
                className="block text-xs font-bold uppercase tracking-wider"
                style={labelStyle}
              >
                {t("modalDetailsLabel")}
              </label>
              <Textarea
                rows={3}
                value={payoutDetails}
                onChange={(e) => setPayoutDetails(e.target.value)}
                placeholder={t("modalDetailsPlaceholder")}
                className="rounded-none"
                style={inputStyle}
                required
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayoutOpen(false)}
                className="px-4 py-2.5 border text-xs font-bold uppercase tracking-wider hover:opacity-80 transition-opacity cursor-pointer"
                style={{
                  borderColor: "var(--border-color)",
                  backgroundColor: "var(--form-input-bg)",
                  color: "var(--text-primary)",
                }}
              >
                {t("cancelBtn")}
              </button>
              <button
                type="submit"
                disabled={requestingPayout}
                className="btn-primary px-5 py-2.5 text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {requestingPayout && (
                  <Loader2 className="size-3.5 animate-spin" />
                )}
                {t("confirmRequestBtn")}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function KpiCard({
  label,
  value,
  sub,
  icon,
  loading,
}: {
  label: string
  value: string
  sub: string
  icon: React.ReactNode
  loading?: boolean
}) {
  return (
    <div className="border p-4 sm:p-5 space-y-2.5" style={surfaceStyle}>
      <div className="flex items-center justify-between gap-2">
        <span
          className="text-[11px] font-bold uppercase tracking-wider"
          style={{ color: "var(--text-muted)" }}
        >
          {label}
        </span>
        {icon}
      </div>
      <div
        className="text-2xl font-extrabold tracking-tight tabular-nums"
        style={{ color: "var(--text-primary)" }}
      >
        {loading ? "..." : value}
      </div>
      <p className="text-xs" style={{ color: "var(--text-muted)" }}>
        {sub}
      </p>
    </div>
  )
}

function ConversionsTable({
  rows,
  locale,
  t,
}: {
  rows: ReferralDashboardPayload["conversions"]
  locale: string
  t: (key: string, values?: Record<string, string | number>) => string
}) {
  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow
            className="hover:bg-transparent"
            style={{ borderColor: "var(--border-color)" }}
          >
            <TableHead
              className="text-[11px] font-bold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              {t("colDate")}
            </TableHead>
            <TableHead
              className="text-[11px] font-bold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              {t("colCode")}
            </TableHead>
            <TableHead
              className="text-[11px] font-bold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              {t("colType")}
            </TableHead>
            <TableHead
              className="text-[11px] font-bold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              {t("colFan")}
            </TableHead>
            <TableHead
              className="text-[11px] font-bold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              {t("colDetail")}
            </TableHead>
            <TableHead
              className="text-right text-[11px] font-bold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              {t("colAmount")}
            </TableHead>
            <TableHead
              className="text-right text-[11px] font-bold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              {t("colCommission")}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow style={{ borderColor: "var(--border-color)" }}>
              <TableCell
                colSpan={7}
                className="text-center py-12 text-sm"
                style={{ color: "var(--text-muted)" }}
              >
                {t("emptyConversions")}
              </TableCell>
            </TableRow>
          ) : (
            rows.map((c) => {
              const refunded = c.status === "REFUNDED"
              const typeMeta = refunded
                ? { label: t("typeRefunded"), color: "#dc2626" }
                : c.type === "SHOP_PURCHASE"
                  ? { label: t("typeShop"), color: "#16a34a" }
                  : c.isRenewal
                    ? { label: t("typeRenewal"), color: "#0284c7" }
                    : { label: t("typeNewSub"), color: "var(--accent-color, #FA4860)" }

              return (
                <TableRow
                  key={c.id}
                  className={refunded ? "opacity-60" : ""}
                  style={{ borderColor: "var(--border-color)" }}
                >
                  <TableCell
                    className="text-xs tabular-nums whitespace-nowrap"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {new Date(c.createdAt).toLocaleDateString(locale)}
                  </TableCell>
                  <TableCell
                    className="font-mono text-xs font-bold"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {c.code}
                  </TableCell>
                  <TableCell>
                    <span
                      className="text-[11px] font-bold uppercase tracking-wider whitespace-nowrap"
                      style={{ color: typeMeta.color }}
                    >
                      {typeMeta.label}
                    </span>
                  </TableCell>
                  <TableCell
                    className="text-xs font-mono"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {c.customerLabel}
                  </TableCell>
                  <TableCell
                    className="text-xs"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {c.detailLabel}
                  </TableCell>
                  <TableCell
                    className="text-right text-sm tabular-nums"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {refunded ? `-${formatEuro(c.amount)}` : formatEuro(c.amount)}
                  </TableCell>
                  <TableCell
                    className={`text-right text-sm font-bold tabular-nums ${
                      refunded
                        ? "text-rose-600 line-through"
                        : c.inWarranty
                          ? "text-sky-600"
                          : "text-emerald-600"
                    }`}
                  >
                    <div>{formatEuro(c.commissionAmount)}</div>
                    {!refunded && c.inWarranty && (
                      <div
                        className="text-[10px] font-medium whitespace-nowrap"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {c.availableAt
                          ? t("warrantyReleasesOn", {
                              date: new Date(c.availableAt).toLocaleDateString(
                                locale
                              ),
                            })
                          : t("warrantyBadge")}
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              )
            })
          )}
        </TableBody>
      </Table>
    </div>
  )
}
