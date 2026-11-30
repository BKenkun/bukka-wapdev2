"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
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
import { PeriodFilterBar } from "@/components/referrals/period-filter-bar"
import { ReferralAnalyticsCharts } from "@/components/referrals/referral-analytics-charts"
import {
  formatEuro,
  PAYOUT_STATUS_META,
  type DatePresetValue,
  type ReferralDashboardPayload,
} from "@/components/referrals/types"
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
  ArrowUpRight,
} from "lucide-react"
import { toast } from "sonner"

export interface CreatorIdentity {
  performerId: string
  name: string
  slug: string
  profileImage: string | null
  portalEmail: string
  portalPayoutMethod: string | null
  portalPayoutDetails: string | null
}

interface CreatorDashboardClientProps {
  initialPerformer: CreatorIdentity
  initialData: ReferralDashboardPayload
}

type CreatorTab = "overview" | "conversions" | "payouts" | "settings"

export function CreatorDashboardClient({
  initialPerformer,
  initialData,
}: CreatorDashboardClientProps) {
  const router = useRouter()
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

  // Payout modal
  const [payoutOpen, setPayoutOpen] = React.useState(false)
  const [payoutMethod, setPayoutMethod] = React.useState(
    initialPerformer.portalPayoutMethod || "Transferencia bancaria (IBAN)"
  )
  const [payoutDetails, setPayoutDetails] = React.useState(
    initialPerformer.portalPayoutDetails || ""
  )
  const [payoutAmount, setPayoutAmount] = React.useState("")
  const [requestingPayout, setRequestingPayout] = React.useState(false)

  // Settings tab
  const [settingsMethod, setSettingsMethod] = React.useState(
    initialPerformer.portalPayoutMethod || "Transferencia bancaria (IBAN)"
  )
  const [settingsDetails, setSettingsDetails] = React.useState(
    initialPerformer.portalPayoutDetails || ""
  )
  const [currentPassword, setCurrentPassword] = React.useState("")
  const [newPassword, setNewPassword] = React.useState("")
  const [savingSettings, setSavingSettings] = React.useState(false)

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
      } catch {
        toast.error("Error al actualizar métricas")
      } finally {
        setLoading(false)
      }
    },
    [router]
  )

  React.useEffect(() => {
    if (preset === "custom" && !from) return
    refreshDashboard(preset, from, to, conversionType, selectedCodeId)
  }, [preset, from, to, conversionType, selectedCodeId, refreshDashboard])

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
        toast.success(`Enlace de ${code} copiado`)
        setTimeout(() => setCopiedCode(null), 2000)
      })
      .catch(() => toast.error("No se pudo copiar"))
  }

  function openPayoutModal() {
    setPayoutAmount(data.wallet.availableBalance.toFixed(2))
    setPayoutMethod(
      performer.portalPayoutMethod || "Transferencia bancaria (IBAN)"
    )
    setPayoutDetails(performer.portalPayoutDetails || "")
    setPayoutOpen(true)
  }

  async function submitPayoutRequest(e: React.FormEvent) {
    e.preventDefault()
    const numAmount = Number(payoutAmount)
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      toast.error("Introduce un importe válido")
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
        throw new Error(json?.error || "No se pudo solicitar el pago")
      }

      toast.success(
        "Solicitud enviada. La confirmaremos en 2–3 días y recibirás el pago en máx. 5–7 días."
      )
      setPayoutOpen(false)
      setSettingsMethod(payoutMethod.trim())
      setSettingsDetails(payoutDetails.trim())
      await refreshDashboard(preset, from, to, conversionType, selectedCodeId)
      setTab("payouts")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al solicitar pago")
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
      if (!res.ok) throw new Error(json?.error || "Error al guardar")
      setPerformer((prev) => ({
        ...prev,
        portalPayoutMethod: json.portalPayoutMethod ?? null,
        portalPayoutDetails: json.portalPayoutDetails ?? null,
      }))
      toast.success("Datos de cobro guardados")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al guardar")
    } finally {
      setSavingSettings(false)
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault()
    if (newPassword.length < 8) {
      toast.error("La nueva contraseña debe tener al menos 8 caracteres")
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
      if (!res.ok) throw new Error(json?.error || "Error al actualizar")
      setCurrentPassword("")
      setNewPassword("")
      toast.success("Contraseña actualizada")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al actualizar")
    } finally {
      setSavingSettings(false)
    }
  }

  const minPayout = data.wallet.minPayoutAmount
  const thresholdProgress =
    minPayout > 0
      ? Math.min(100, Math.round((data.wallet.availableBalance / minPayout) * 100))
      : 100

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100">
      {/* Top 3-zone header */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#09090B]/90 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-bold tracking-tight text-white text-base sm:text-lg">
              BUKKAKERY
            </span>
            <span className="text-zinc-600">/</span>
            <span className="text-xs font-medium uppercase tracking-wider text-sky-400">
              Portal Creadoras
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-1">
            {(
              [
                { id: "overview", label: "Resumen" },
                { id: "conversions", label: "Movimientos" },
                { id: "payouts", label: "Pagos" },
                { id: "settings", label: "Ajustes" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                  tab === item.id
                    ? "bg-zinc-800 text-white"
                    : "text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900"
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar className="size-8 border border-zinc-800">
                <AvatarImage
                  src={performer.profileImage || undefined}
                  alt={performer.name}
                  referrerPolicy="no-referrer"
                />
                <AvatarFallback className="bg-zinc-800 text-xs">
                  {performer.name.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="hidden sm:block text-right leading-tight">
                <p className="text-sm font-medium text-white truncate max-w-[140px]">
                  {performer.name}
                </p>
                <p className="text-[11px] text-zinc-500 truncate max-w-[140px]">
                  {performer.portalEmail}
                </p>
              </div>
            </div>

            <Button
              variant="ghost"
              size="sm"
              onClick={handleLogout}
              className="text-zinc-400 hover:text-white hover:bg-zinc-800"
            >
              <LogOut className="size-4 sm:mr-1.5" />
              <span className="hidden sm:inline">Salir</span>
            </Button>
          </div>
        </div>

        {/* Mobile sub-nav */}
        <div className="md:hidden border-t border-zinc-800/80 px-4 py-2 flex gap-1 overflow-x-auto">
          {(
            [
              { id: "overview", label: "Resumen" },
              { id: "conversions", label: "Movimientos" },
              { id: "payouts", label: "Pagos" },
              { id: "settings", label: "Ajustes" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                tab === item.id
                  ? "bg-zinc-800 text-white"
                  : "text-zinc-400 hover:text-zinc-100"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 sm:px-6 py-6 space-y-6">
        {/* Wallet & Payout Threshold Card */}
        <Card className="bg-[#111114] border-zinc-800/80 text-zinc-100">
          <CardContent className="p-5 sm:p-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-zinc-400">
                  <Wallet className="size-3.5 text-emerald-400" />
                  Saldo disponible para retirar
                </div>
                <div className="flex items-baseline gap-4 flex-wrap">
                  <span className="text-3xl sm:text-4xl font-bold tracking-tight tabular-nums text-white">
                    {formatEuro(data.wallet.availableBalance)}
                  </span>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400 tabular-nums">
                    <span>
                      Acumulado histórico:{" "}
                      <strong className="text-zinc-200">
                        {formatEuro(data.wallet.lifetimeCommission)}
                      </strong>
                    </span>
                    <span>
                      En revisión / aprobados:{" "}
                      <strong className="text-amber-400">
                        {formatEuro(
                          data.wallet.requestedAmount + data.wallet.approvedAmount
                        )}
                      </strong>
                    </span>
                    <span>
                      Ya pagado:{" "}
                      <strong className="text-emerald-400">
                        {formatEuro(data.wallet.paidAmount)}
                      </strong>
                    </span>
                  </div>
                </div>

                <div className="pt-2 max-w-md space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-zinc-400 tabular-nums">
                    <span>Mínimo para solicitar pago: {formatEuro(minPayout)}</span>
                    <span>{thresholdProgress}%</span>
                  </div>
                  <Progress value={thresholdProgress} className="h-1.5 bg-zinc-800" />
                </div>
              </div>

              <div className="flex flex-col sm:items-end gap-2 shrink-0">
                <Button
                  type="button"
                  disabled={!data.wallet.canRequestPayout || data.wallet.availableBalance <= 0}
                  onClick={openPayoutModal}
                  className="bg-white text-zinc-950 hover:bg-zinc-200 font-semibold disabled:opacity-40"
                >
                  <Send className="mr-2 size-4" />
                  Solicitar pago
                </Button>
                <p className="text-xs text-zinc-400 flex items-center gap-1.5">
                  <Clock className="size-3.5 text-sky-400 shrink-0" />
                  Confirmamos en 2–3 días · recibes el pago en máx. 5–7 días
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {tab === "overview" && (
          <>
            {/* Active Codes Strip */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-200">
                  Tus códigos y enlaces de referido
                </h2>
                {data.codes.length > 1 && (
                  <Select value={selectedCodeId} onValueChange={setSelectedCodeId}>
                    <SelectTrigger className="h-8 w-[190px] text-xs bg-[#111114] border-zinc-800">
                      <SelectValue placeholder="Filtrar por código" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos mis códigos</SelectItem>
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
                <Card className="bg-[#111114] border-zinc-800/80">
                  <CardContent className="p-6 text-sm text-zinc-400">
                    Todavía no tienes códigos asignados. Contacta con administración para activar tu primer código.
                  </CardContent>
                </Card>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {data.codes.map((c) => (
                    <Card
                      key={c.id}
                      className="bg-[#111114] border-zinc-800/80 text-zinc-100"
                    >
                      <CardContent className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-base font-bold text-white">
                                {c.code}
                              </span>
                              <Badge
                                variant="outline"
                                className={
                                  c.isActive
                                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400 text-[10px]"
                                    : "border-zinc-700 text-zinc-400 text-[10px]"
                                }
                              >
                                {c.isActive ? "Activo" : "Pausado"}
                              </Badge>
                            </div>
                            <p className="text-xs text-zinc-400 mt-1">
                              Descuento fan: <strong className="text-zinc-200">{c.discountPercent}%</strong> · Tu comisión:{" "}
                              <strong className="text-emerald-400">{c.commissionPercent}%</strong>
                            </p>
                          </div>

                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => copyReferralLink(c.code)}
                            className="h-8 border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-xs"
                          >
                            {copiedCode === c.code ? (
                              <Check className="mr-1 size-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="mr-1 size-3.5" />
                            )}
                            Copiar enlace
                          </Button>
                        </div>

                        <div className="flex items-center justify-between text-[11px] text-zinc-500 pt-2 border-t border-zinc-800/80">
                          <span className="tabular-nums">
                            {c.usedCount} usos · {formatEuro(c.totalRevenue)}
                          </span>
                          <span>
                            {c.continueRecurringOnDisable
                              ? "Mantiene renovaciones si expira"
                              : "Renovaciones solo si activo"}
                          </span>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </div>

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
            />

            {/* KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard
                label="Tu comisión (periodo)"
                value={formatEuro(data.summary.commissionEarned)}
                sub={`${data.summary.conversions} conversiones confirmadas`}
                icon={<TrendingUp className="size-4 text-emerald-400" />}
                loading={loading}
              />
              <KpiCard
                label="Ingresos generados"
                value={formatEuro(data.summary.revenue)}
                sub={
                  data.summary.refundedCount > 0
                    ? `${data.summary.refundedCount} reembolso(s) descontado(s)`
                    : "Base comisionable neta"
                }
                icon={<Wallet className="size-4 text-sky-400" />}
                loading={loading}
              />
              <KpiCard
                label="Suscripciones y renovaciones"
                value={`${data.summary.newSubCount} + ${data.summary.renewalCount}`}
                sub={`${data.summary.newSubCount} nuevas · ${data.summary.renewalCount} renov. · ${data.summary.shopCount} tienda`}
                icon={<Repeat className="size-4 text-cyan-400" />}
                loading={loading}
              />
              <KpiCard
                label="Clicks en tu enlace"
                value={data.summary.clicks.toLocaleString("es-ES")}
                sub={`Tasa de conversión: ${data.summary.conversionRate.toFixed(1)}%`}
                icon={<MousePointerClick className="size-4 text-indigo-400" />}
                loading={loading}
              />
            </div>

            {/* Charts */}
            <ReferralAnalyticsCharts
              series={data.series}
              rangeLabel={data.range.label}
              darkSurface
            />

            {/* Recent Anonymized Conversions Preview */}
            <Card className="bg-[#111114] border-zinc-800/80 text-zinc-100">
              <CardHeader className="flex flex-row items-center justify-between pb-3">
                <div>
                  <CardTitle className="text-base">Últimos movimientos</CardTitle>
                  <CardDescription className="text-zinc-400">
                    Por privacidad de los usuarios, los clientes aparecen anonimizados.
                  </CardDescription>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setTab("conversions")}
                  className="text-sky-400 hover:text-sky-300"
                >
                  Ver todos
                  <ArrowUpRight className="ml-1 size-4" />
                </Button>
              </CardHeader>
              <CardContent className="p-0">
                <ConversionsTable rows={data.conversions.slice(0, 8)} />
              </CardContent>
            </Card>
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
            />

            <Card className="bg-[#111114] border-zinc-800/80 text-zinc-100">
              <CardHeader>
                <CardTitle className="text-base">
                  Historial completo de conversiones ({data.conversions.length})
                </CardTitle>
                <CardDescription className="text-zinc-400">
                  Clientes anonimizados · incluye altas de suscripción, renovaciones mientras sigan activas y pedidos de tienda.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <ConversionsTable rows={data.conversions} />
              </CardContent>
            </Card>
          </div>
        )}

        {tab === "payouts" && (
          <Card className="bg-[#111114] border-zinc-800/80 text-zinc-100">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <CardTitle className="text-base">Registro de pagos y solicitudes</CardTitle>
                <CardDescription className="text-zinc-400">
                  Mínimo actual de retirada: {formatEuro(minPayout)}. Confirmamos en 2–3 días y enviamos el pago en un máximo de 5–7 días.
                </CardDescription>
              </div>
              <Button
                type="button"
                disabled={!data.wallet.canRequestPayout || data.wallet.availableBalance <= 0}
                onClick={openPayoutModal}
                className="bg-white text-zinc-950 hover:bg-zinc-200 font-semibold"
              >
                <Send className="mr-2 size-4" />
                Solicitar pago
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow className="border-zinc-800 hover:bg-transparent">
                    <TableHead className="text-zinc-400">Solicitado</TableHead>
                    <TableHead className="text-zinc-400">Método</TableHead>
                    <TableHead className="text-zinc-400">Estado</TableHead>
                    <TableHead className="text-zinc-400">Referencia / Notas</TableHead>
                    <TableHead className="text-right text-zinc-400">Importe</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.payouts.length === 0 ? (
                    <TableRow className="border-zinc-800">
                      <TableCell
                        colSpan={5}
                        className="text-center py-10 text-zinc-500 text-sm"
                      >
                        Aún no has realizado solicitudes de pago.
                      </TableCell>
                    </TableRow>
                  ) : (
                    data.payouts.map((p) => {
                      const meta = PAYOUT_STATUS_META[p.status]
                      return (
                        <TableRow key={p.id} className="border-zinc-800/80">
                          <TableCell className="text-sm tabular-nums">
                            <div>
                              {new Date(p.requestedAt).toLocaleDateString("es-ES")}
                            </div>
                            {p.paidAt && (
                              <div className="text-xs text-emerald-400">
                                Pagado el{" "}
                                {new Date(p.paidAt).toLocaleDateString("es-ES")}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="text-sm">
                            <div className="font-medium text-zinc-200">
                              {p.paymentMethod || "—"}
                            </div>
                            {p.paymentDetails && (
                              <div className="text-xs text-zinc-500 truncate max-w-[220px]">
                                {p.paymentDetails}
                              </div>
                            )}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className={meta.tone}>
                              {meta.label}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-zinc-400">
                            {p.reference ? (
                              <span className="font-mono text-zinc-200">
                                {p.reference}
                              </span>
                            ) : p.rejectionReason ? (
                              <span className="text-rose-400">
                                {p.rejectionReason}
                              </span>
                            ) : (
                              "—"
                            )}
                          </TableCell>
                          <TableCell className="text-right font-semibold tabular-nums">
                            {formatEuro(p.amount)}
                          </TableCell>
                        </TableRow>
                      )
                    })
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}

        {tab === "settings" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="bg-[#111114] border-zinc-800/80 text-zinc-100">
              <CardHeader>
                <CardTitle className="text-base">Datos predeterminados de cobro</CardTitle>
                <CardDescription className="text-zinc-400">
                  Se rellenarán automáticamente cada vez que solicites un pago.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={savePayoutSettings} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-zinc-200">
                      Método preferido
                    </label>
                    <Input
                      value={settingsMethod}
                      onChange={(e) => setSettingsMethod(e.target.value)}
                      placeholder="Transferencia bancaria (IBAN), PayPal, Bizum..."
                      className="bg-zinc-900 border-zinc-800"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-zinc-200">
                      IBAN / cuenta / destinatario
                    </label>
                    <Textarea
                      rows={3}
                      value={settingsDetails}
                      onChange={(e) => setSettingsDetails(e.target.value)}
                      placeholder="ES00 0000 0000 00 0000000000 · Titular..."
                      className="bg-zinc-900 border-zinc-800"
                    />
                  </div>
                  <Button
                    type="submit"
                    disabled={savingSettings}
                    className="bg-white text-zinc-950 hover:bg-zinc-200 font-semibold"
                  >
                    {savingSettings && (
                      <Loader2 className="mr-2 size-4 animate-spin" />
                    )}
                    Guardar método de cobro
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="bg-[#111114] border-zinc-800/80 text-zinc-100">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <KeyRound className="size-4 text-sky-400" />
                  Seguridad y contraseña
                </CardTitle>
                <CardDescription className="text-zinc-400">
                  Cambia la contraseña de acceso a tu Portal de Creadoras.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={changePassword} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-zinc-200">
                      Contraseña actual
                    </label>
                    <Input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="bg-zinc-900 border-zinc-800"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-zinc-200">
                      Nueva contraseña
                    </label>
                    <Input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Mínimo 8 caracteres"
                      className="bg-zinc-900 border-zinc-800"
                      required
                      minLength={8}
                    />
                  </div>
                  <Button
                    type="submit"
                    variant="outline"
                    disabled={savingSettings}
                    className="border-zinc-700 hover:bg-zinc-800"
                  >
                    Actualizar contraseña
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        )}

        <footer className="pt-4 border-t border-zinc-900 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="size-3.5 text-zinc-400" />
            Portal privado aislado · tus datos y los de los compradores están protegidos.
          </span>
          <span>Mínimo actual de cobro: {formatEuro(minPayout)}</span>
        </footer>
      </main>

      {/* Payout Request Modal */}
      <Dialog open={payoutOpen} onOpenChange={setPayoutOpen}>
        <DialogContent className="bg-[#111114] border-zinc-800 text-zinc-100 max-w-md">
          <DialogHeader>
            <DialogTitle>Solicitar liquidación</DialogTitle>
            <DialogDescription className="text-zinc-400">
              Saldo disponible: {formatEuro(data.wallet.availableBalance)}. Confirmaremos
              tu solicitud en 2–3 días y enviaremos el pago en máx. 5–7 días.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitPayoutRequest} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Importe a solicitar (€)</label>
              <Input
                type="number"
                step="0.01"
                min={minPayout}
                max={data.wallet.availableBalance}
                value={payoutAmount}
                onChange={(e) => setPayoutAmount(e.target.value)}
                className="bg-zinc-900 border-zinc-800 tabular-nums"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium">Método de cobro</label>
              <Input
                value={payoutMethod}
                onChange={(e) => setPayoutMethod(e.target.value)}
                placeholder="Transferencia bancaria (IBAN), PayPal, Bizum..."
                className="bg-zinc-900 border-zinc-800"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium">Datos para recibir el pago</label>
              <Textarea
                rows={3}
                value={payoutDetails}
                onChange={(e) => setPayoutDetails(e.target.value)}
                placeholder="Número de cuenta IBAN / email PayPal / teléfono Bizum y titular"
                className="bg-zinc-900 border-zinc-800"
                required
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPayoutOpen(false)}
                className="border-zinc-700"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={requestingPayout}
                className="bg-white text-zinc-950 hover:bg-zinc-200 font-semibold"
              >
                {requestingPayout && (
                  <Loader2 className="mr-2 size-4 animate-spin" />
                )}
                Confirmar solicitud
              </Button>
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
    <Card className="bg-[#111114] border-zinc-800/80 text-zinc-100">
      <CardContent className="p-4 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium uppercase tracking-wide text-zinc-400">
            {label}
          </span>
          {icon}
        </div>
        <div className="text-2xl font-bold tracking-tight tabular-nums text-white">
          {loading ? "..." : value}
        </div>
        <p className="text-xs text-zinc-500">{sub}</p>
      </CardContent>
    </Card>
  )
}

function ConversionsTable({
  rows,
}: {
  rows: ReferralDashboardPayload["conversions"]
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow className="border-zinc-800 hover:bg-transparent">
          <TableHead className="text-zinc-400">Fecha</TableHead>
          <TableHead className="text-zinc-400">Código</TableHead>
          <TableHead className="text-zinc-400">Tipo</TableHead>
          <TableHead className="text-zinc-400">Fan</TableHead>
          <TableHead className="text-zinc-400">Concepto</TableHead>
          <TableHead className="text-right text-zinc-400">Importe</TableHead>
          <TableHead className="text-right text-zinc-400">Comisión</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.length === 0 ? (
          <TableRow className="border-zinc-800">
            <TableCell
              colSpan={7}
              className="text-center py-10 text-zinc-500 text-sm"
            >
              No hay movimientos registrados en este periodo.
            </TableCell>
          </TableRow>
        ) : (
          rows.map((c) => {
            const refunded = c.status === "REFUNDED"
            return (
              <TableRow
                key={c.id}
                className={`border-zinc-800/80 ${refunded ? "opacity-60" : ""}`}
              >
                <TableCell className="text-xs text-zinc-400 tabular-nums whitespace-nowrap">
                  {new Date(c.createdAt).toLocaleDateString("es-ES")}
                </TableCell>
                <TableCell className="font-mono text-xs font-semibold text-zinc-200">
                  {c.code}
                </TableCell>
                <TableCell>
                  {refunded ? (
                    <Badge
                      variant="outline"
                      className="border-rose-500/30 bg-rose-500/10 text-rose-400 text-[11px]"
                    >
                      Reembolsado
                    </Badge>
                  ) : c.type === "SHOP_PURCHASE" ? (
                    <Badge
                      variant="outline"
                      className="border-amber-500/30 bg-amber-500/10 text-amber-400 text-[11px]"
                    >
                      Tienda
                    </Badge>
                  ) : c.isRenewal ? (
                    <Badge
                      variant="outline"
                      className="border-emerald-500/30 bg-emerald-500/10 text-emerald-400 text-[11px]"
                    >
                      Renovación
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="border-sky-500/30 bg-sky-500/10 text-sky-400 text-[11px]"
                    >
                      Nueva sub
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="text-xs font-mono text-zinc-300">
                  {c.customerLabel}
                </TableCell>
                <TableCell className="text-xs text-zinc-400">
                  {c.detailLabel}
                </TableCell>
                <TableCell className="text-right text-sm tabular-nums text-zinc-300">
                  {refunded ? `-${formatEuro(c.amount)}` : formatEuro(c.amount)}
                </TableCell>
                <TableCell
                  className={`text-right text-sm font-semibold tabular-nums ${
                    refunded ? "text-rose-400 line-through" : "text-emerald-400"
                  }`}
                >
                  {formatEuro(c.commissionAmount)}
                </TableCell>
              </TableRow>
            )
          })
        )}
      </TableBody>
    </Table>
  )
}
