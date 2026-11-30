"use client"

import * as React from "react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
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
import { Textarea } from "@/components/ui/textarea"
import { PeriodFilterBar } from "@/components/referrals/period-filter-bar"
import { ReferralAnalyticsCharts } from "@/components/referrals/referral-analytics-charts"
import {
  formatEuro,
  PAYOUT_STATUS_META,
  type DatePresetValue,
  type PayoutRow,
  type ReferralDashboardPayload,
} from "@/components/referrals/types"
import { toast } from "sonner"
import {
  IconArrowLeft,
  IconLoader2,
  IconUserEdit,
  IconExternalLink,
  IconCopy,
  IconCash,
  IconCheck,
  IconX,
  IconPlus,
} from "@tabler/icons-react"

interface PerformerSummary {
  id: string
  name: string
  slug: string
  profileImage: string | null
  verified: boolean
  portalEmail: string | null
  portalActive: boolean
  hasPortalPassword: boolean
  portalPayoutMethod: string | null
  portalPayoutDetails: string | null
}

type PerformerDashboardResponse = ReferralDashboardPayload & {
  performer: PerformerSummary
}

export default function AdminPerformerReferralDashboardPage() {
  const router = useRouter()
  const params = useParams<{ performerId: string }>()
  const performerId = params.performerId

  const [data, setData] = React.useState<PerformerDashboardResponse | null>(null)
  const [loading, setLoading] = React.useState(true)

  const [preset, setPreset] = React.useState<DatePresetValue>("30d")
  const [from, setFrom] = React.useState("")
  const [to, setTo] = React.useState("")
  const [conversionType, setConversionType] = React.useState("all")

  // Manual payout dialog
  const [manualPayoutOpen, setManualPayoutOpen] = React.useState(false)
  const [manualAmount, setManualAmount] = React.useState("")
  const [manualMethod, setManualMethod] = React.useState("Transferencia bancaria")
  const [manualDetails, setManualDetails] = React.useState("")
  const [manualReference, setManualReference] = React.useState("")
  const [savingManualPayout, setSavingManualPayout] = React.useState(false)

  // Existing payout action dialog
  const [payoutActionTarget, setPayoutActionTarget] = React.useState<{
    payout: PayoutRow
    mode: "PAID" | "REJECTED"
  } | null>(null)
  const [payoutReference, setPayoutReference] = React.useState("")
  const [rejectionReason, setRejectionReason] = React.useState("")
  const [updatingPayoutId, setUpdatingPayoutId] = React.useState<string | null>(null)

  const fetchDashboard = React.useCallback(async () => {
    if (preset === "custom" && !from) return
    setLoading(true)
    try {
      const qs = new URLSearchParams({
        preset,
        conversionType,
      })
      if (preset === "custom" && from) qs.set("from", from)
      if (preset === "custom" && to) qs.set("to", to)

      const res = await fetch(
        `/api/admin/referrals/performers/${performerId}?${qs.toString()}`
      )
      const json = await res.json()
      if (res.ok && json?.performer) {
        setData(json)
      }
    } catch {
      toast.error("Error al cargar dashboard de actriz")
    } finally {
      setLoading(false)
    }
  }, [performerId, preset, from, to, conversionType])

  React.useEffect(() => {
    fetchDashboard()
  }, [fetchDashboard])

  async function toggleCodeActive(codeId: string, current: boolean) {
    try {
      const res = await fetch(`/api/admin/referral-codes/${codeId}`, {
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

  function copyShareLink(code: string) {
    const url = `${window.location.origin}/?ref=${encodeURIComponent(code)}`
    navigator.clipboard
      .writeText(url)
      .then(() => toast.success("Enlace ?ref= copiado"))
      .catch(() => toast.error("No se pudo copiar"))
  }

  async function handleCreateManualPayout(e: React.FormEvent) {
    e.preventDefault()
    const amount = Number(manualAmount)
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error("Introduce un importe válido")
      return
    }
    setSavingManualPayout(true)
    try {
      const res = await fetch("/api/admin/referral-payouts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          performerId,
          amount,
          status: "PAID",
          paymentMethod: manualMethod.trim() || null,
          paymentDetails: manualDetails.trim() || null,
          reference: manualReference.trim() || null,
        }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || "Error al registrar")
      toast.success("Pago registrado")
      setManualPayoutOpen(false)
      setManualAmount("")
      setManualReference("")
      fetchDashboard()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al registrar")
    } finally {
      setSavingManualPayout(false)
    }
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
      if (!res.ok) throw new Error()
      toast.success("Liquidación actualizada")
      setPayoutActionTarget(null)
      setPayoutReference("")
      setRejectionReason("")
      fetchDashboard()
    } catch {
      toast.error("Error al actualizar liquidación")
    } finally {
      setUpdatingPayoutId(null)
    }
  }

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center p-12">
        <IconLoader2 className="size-8 animate-spin" />
      </div>
    )
  }

  if (!data?.performer) {
    return (
      <div className="px-4 lg:px-6 space-y-3">
        <p className="text-muted-foreground">Actriz no encontrada</p>
        <Button variant="outline" onClick={() => router.push("/admin/referidos")}>
          Volver a Referidos
        </Button>
      </div>
    )
  }

  const p = data.performer

  return (
    <div className="flex flex-col gap-6 px-4 lg:px-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => router.push("/admin/referidos")}
          >
            <IconArrowLeft className="size-4" />
          </Button>
          <Avatar className="size-12 border">
            <AvatarImage
              src={p.profileImage || undefined}
              referrerPolicy="no-referrer"
            />
            <AvatarFallback>{p.name.slice(0, 2).toUpperCase()}</AvatarFallback>
          </Avatar>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-foreground">{p.name}</h1>
              {p.portalActive && p.hasPortalPassword ? (
                <Badge variant="default">Portal activo</Badge>
              ) : p.portalActive ? (
                <Badge variant="secondary">Invitación pendiente</Badge>
              ) : (
                <Badge variant="outline">Sin portal</Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Vista 1 a 1 del Dashboard de {p.name} (incluye datos reales de clientes)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href={`/admin/actrices/${p.id}`}>
              <IconUserEdit className="mr-1.5 size-4" />
              Ficha y Acceso Portal
            </Link>
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setManualAmount(data.wallet.availableBalance.toFixed(2))
              setManualMethod(p.portalPayoutMethod || "Transferencia bancaria")
              setManualDetails(p.portalPayoutDetails || "")
              setManualPayoutOpen(true)
            }}
          >
            <IconPlus className="mr-1.5 size-4" />
            Registrar pago manual
          </Button>
        </div>
      </div>

      {/* Wallet Card */}
      <Card>
        <CardContent className="p-5 grid grid-cols-2 sm:grid-cols-5 gap-4">
          <div>
            <p className="text-xs text-muted-foreground uppercase">Acumulado histórico</p>
            <p className="text-xl font-bold mt-1 tabular-nums">
              {formatEuro(data.wallet.lifetimeCommission)}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground uppercase">Solicitado</p>
            <p className="text-xl font-bold mt-1 tabular-nums text-amber-500">
              {formatEuro(data.wallet.requestedAmount)}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground uppercase">Confirmado (en pago)</p>
            <p className="text-xl font-bold mt-1 tabular-nums text-sky-500">
              {formatEuro(data.wallet.approvedAmount)}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground uppercase">Ya pagado</p>
            <p className="text-xl font-bold mt-1 tabular-nums text-emerald-500">
              {formatEuro(data.wallet.paidAmount)}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground uppercase">Disponible ahora</p>
            <p className="text-xl font-bold mt-1 tabular-nums">
              {formatEuro(data.wallet.availableBalance)}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Filters */}
      <PeriodFilterBar
        preset={preset}
        onPresetChange={setPreset}
        from={from}
        to={to}
        onFromChange={setFrom}
        onToChange={setTo}
        conversionType={conversionType}
        onConversionTypeChange={setConversionType}
      />

      {/* Period KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground uppercase">Ingresos (periodo)</p>
            <p className="text-2xl font-bold mt-1 tabular-nums">
              {formatEuro(data.summary.revenue)}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {data.summary.conversions} confirmadas · {data.summary.refundedCount} reembolsos
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground uppercase">Comisión (periodo)</p>
            <p className="text-2xl font-bold mt-1 tabular-nums text-emerald-500">
              {formatEuro(data.summary.commissionEarned)}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Descuentos aplicados: {formatEuro(data.summary.discountsGiven)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground uppercase">
              Suscripciones y tienda
            </p>
            <p className="text-2xl font-bold mt-1 tabular-nums">
              {data.summary.newSubCount} + {data.summary.renewalCount}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {data.summary.newSubCount} nuevas · {data.summary.renewalCount} renov. ·{" "}
              {data.summary.shopCount} tienda
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground uppercase">Clicks y conversión</p>
            <p className="text-2xl font-bold mt-1 tabular-nums">
              {data.summary.clicks.toLocaleString("es-ES")}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Conversión: {data.summary.conversionRate.toFixed(1)}%
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Charts */}
      <ReferralAnalyticsCharts
        series={data.series}
        rangeLabel={data.range.label}
      />

      {/* Codes Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Códigos de {p.name}</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Código</TableHead>
                <TableHead>Dto. / Comisión</TableHead>
                <TableHead>Renov. si se pausa</TableHead>
                <TableHead className="text-right">Usos</TableHead>
                <TableHead className="text-right">Ingresos</TableHead>
                <TableHead>Activo</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.codes.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={7}
                    className="text-center py-6 text-muted-foreground"
                  >
                    Esta actriz aún no tiene códigos asignados
                  </TableCell>
                </TableRow>
              ) : (
                data.codes.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-mono font-bold">
                      <Link
                        href={`/admin/referidos/${c.id}`}
                        className="hover:underline"
                      >
                        {c.code}
                      </Link>
                    </TableCell>
                    <TableCell className="text-sm tabular-nums">
                      {c.discountPercent}% dto ·{" "}
                      <strong className="text-emerald-500">
                        {c.commissionPercent}%
                      </strong>
                    </TableCell>
                    <TableCell className="text-xs">
                      {c.continueRecurringOnDisable ? (
                        <Badge variant="outline">Continúan</Badge>
                      ) : (
                        <Badge variant="secondary">Se detienen</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {c.usedCount}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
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
                          onClick={() => copyShareLink(c.code)}
                        >
                          <IconCopy className="size-4" />
                        </Button>
                        <Button variant="ghost" size="icon" asChild>
                          <Link href={`/admin/referidos/${c.id}`}>
                            <IconExternalLink className="size-4" />
                          </Link>
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Payout History */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Historial de liquidaciones</CardTitle>
          <CardDescription>
            Datos guardados por la actriz: {p.portalPayoutMethod || "Sin método"} ·{" "}
            {p.portalPayoutDetails || "—"}
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Método</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Referencia / Motivo</TableHead>
                <TableHead className="text-right">Importe</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.payouts.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={6}
                    className="text-center py-6 text-muted-foreground"
                  >
                    Sin liquidaciones registradas
                  </TableCell>
                </TableRow>
              ) : (
                data.payouts.map((po) => {
                  const meta = PAYOUT_STATUS_META[po.status]
                  const busy = updatingPayoutId === po.id
                  return (
                    <TableRow key={po.id}>
                      <TableCell className="text-xs tabular-nums">
                        {new Date(po.requestedAt).toLocaleDateString("es-ES")}
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="font-medium">{po.paymentMethod || "—"}</div>
                        <div className="text-muted-foreground">
                          {po.paymentDetails || "—"}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={meta.tone}>
                          {meta.label}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs">
                        {po.reference || po.rejectionReason || "—"}
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {formatEuro(po.amount)}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1.5">
                          {po.status === "REQUESTED" && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => updatePayoutStatus(po.id, "APPROVED")}
                            >
                              <IconCheck className="mr-1 size-3.5" />
                              Confirmar
                            </Button>
                          )}
                          {(po.status === "REQUESTED" ||
                            po.status === "APPROVED") && (
                            <>
                              <Button
                                size="sm"
                                disabled={busy}
                                onClick={() => {
                                  setPayoutReference(po.reference || "")
                                  setPayoutActionTarget({
                                    payout: po,
                                    mode: "PAID",
                                  })
                                }}
                              >
                                <IconCash className="mr-1 size-3.5" />
                                Pagado
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                onClick={() => {
                                  setRejectionReason("")
                                  setPayoutActionTarget({
                                    payout: po,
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

      {/* Un-anonymized Conversions */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Conversiones detalladas ({data.conversions.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Código</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Cliente (real)</TableHead>
                <TableHead>Detalle</TableHead>
                <TableHead className="text-right">Importe</TableHead>
                <TableHead className="text-right">Comisión</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.conversions.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={7}
                    className="text-center py-8 text-muted-foreground"
                  >
                    Sin conversiones en este periodo
                  </TableCell>
                </TableRow>
              ) : (
                data.conversions.map((c) => {
                  const refunded = c.status === "REFUNDED"
                  return (
                    <TableRow
                      key={c.id}
                      className={refunded ? "opacity-60" : undefined}
                    >
                      <TableCell className="text-xs tabular-nums">
                        {new Date(c.createdAt).toLocaleString("es-ES")}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{c.code}</TableCell>
                      <TableCell>
                        {refunded ? (
                          <Badge variant="destructive">Reembolsado</Badge>
                        ) : c.type === "SHOP_PURCHASE" ? (
                          <Badge variant="outline">Tienda</Badge>
                        ) : c.isRenewal ? (
                          <Badge variant="secondary">Renovación</Badge>
                        ) : (
                          <Badge variant="default">Nueva sub</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-sm">{c.customerLabel}</TableCell>
                      <TableCell className="text-sm">
                        {c.orderId ? (
                          <Link
                            href={`/admin/orders/${c.orderId}`}
                            className="hover:underline font-mono"
                          >
                            {c.detailLabel}
                          </Link>
                        ) : (
                          c.detailLabel
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatEuro(c.amount)}
                      </TableCell>
                      <TableCell
                        className={`text-right font-semibold tabular-nums ${
                          refunded ? "line-through text-rose-500" : "text-emerald-500"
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
        </CardContent>
      </Card>

      {/* Manual Payout Modal */}
      <Dialog open={manualPayoutOpen} onOpenChange={setManualPayoutOpen}>
        <DialogContent className="max-w-md text-foreground">
          <DialogHeader>
            <DialogTitle>Registrar pago manual a {p.name}</DialogTitle>
            <DialogDescription>
              Útil si ya realizaste la transferencia fuera de solicitud previa.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateManualPayout} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Importe (€)</label>
              <Input
                type="number"
                step="0.01"
                min="0.01"
                value={manualAmount}
                onChange={(e) => setManualAmount(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Método</label>
              <Input
                value={manualMethod}
                onChange={(e) => setManualMethod(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Datos / Cuenta</label>
              <Input
                value={manualDetails}
                onChange={(e) => setManualDetails(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Referencia</label>
              <Input
                value={manualReference}
                onChange={(e) => setManualReference(e.target.value)}
                placeholder="TRF-..."
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setManualPayoutOpen(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={savingManualPayout}>
                {savingManualPayout && (
                  <IconLoader2 className="mr-2 size-4 animate-spin" />
                )}
                Registrar como pagado
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Existing Payout Action Dialog */}
      <Dialog
        open={Boolean(payoutActionTarget)}
        onOpenChange={(open) => !open && setPayoutActionTarget(null)}
      >
        <DialogContent className="max-w-md text-foreground">
          <DialogHeader>
            <DialogTitle>
              {payoutActionTarget?.mode === "PAID"
                ? "Confirmar pago realizado"
                : "Rechazar solicitud"}
            </DialogTitle>
            <DialogDescription>
              {formatEuro(payoutActionTarget?.payout.amount ?? 0)}
            </DialogDescription>
          </DialogHeader>
          {payoutActionTarget?.mode === "PAID" ? (
            <div className="space-y-4">
              <Input
                value={payoutReference}
                onChange={(e) => setPayoutReference(e.target.value)}
                placeholder="Referencia de transferencia"
              />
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
              <Textarea
                rows={3}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="Motivo del rechazo..."
              />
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
                  Rechazar
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}
