"use client"

import * as React from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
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
  DialogTrigger,
} from "@/components/ui/dialog"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Textarea } from "@/components/ui/textarea"
import { PeriodFilterBar } from "@/components/referrals/period-filter-bar"
import { ReferralAnalyticsCharts } from "@/components/referrals/referral-analytics-charts"
import { AffiliateApplicationsTab } from "@/components/admin/affiliate-applications-tab"
import {
  formatEuro,
  PAYOUT_STATUS_META,
  type DatePresetValue,
  type PayoutRow,
  type ReferralDashboardPayload,
} from "@/components/referrals/types"
import { toast } from "sonner"
import {
  IconPlus,
  IconLoader2,
  IconTrash,
  IconExternalLink,
  IconCopy,
  IconDownload,
  IconChartBar,
  IconCheck,
  IconX,
  IconCash,
} from "@tabler/icons-react"

import {
  DEFAULT_SUBSCRIPTION_COMMISSION_TIERS,
  formatCommissionTiersCompact,
} from "@/lib/referral-tiers-shared"

interface PerformerOption {
  id: string
  name: string
  slug: string
  profileImage: string | null
}

type OwnerKind = "performer" | "partner"

const initialCodeForm = {
  code: "",
  ownerKind: "performer" as OwnerKind,
  performerId: "",
  partnerName: "",
  discountPercent: "10",
  commissionPercent: "20",
  tieredEnabled: false,
  tierMonth1: String(DEFAULT_SUBSCRIPTION_COMMISSION_TIERS.month1Percent),
  tierMonths2To6: String(DEFAULT_SUBSCRIPTION_COMMISSION_TIERS.months2To6Percent),
  tierMonths7To12: String(DEFAULT_SUBSCRIPTION_COMMISSION_TIERS.months7To12Percent),
  tierMonth13Plus: String(DEFAULT_SUBSCRIPTION_COMMISSION_TIERS.month13PlusPercent),
  continueRecurringOnDisable: true,
  label: "",
  isActive: true,
  maxUses: "",
  startDate: "",
  endDate: "",
}

export default function ReferidosAdminPage() {
  const [dashboard, setDashboard] = React.useState<ReferralDashboardPayload | null>(null)
  const [isLoading, setIsLoading] = React.useState(true)
  const [activeTab, setActiveTab] = React.useState("overview")

  // Filters
  const [preset, setPreset] = React.useState<DatePresetValue>("30d")
  const [from, setFrom] = React.useState("")
  const [to, setTo] = React.useState("")
  const [ownerType, setOwnerType] = React.useState("all")
  const [conversionType, setConversionType] = React.useState("all")

  // Settings
  const [minPayoutInput, setMinPayoutInput] = React.useState("50")
  const [warrantyHoldDaysInput, setWarrantyHoldDaysInput] = React.useState("15")
  const [savingSettings, setSavingSettings] = React.useState(false)
  const [pendingApplicationsCount, setPendingApplicationsCount] = React.useState(0)

  // Create code modal
  const [isDialogOpen, setIsDialogOpen] = React.useState(false)
  const [isSavingCode, setIsSavingCode] = React.useState(false)
  const [form, setForm] = React.useState(initialCodeForm)
  const [performerQuery, setPerformerQuery] = React.useState("")
  const [performerResults, setPerformerResults] = React.useState<PerformerOption[]>([])
  const [selectedPerformer, setSelectedPerformer] =
    React.useState<PerformerOption | null>(null)
  const [searchingPerformers, setSearchingPerformers] = React.useState(false)

  // Payout action dialog
  const [payoutActionTarget, setPayoutActionTarget] = React.useState<{
    payout: PayoutRow
    mode: "PAID" | "REJECTED"
  } | null>(null)
  const [payoutReference, setPayoutReference] = React.useState("")
  const [rejectionReason, setRejectionReason] = React.useState("")
  const [updatingPayoutId, setUpdatingPayoutId] = React.useState<string | null>(null)

  const fetchDashboard = React.useCallback(async () => {
    if (preset === "custom" && !from) return
    setIsLoading(true)
    try {
      const qs = new URLSearchParams({
        preset,
        ownerType,
        conversionType,
      })
      if (preset === "custom" && from) qs.set("from", from)
      if (preset === "custom" && to) qs.set("to", to)

      const res = await fetch(`/api/admin/referrals/dashboard?${qs.toString()}`)
      const data = await res.json()
      if (data?.summary) {
        setDashboard(data)
        setMinPayoutInput(String(data.settings?.minPayoutAmount ?? 50))
        setWarrantyHoldDaysInput(String(data.settings?.warrantyHoldDays ?? 15))
      }
    } catch {
      toast.error("Error al cargar panel de referidos")
    } finally {
      setIsLoading(false)
    }
  }, [preset, from, to, ownerType, conversionType])

  React.useEffect(() => {
    fetchDashboard()
  }, [fetchDashboard])

  React.useEffect(() => {
    fetch("/api/admin/referrals/applications?status=PENDING")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (typeof data?.counts?.PENDING === "number") {
          setPendingApplicationsCount(data.counts.PENDING)
        }
      })
      .catch(() => null)
  }, [])

  React.useEffect(() => {
    const t = setTimeout(async () => {
      if (!isDialogOpen || form.ownerKind !== "performer") return
      setSearchingPerformers(true)
      try {
        const res = await fetch(
          `/api/admin/performers/search?q=${encodeURIComponent(performerQuery)}&limit=12`
        )
        const data = await res.json()
        setPerformerResults(data.performers || [])
      } catch {
        setPerformerResults([])
      } finally {
        setSearchingPerformers(false)
      }
    }, 200)
    return () => clearTimeout(t)
  }, [performerQuery, isDialogOpen, form.ownerKind])

  function openCreateDialog() {
    setForm(initialCodeForm)
    setSelectedPerformer(null)
    setPerformerQuery("")
    setIsDialogOpen(true)
  }

  function suggestCode(name: string) {
    const base = (name || "")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 12)
    return base ? `${base}10` : ""
  }

  function pickPerformer(p: PerformerOption) {
    setSelectedPerformer(p)
    setForm((prev) => ({
      ...prev,
      performerId: p.id,
      code: prev.code || suggestCode(p.slug || p.name),
    }))
  }

  async function handleCreateCode(e: React.FormEvent) {
    e.preventDefault()
    if (form.ownerKind === "performer" && !form.performerId) {
      toast.error("Selecciona una modelo")
      return
    }
    if (form.ownerKind === "partner" && !form.partnerName.trim()) {
      toast.error("Introduce el nombre del tercero")
      return
    }
    setIsSavingCode(true)
    try {
      const res = await fetch("/api/admin/referral-codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: form.code,
          performerId: form.ownerKind === "performer" ? form.performerId : null,
          partnerName: form.ownerKind === "partner" ? form.partnerName.trim() : null,
          discountPercent: Number(form.discountPercent) || 0,
          commissionPercent: Number(form.commissionPercent) || 0,
          commissionTiers: {
            enabled: form.tieredEnabled,
            month1Percent: Number(form.tierMonth1) || 0,
            months2To6Percent: Number(form.tierMonths2To6) || 0,
            months7To12Percent: Number(form.tierMonths7To12) || 0,
            month13PlusPercent: Number(form.tierMonth13Plus) || 0,
          },
          continueRecurringOnDisable: form.continueRecurringOnDisable,
          label: form.label.trim() || null,
          isActive: form.isActive,
          maxUses: form.maxUses ? parseInt(form.maxUses, 10) : null,
          startDate: form.startDate || null,
          endDate: form.endDate || null,
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => null)
        throw new Error(err?.error || "Error al crear")
      }
      toast.success("Código creado")
      setIsDialogOpen(false)
      fetchDashboard()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al guardar")
    } finally {
      setIsSavingCode(false)
    }
  }

  async function toggleCodeActive(id: string, current: boolean) {
    try {
      const res = await fetch(`/api/admin/referral-codes/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !current }),
      })
      if (!res.ok) throw new Error()
      fetchDashboard()
    } catch {
      toast.error("Error al actualizar código")
    }
  }

  async function handleDeleteCode(id: string) {
    if (!confirm("¿Eliminar este código? Las conversiones quedarán sin atribución.")) {
      return
    }
    try {
      const res = await fetch(`/api/admin/referral-codes/${id}`, { method: "DELETE" })
      if (!res.ok) throw new Error()
      toast.success("Código eliminado")
      fetchDashboard()
    } catch {
      toast.error("Error al eliminar")
    }
  }

  function copyShareLink(code: string) {
    const url = `${window.location.origin}/?ref=${encodeURIComponent(code)}`
    navigator.clipboard
      .writeText(url)
      .then(() => toast.success("Enlace ?ref= copiado"))
      .catch(() => toast.error("No se pudo copiar"))
  }

  async function updatePayoutStatus(
    payoutId: string,
    status: "APPROVED" | "PAID" | "REJECTED",
    extra?: { reference?: string; rejectionReason?: string }
  ) {
    setUpdatingPayoutId(payoutId)
    try {
      const res = await fetch(`/api/admin/referral-payouts/${payoutId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          reference: extra?.reference?.trim() || null,
          rejectionReason: extra?.rejectionReason?.trim() || null,
        }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error || "No se pudo actualizar")

      toast.success(
        status === "APPROVED"
          ? "Solicitud confirmada (en cola de pago)"
          : status === "PAID"
            ? "Liquidación marcada como pagada"
            : "Solicitud rechazada y saldo devuelto"
      )
      setPayoutActionTarget(null)
      setPayoutReference("")
      setRejectionReason("")
      fetchDashboard()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al actualizar")
    } finally {
      setUpdatingPayoutId(null)
    }
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault()
    const num = Number(minPayoutInput)
    const holdDays = Math.floor(Number(warrantyHoldDaysInput))
    if (!Number.isFinite(num) || num < 0) {
      toast.error("Introduce un importe mínimo válido")
      return
    }
    if (!Number.isFinite(holdDays) || holdDays < 0 || holdDays > 90) {
      toast.error("Los días de garantía deben estar entre 0 y 90")
      return
    }
    setSavingSettings(true)
    try {
      const res = await fetch("/api/admin/referrals/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          minPayoutAmount: num,
          warrantyHoldDays: holdDays,
        }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error || "Error al guardar")
      toast.success(
        `Configuración guardada: mínimo ${formatEuro(data.settings.minPayoutAmount)} · garantía ${data.settings.warrantyHoldDays} días`
      )
      fetchDashboard()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al guardar")
    } finally {
      setSavingSettings(false)
    }
  }

  function exportCsv() {
    if (!dashboard?.conversions?.length) {
      toast.error("No hay conversiones para exportar en este periodo")
      return
    }
    const headers = [
      "Fecha",
      "Codigo",
      "Tipo",
      "Renovacion",
      "Estado",
      "Cliente",
      "Detalle",
      "Importe_EUR",
      "Descuento_EUR",
      "Comision_% ",
      "Comision_EUR",
    ]
    const rows = dashboard.conversions.map((c) => [
      new Date(c.createdAt).toISOString(),
      c.code,
      c.type,
      c.isRenewal ? "SI" : "NO",
      c.status,
      `"${(c.customerLabel || "").replace(/"/g, '""')}"`,
      `"${(c.detailLabel || "").replace(/"/g, '""')}"`,
      c.amount.toFixed(2),
      c.discountAmount.toFixed(2),
      c.commissionPercent.toFixed(2),
      c.commissionAmount.toFixed(2),
    ])
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n")
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `referidos-${dashboard.range.preset}-${dashboard.range.to}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  const pendingPayoutsCount =
    dashboard?.payouts.filter(
      (p) => p.status === "REQUESTED" || p.status === "APPROVED"
    ).length ?? 0

  return (
    <div className="flex flex-col gap-6 px-4 lg:px-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">
            Referidos, Comisiones y Liquidaciones
          </h1>
          <p className="text-muted-foreground text-sm">
            Analítica general, ranking de actrices, control de renovaciones recurrentes y pagos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={exportCsv}>
            <IconDownload className="mr-2 size-4" />
            Exportar CSV
          </Button>
          <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
            <DialogTrigger asChild>
              <Button onClick={openCreateDialog}>
                <IconPlus className="mr-2 size-4" />
                Nuevo código
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg text-foreground">
              <DialogHeader>
                <DialogTitle>Nuevo código de referido</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleCreateCode} className="space-y-4">
                <div>
                  <label className="text-sm font-medium">Tipo de dueño *</label>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          ownerKind: "performer",
                          partnerName: "",
                        }))
                      }
                      className={`flex-1 px-3 py-2 text-sm rounded border transition-colors ${
                        form.ownerKind === "performer"
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-background hover:bg-muted"
                      }`}
                    >
                      Modelo / Actriz
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setForm((prev) => ({
                          ...prev,
                          ownerKind: "partner",
                          performerId: "",
                        }))
                        setSelectedPerformer(null)
                      }}
                      className={`flex-1 px-3 py-2 text-sm rounded border transition-colors ${
                        form.ownerKind === "partner"
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-background hover:bg-muted"
                      }`}
                    >
                      Tercero (representante, agencia...)
                    </button>
                  </div>
                </div>

                {form.ownerKind === "performer" ? (
                  <div>
                    <label className="text-sm font-medium">Modelo *</label>
                    <Input
                      value={performerQuery}
                      onChange={(e) => {
                        setPerformerQuery(e.target.value)
                        setSelectedPerformer(null)
                        setForm((prev) => ({ ...prev, performerId: "" }))
                      }}
                      placeholder="Buscar modelo por nombre..."
                    />
                    {selectedPerformer ? (
                      <div className="mt-2 flex items-center gap-2 p-2 rounded border bg-muted/40">
                        <Avatar className="size-6">
                          <AvatarImage
                            src={selectedPerformer.profileImage || undefined}
                            referrerPolicy="no-referrer"
                          />
                          <AvatarFallback>
                            {selectedPerformer.name.slice(0, 2).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <span className="text-sm font-medium">
                          {selectedPerformer.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPerformer(null)
                            setForm((prev) => ({ ...prev, performerId: "" }))
                          }}
                          className="ml-auto text-xs text-muted-foreground hover:text-foreground"
                        >
                          Cambiar
                        </button>
                      </div>
                    ) : (
                      <div className="mt-2 max-h-40 overflow-y-auto rounded border">
                        {searchingPerformers ? (
                          <div className="p-3 text-xs text-muted-foreground">
                            Buscando...
                          </div>
                        ) : performerResults.length === 0 ? (
                          <div className="p-3 text-xs text-muted-foreground">
                            Sin resultados
                          </div>
                        ) : (
                          performerResults.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => pickPerformer(p)}
                              className="w-full flex items-center gap-2 p-2 text-left hover:bg-muted text-sm"
                            >
                              <Avatar className="size-6">
                                <AvatarImage
                                  src={p.profileImage || undefined}
                                  referrerPolicy="no-referrer"
                                />
                                <AvatarFallback>
                                  {p.name.slice(0, 2).toUpperCase()}
                                </AvatarFallback>
                              </Avatar>
                              <span>{p.name}</span>
                              <span className="ml-auto text-xs text-muted-foreground">
                                {p.slug}
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div>
                    <label className="text-sm font-medium">
                      Nombre del tercero *
                    </label>
                    <Input
                      value={form.partnerName}
                      onChange={(e) => {
                        const v = e.target.value
                        setForm((prev) => ({
                          ...prev,
                          partnerName: v,
                          code: prev.code || suggestCode(v),
                        }))
                      }}
                      placeholder="Ej: Agencia XYZ"
                      maxLength={120}
                    />
                  </div>
                )}

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="text-sm font-medium">Código *</label>
                    <Input
                      value={form.code}
                      onChange={(e) =>
                        setForm({ ...form, code: e.target.value.toUpperCase() })
                      }
                      placeholder="ALEXA10"
                      required
                      maxLength={32}
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium">Dto. Fan (%)</label>
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      step="1"
                      value={form.discountPercent}
                      onChange={(e) =>
                        setForm({ ...form, discountPercent: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium">Comisión (%)</label>
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      value={form.commissionPercent}
                      onChange={(e) =>
                        setForm({ ...form, commissionPercent: e.target.value })
                      }
                    />
                  </div>
                </div>

                <div>
                  <label className="text-sm font-medium">
                    Etiqueta visible (opcional)
                  </label>
                  <Input
                    value={form.label}
                    onChange={(e) => setForm({ ...form, label: e.target.value })}
                    placeholder="Cupón creadora Alexa"
                    maxLength={80}
                  />
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="text-sm font-medium">Usos máx.</label>
                    <Input
                      type="number"
                      value={form.maxUses}
                      onChange={(e) => setForm({ ...form, maxUses: e.target.value })}
                      placeholder="∞"
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium">Inicio</label>
                    <Input
                      type="date"
                      value={form.startDate}
                      onChange={(e) =>
                        setForm({ ...form, startDate: e.target.value })
                      }
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium">Fin</label>
                    <Input
                      type="date"
                      value={form.endDate}
                      onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                    />
                  </div>
                </div>

                <div className="space-y-3 rounded-md border p-3 bg-muted/30">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium">
                        Comisión escalonada por antigüedad (suscripciones)
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Desactivado = % fijo ({form.commissionPercent || "0"}%) en altas y renovaciones.
                        Activado = aplica los tramos de abajo según el mes del suscriptor (tienda mantiene el % base).
                      </p>
                    </div>
                    <Switch
                      checked={form.tieredEnabled}
                      onCheckedChange={(v) =>
                        setForm({ ...form, tieredEnabled: v })
                      }
                    />
                  </div>
                  {form.tieredEnabled && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t">
                      <div>
                        <label className="text-xs text-muted-foreground">Mes 1 (%)</label>
                        <Input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          value={form.tierMonth1}
                          onChange={(e) => setForm({ ...form, tierMonth1: e.target.value })}
                          className="h-8 tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-muted-foreground">Meses 2–6 (%)</label>
                        <Input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          value={form.tierMonths2To6}
                          onChange={(e) => setForm({ ...form, tierMonths2To6: e.target.value })}
                          className="h-8 tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-muted-foreground">Meses 7–12 (%)</label>
                        <Input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          value={form.tierMonths7To12}
                          onChange={(e) => setForm({ ...form, tierMonths7To12: e.target.value })}
                          className="h-8 tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-muted-foreground">Mes 13+ (%)</label>
                        <Input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          value={form.tierMonth13Plus}
                          onChange={(e) => setForm({ ...form, tierMonth13Plus: e.target.value })}
                          className="h-8 tabular-nums"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-2 rounded-md border p-3 bg-muted/30">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium">
                        Mantener renovaciones si se pausa/expira
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Si se desactiva esta promo, los suscriptores ya captados siguen
                        generando comisión mientras continúen activos.
                      </p>
                    </div>
                    <Switch
                      checked={form.continueRecurringOnDisable}
                      onCheckedChange={(v) =>
                        setForm({ ...form, continueRecurringOnDisable: v })
                      }
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Switch
                    checked={form.isActive}
                    onCheckedChange={(v) => setForm({ ...form, isActive: v })}
                  />
                  <label className="text-sm font-medium">Código activo ahora</label>
                </div>

                <div className="flex gap-2 justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsDialogOpen(false)}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit" disabled={isSavingCode}>
                    {isSavingCode && (
                      <IconLoader2 className="mr-2 size-4 animate-spin" />
                    )}
                    Crear código
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Period Filters */}
      <PeriodFilterBar
        preset={preset}
        onPresetChange={setPreset}
        from={from}
        to={to}
        onFromChange={setFrom}
        onToChange={setTo}
        ownerType={ownerType}
        onOwnerTypeChange={setOwnerType}
        conversionType={conversionType}
        onConversionTypeChange={setConversionType}
      />

      {/* Global KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <AdminKpiCard
          label="Ingresos atribuidos (periodo)"
          value={formatEuro(dashboard?.summary.revenue ?? 0)}
          sub={`${dashboard?.summary.conversions ?? 0} conversiones confirmadas · ${dashboard?.summary.refundedCount ?? 0} reembolsos`}
        />
        <AdminKpiCard
          label="Comisiones generadas (periodo)"
          value={formatEuro(dashboard?.summary.commissionEarned ?? 0)}
          sub={`Descuentos aplicados: ${formatEuro(dashboard?.summary.discountsGiven ?? 0)}`}
        />
        <AdminKpiCard
          label="Suscripciones y tienda"
          value={`${dashboard?.summary.newSubCount ?? 0} nuevas · ${dashboard?.summary.renewalCount ?? 0} renov.`}
          sub={`${dashboard?.summary.shopCount ?? 0} pedidos tienda · ${dashboard?.summary.clicks ?? 0} clicks (${(dashboard?.summary.conversionRate ?? 0).toFixed(1)}%)`}
        />
        <AdminKpiCard
          label="Saldo pendiente de liquidar"
          value={formatEuro(
            (dashboard?.wallet.availableBalance ?? 0) +
              (dashboard?.wallet.requestedAmount ?? 0) +
              (dashboard?.wallet.approvedAmount ?? 0)
          )}
          sub={`En garantía (${dashboard?.wallet.warrantyHoldDays ?? 15}d): ${formatEuro(
            dashboard?.wallet.inWarrantyBalance ?? 0
          )} · Ya pagado: ${formatEuro(dashboard?.wallet.paidAmount ?? 0)}`}
        />
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="overview">Resumen y Ranking</TabsTrigger>
          <TabsTrigger value="codes">
            Códigos ({dashboard?.codes.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="applications">
            Solicitudes ({pendingApplicationsCount})
          </TabsTrigger>
          <TabsTrigger value="payouts">
            Liquidaciones ({pendingPayoutsCount} pendientes)
          </TabsTrigger>
          <TabsTrigger value="settings">Configuración</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-6">
          {dashboard && (
            <ReferralAnalyticsCharts
              series={dashboard.series}
              rangeLabel={dashboard.range.label}
            />
          )}

          {/* Top Actresses & Partners Ranking */}
          <Card>
            <CardHeader>
              <CardTitle>Ranking de actrices y colaboradores</CardTitle>
              <CardDescription>
                Haz clic en &laquo;Ver Dashboard&raquo; para abrir el panel 1 a 1 de cada actriz.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Creador / Partner</TableHead>
                    <TableHead>Códigos</TableHead>
                    <TableHead className="text-right">Clicks</TableHead>
                    <TableHead className="text-right">Conv. (N/R/T)</TableHead>
                    <TableHead className="text-right">Ingresos</TableHead>
                    <TableHead className="text-right">Comisión (per.)</TableHead>
                    <TableHead className="text-right">Saldo disp.</TableHead>
                    <TableHead className="text-right">Panel 1 a 1</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading && !dashboard ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-8">
                        <IconLoader2 className="size-6 animate-spin mx-auto" />
                      </TableCell>
                    </TableRow>
                  ) : !dashboard?.ranking.length ? (
                    <TableRow>
                      <TableCell
                        colSpan={8}
                        className="text-center py-8 text-muted-foreground"
                      >
                        Sin actividad registrada todavía
                      </TableCell>
                    </TableRow>
                  ) : (
                    dashboard.ranking.map((r) => (
                      <TableRow key={r.ownerKey}>
                        <TableCell>
                          <div className="flex items-center gap-2.5">
                            <Avatar className="size-8">
                              <AvatarImage
                                src={r.profileImage || undefined}
                                referrerPolicy="no-referrer"
                              />
                              <AvatarFallback>
                                {r.name.slice(0, 2).toUpperCase()}
                              </AvatarFallback>
                            </Avatar>
                            <div>
                              <div className="font-medium text-sm flex items-center gap-1.5">
                                {r.name}
                                {r.portalActive && (
                                  <Badge
                                    variant="secondary"
                                    className="text-[10px] px-1.5 py-0"
                                  >
                                    Portal
                                  </Badge>
                                )}
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {r.ownerType === "performer"
                                  ? "Actriz"
                                  : "Tercero"}
                              </div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {r.codes.join(", ")}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-sm">
                          {r.clicks}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-xs">
                          <span className="font-semibold text-sm">
                            {r.conversions}
                          </span>{" "}
                          <span className="text-muted-foreground">
                            ({r.newSubCount}/{r.renewalCount}/{r.shopCount})
                          </span>
                        </TableCell>
                        <TableCell className="text-right tabular-nums font-medium">
                          {formatEuro(r.revenue)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums font-semibold text-emerald-500">
                          {formatEuro(r.commission)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatEuro(r.availableBalance)}
                        </TableCell>
                        <TableCell className="text-right">
                          {r.performerId ? (
                            <Button variant="outline" size="sm" asChild>
                              <Link
                                href={`/admin/referidos/actrices/${r.performerId}`}
                              >
                                <IconChartBar className="mr-1.5 size-3.5" />
                                Ver Dashboard
                              </Link>
                            </Button>
                          ) : (
                            <Button variant="ghost" size="sm" asChild>
                              <Link
                                href={`/admin/referidos/${r.codeIds[0] || ""}`}
                              >
                                Ver código
                              </Link>
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="codes">
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Código</TableHead>
                  <TableHead>Asignado a</TableHead>
                  <TableHead>Dto. / Comis.</TableHead>
                  <TableHead>Renov. al pausar</TableHead>
                  <TableHead className="text-right">Usos</TableHead>
                  <TableHead className="text-right">Ingresos</TableHead>
                  <TableHead>Activo</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {!dashboard?.codes.length ? (
                  <TableRow>
                    <TableCell
                      colSpan={8}
                      className="text-center py-8 text-muted-foreground"
                    >
                      Aún no hay códigos de referido
                    </TableCell>
                  </TableRow>
                ) : (
                  dashboard.codes.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="font-mono font-bold">
                        <Link
                          href={`/admin/referidos/${c.id}`}
                          className="hover:underline"
                        >
                          {c.code}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Avatar className="size-7">
                            <AvatarImage
                              src={c.performer?.profileImage || undefined}
                              referrerPolicy="no-referrer"
                            />
                            <AvatarFallback className="text-[10px]">
                              {c.ownerName.charAt(0).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <div className="flex flex-col">
                            {c.performer ? (
                              <Link
                                href={`/admin/referidos/actrices/${c.performer.id}`}
                                className="text-sm font-medium hover:underline"
                              >
                                {c.ownerName}
                              </Link>
                            ) : (
                              <span className="text-sm">{c.ownerName}</span>
                            )}
                            <span className="text-[10px] text-muted-foreground uppercase">
                              {c.ownerType === "performer" ? "Actriz" : "Tercero"}
                            </span>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-sm tabular-nums">
                        <span className="text-muted-foreground">
                          {c.discountPercent}% dto ·{" "}
                        </span>
                        {c.commissionTiers?.enabled ? (
                          <span
                            className="font-semibold text-amber-500"
                            title={`Tienda: ${c.commissionPercent}% · Suscripciones: Mes 1 / M2-6 / M7-12 / M13+`}
                          >
                            Escalonada ({formatCommissionTiersCompact(c.commissionTiers)})
                          </span>
                        ) : (
                          <span className="font-semibold text-emerald-500">
                            {c.commissionPercent}% fijo
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        {c.continueRecurringOnDisable ? (
                          <Badge variant="outline">Continúan</Badge>
                        ) : (
                          <Badge variant="secondary">Se detienen</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-sm">
                        {c.usedCount}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-sm">
                        {formatEuro(c.totalRevenue)}
                      </TableCell>
                      <TableCell>
                        <Switch
                          checked={c.isActive}
                          onCheckedChange={() => toggleCodeActive(c.id, c.isActive)}
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Copiar enlace ?ref="
                            onClick={() => copyShareLink(c.code)}
                          >
                            <IconCopy className="size-4" />
                          </Button>
                          <Button variant="ghost" size="icon" asChild>
                            <Link
                              href={`/admin/referidos/${c.id}`}
                              title="Editar y métricas"
                            >
                              <IconExternalLink className="size-4" />
                            </Link>
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDeleteCode(c.id)}
                          >
                            <IconTrash className="size-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="applications">
          <AffiliateApplicationsTab
            onPendingCountChange={setPendingApplicationsCount}
            onApproved={fetchDashboard}
          />
        </TabsContent>

        <TabsContent value="payouts">
          <Card>
            <CardHeader>
              <CardTitle>Cola de solicitudes y pagos</CardTitle>
              <CardDescription>
                Flujo recomendado: confirma la solicitud en 2–3 días y registra el
                pago realizado en máx. 5–7 días.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Creadora / Titular</TableHead>
                    <TableHead>Método y datos</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">Importe</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {!dashboard?.payouts.length ? (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="text-center py-8 text-muted-foreground"
                      >
                        No hay solicitudes ni pagos registrados todavía
                      </TableCell>
                    </TableRow>
                  ) : (
                    dashboard.payouts.map((p) => {
                      const meta = PAYOUT_STATUS_META[p.status]
                      const busy = updatingPayoutId === p.id
                      return (
                        <TableRow key={p.id}>
                          <TableCell className="text-xs tabular-nums">
                            <div>
                              {new Date(p.requestedAt).toLocaleDateString("es-ES")}
                            </div>
                            {p.paidAt && (
                              <div className="text-emerald-500">
                                Pagado:{" "}
                                {new Date(p.paidAt).toLocaleDateString("es-ES")}
                              </div>
                            )}
                          </TableCell>
                          <TableCell>
                            {p.performerId ? (
                              <Link
                                href={`/admin/referidos/actrices/${p.performerId}`}
                                className="font-medium text-sm hover:underline"
                              >
                                {p.ownerName}
                              </Link>
                            ) : (
                              <span className="font-medium text-sm">
                                {p.ownerName}
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-xs">
                            <div className="font-medium">
                              {p.paymentMethod || "—"}
                            </div>
                            <div className="text-muted-foreground max-w-[240px] truncate">
                              {p.paymentDetails || p.reference || "—"}
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className={meta.tone}>
                              {meta.label}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right font-semibold tabular-nums">
                            {formatEuro(p.amount)}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1.5">
                              {p.status === "REQUESTED" && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busy}
                                  onClick={() => updatePayoutStatus(p.id, "APPROVED")}
                                >
                                  <IconCheck className="mr-1 size-3.5" />
                                  Confirmar
                                </Button>
                              )}
                              {(p.status === "REQUESTED" ||
                                p.status === "APPROVED") && (
                                <>
                                  <Button
                                    size="sm"
                                    disabled={busy}
                                    onClick={() => {
                                      setPayoutReference(p.reference || "")
                                      setPayoutActionTarget({
                                        payout: p,
                                        mode: "PAID",
                                      })
                                    }}
                                  >
                                    <IconCash className="mr-1 size-3.5" />
                                    Marcar pagado
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    disabled={busy}
                                    onClick={() => {
                                      setRejectionReason("")
                                      setPayoutActionTarget({
                                        payout: p,
                                        mode: "REJECTED",
                                      })
                                    }}
                                  >
                                    <IconX className="size-4 text-rose-500" />
                                  </Button>
                                </>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="settings">
          <Card className="max-w-xl">
            <CardHeader>
              <CardTitle>Reglas de liquidación y garantía</CardTitle>
              <CardDescription>
                Controla el mínimo retirable y los días de garantía antes de liberar las
                comisiones en /creadoras (protección frente a reembolsos y contracargos).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={saveSettings} className="space-y-5">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">
                    Mínimo de retirada (€)
                  </label>
                  <Input
                    type="number"
                    min="0"
                    max="10000"
                    step="1"
                    value={minPayoutInput}
                    onChange={(e) => setMinPayoutInput(e.target.value)}
                    className="max-w-[180px] tabular-nums"
                  />
                  <p className="text-xs text-muted-foreground">
                    Cantidad mínima de saldo disponible para solicitar pago (ej. 50 €, 100 €, o 0 € sin mínimo).
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-medium">
                    Periodo de garantía (días)
                  </label>
                  <Input
                    type="number"
                    min="0"
                    max="90"
                    step="1"
                    value={warrantyHoldDaysInput}
                    onChange={(e) => setWarrantyHoldDaysInput(e.target.value)}
                    className="max-w-[180px] tabular-nums"
                  />
                  <p className="text-xs text-muted-foreground">
                    Días naturales que cada comisión permanece «En garantía» tras el cobro antes de pasar a Saldo Disponible (por defecto 15 días; 0 = inmediato).
                  </p>
                </div>

                <Button type="submit" disabled={savingSettings}>
                  {savingSettings && (
                    <IconLoader2 className="mr-2 size-4 animate-spin" />
                  )}
                  Guardar configuración
                </Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Mark Paid / Reject Dialog */}
      <Dialog
        open={Boolean(payoutActionTarget)}
        onOpenChange={(open) => !open && setPayoutActionTarget(null)}
      >
        <DialogContent className="max-w-md text-foreground">
          <DialogHeader>
            <DialogTitle>
              {payoutActionTarget?.mode === "PAID"
                ? "Confirmar pago realizado"
                : "Rechazar solicitud de pago"}
            </DialogTitle>
            <DialogDescription>
              {payoutActionTarget?.payout.ownerName} ·{" "}
              {formatEuro(payoutActionTarget?.payout.amount ?? 0)}
            </DialogDescription>
          </DialogHeader>

          {payoutActionTarget?.mode === "PAID" ? (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">
                  Referencia / justificante de transferencia
                </label>
                <Input
                  value={payoutReference}
                  onChange={(e) => setPayoutReference(e.target.value)}
                  placeholder="Ej: TRF-2026-0041 · Transferencia IBAN"
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => setPayoutActionTarget(null)}
                >
                  Cancelar
                </Button>
                <Button
                  disabled={Boolean(updatingPayoutId)}
                  onClick={() =>
                    updatePayoutStatus(payoutActionTarget.payout.id, "PAID", {
                      reference: payoutReference,
                    })
                  }
                >
                  Guardar como pagado
                </Button>
              </div>
            </div>
          ) : payoutActionTarget ? (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">
                  Motivo (visible para la creadora)
                </label>
                <Textarea
                  rows={3}
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="Ej: Revisa el IBAN indicado en ajustes y vuelve a solicitarlo."
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => setPayoutActionTarget(null)}
                >
                  Cancelar
                </Button>
                <Button
                  variant="destructive"
                  disabled={Boolean(updatingPayoutId)}
                  onClick={() =>
                    updatePayoutStatus(payoutActionTarget.payout.id, "REJECTED", {
                      rejectionReason,
                    })
                  }
                >
                  Rechazar solicitud
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function AdminKpiCard({
  label,
  value,
  sub,
}: {
  label: string
  value: string
  sub: string
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground uppercase tracking-wide">
          {label}
        </p>
        <p className="text-2xl font-bold mt-2 tabular-nums">{value}</p>
        <p className="text-xs text-muted-foreground mt-1">{sub}</p>
      </CardContent>
    </Card>
  )
}
