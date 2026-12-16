"use client"

import * as React from "react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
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
import { PeriodFilterBar } from "@/components/referrals/period-filter-bar"
import { ReferralAnalyticsCharts } from "@/components/referrals/referral-analytics-charts"
import { PartnerPortalCard } from "@/components/admin/partner-portal-card"
import {
  formatEuro,
  type ConversionRow,
  type DatePresetValue,
  type SeriesPoint,
  type SubscriptionCommissionTiersConfig,
} from "@/components/referrals/types"
import {
  DEFAULT_SUBSCRIPTION_COMMISSION_TIERS,
  formatCommissionTiersCompact,
} from "@/lib/referral-tiers-shared"
import { toast } from "sonner"
import {
  IconArrowLeft,
  IconLoader2,
  IconCopy,
  IconShare,
  IconShoppingBag,
  IconReceipt,
  IconChartBar,
} from "@tabler/icons-react"

interface ReferralCode {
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

interface ConversionsResponse {
  code: {
    id: string
    code: string
    totalClicks: number
    totalRevenue: number
    usedCount: number
    commissionPercent: number
    continueRecurringOnDisable: boolean
  }
  range: {
    preset: DatePresetValue
    from: string | null
    to: string
    label: string
  }
  summary: {
    conversions: number
    shopCount: number
    subscriptionCount: number
    newSubCount: number
    renewalCount: number
    refundedCount: number
    totalRevenue: number
    clicksInRange: number
    conversionRate: number
    commissionCurrentMonth: number
    commissionPreviousMonth: number
    commissionTotal: number
  }
  series: SeriesPoint[]
  conversions: ConversionRow[]
}

export default function ReferralDetailPage() {
  const router = useRouter()
  const params = useParams<{ id: string }>()
  const id = params.id

  const [code, setCode] = React.useState<ReferralCode | null>(null)
  const [data, setData] = React.useState<ConversionsResponse | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [saving, setSaving] = React.useState(false)

  const [preset, setPreset] = React.useState<DatePresetValue>("30d")
  const [from, setFrom] = React.useState("")
  const [to, setTo] = React.useState("")

  const [form, setForm] = React.useState({
    discountPercent: "0",
    commissionPercent: "0",
    tieredEnabled: false,
    tierMonth1: String(DEFAULT_SUBSCRIPTION_COMMISSION_TIERS.month1Percent),
    tierMonths2To6: String(DEFAULT_SUBSCRIPTION_COMMISSION_TIERS.months2To6Percent),
    tierMonths7To12: String(DEFAULT_SUBSCRIPTION_COMMISSION_TIERS.months7To12Percent),
    tierMonth13Plus: String(DEFAULT_SUBSCRIPTION_COMMISSION_TIERS.month13PlusPercent),
    continueRecurringOnDisable: true,
    partnerName: "",
    label: "",
    isActive: true,
    maxUses: "",
    startDate: "",
    endDate: "",
  })

  const fetchAll = React.useCallback(async () => {
    if (preset === "custom" && !from) return
    setLoading(true)
    try {
      const qs = new URLSearchParams({ preset })
      if (preset === "custom" && from) qs.set("from", from)
      if (preset === "custom" && to) qs.set("to", to)

      const [c, conv] = await Promise.all([
        fetch(`/api/admin/referral-codes/${id}`).then((r) => r.json()),
        fetch(`/api/admin/referral-codes/${id}/conversions?${qs.toString()}`).then(
          (r) => r.json()
        ),
      ])
      if (c?.code) {
        setCode(c.code)
        const tiers: SubscriptionCommissionTiersConfig =
          c.code.commissionTiers ?? DEFAULT_SUBSCRIPTION_COMMISSION_TIERS
        setForm({
          discountPercent: String(c.code.discountPercent ?? 0),
          commissionPercent: String(c.code.commissionPercent ?? 0),
          tieredEnabled: Boolean(tiers.enabled),
          tierMonth1: String(tiers.month1Percent),
          tierMonths2To6: String(tiers.months2To6Percent),
          tierMonths7To12: String(tiers.months7To12Percent),
          tierMonth13Plus: String(tiers.month13PlusPercent),
          continueRecurringOnDisable: Boolean(c.code.continueRecurringOnDisable ?? true),
          partnerName: c.code.partnerName ?? "",
          label: c.code.label ?? "",
          isActive: c.code.isActive,
          maxUses: c.code.maxUses ? String(c.code.maxUses) : "",
          startDate: c.code.startDate ? c.code.startDate.split("T")[0] : "",
          endDate: c.code.endDate ? c.code.endDate.split("T")[0] : "",
        })
      }
      if (conv?.summary) setData(conv)
    } catch {
      toast.error("Error al cargar")
    } finally {
      setLoading(false)
    }
  }, [id, preset, from, to])

  React.useEffect(() => {
    fetchAll()
  }, [fetchAll])

  async function handleSave() {
    setSaving(true)
    try {
      const res = await fetch(`/api/admin/referral-codes/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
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
          partnerName:
            code?.ownerType === "partner"
              ? form.partnerName.trim() || null
              : undefined,
          label: form.label.trim() || null,
          isActive: form.isActive,
          maxUses: form.maxUses ? parseInt(form.maxUses, 10) : null,
          startDate: form.startDate || null,
          endDate: form.endDate || null,
        }),
      })
      if (!res.ok) throw new Error()
      toast.success("Cambios guardados")
      fetchAll()
    } catch {
      toast.error("Error al guardar")
    } finally {
      setSaving(false)
    }
  }

  function copyLink() {
    if (!code) return
    const url = `${window.location.origin}/?ref=${encodeURIComponent(code.code)}`
    navigator.clipboard
      .writeText(url)
      .then(() => toast.success("Enlace copiado"))
      .catch(() => toast.error("No se pudo copiar"))
  }

  function copyShareMessage() {
    if (!code) return
    const url = `${window.location.origin}/?ref=${encodeURIComponent(code.code)}`
    const message =
      code.discountPercent > 0
        ? `¡Entra a Bukkakery desde mi enlace y llévate un ${code.discountPercent}% de descuento con el código ${code.code}! 👉 ${url}`
        : `Descubre Bukkakery desde mi enlace exclusivo 👉 ${url}`
    navigator.clipboard
      .writeText(message)
      .then(() => toast.success("Mensaje promocional copiado"))
      .catch(() => toast.error("No se pudo copiar"))
  }

  if (loading && !code) {
    return (
      <div className="flex items-center justify-center p-12">
        <IconLoader2 className="size-8 animate-spin" />
      </div>
    )
  }

  if (!code) {
    return (
      <div className="px-4 lg:px-6">
        <p className="text-muted-foreground">Código no encontrado</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6 px-4 lg:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => router.push("/admin/referidos")}
          >
            <IconArrowLeft className="size-4" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-foreground font-mono">
              {code.code}
            </h1>
            <p className="text-muted-foreground text-sm">
              {code.ownerType === "performer" ? "Modelo: " : "Tercero: "}
              {code.ownerType === "performer" && code.performer ? (
                <Link
                  href={`/admin/referidos/actrices/${code.performer.id}`}
                  className="hover:underline text-foreground font-medium"
                >
                  {code.ownerName}
                </Link>
              ) : (
                <span className="text-foreground">{code.ownerName}</span>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {code.performer && (
            <Button variant="outline" asChild>
              <Link href={`/admin/referidos/actrices/${code.performer.id}`}>
                <IconChartBar className="mr-2 size-4" />
                Dashboard 1 a 1 ({code.performer.name})
              </Link>
            </Button>
          )}
          <Button variant="outline" onClick={copyLink}>
            <IconCopy className="mr-2 size-4" />
            Copiar enlace ?ref=
          </Button>
          <Button variant="outline" onClick={copyShareMessage}>
            <IconShare className="mr-2 size-4" />
            Copiar mensaje
          </Button>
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
      />

      {/* Métricas */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <MetricCard label="Conversiones (periodo)" value={data?.summary.conversions ?? 0} />
        <MetricCard
          label="Pedidos tienda"
          value={data?.summary.shopCount ?? 0}
          icon={<IconShoppingBag className="size-5" />}
        />
        <MetricCard
          label="Subs (Nuevas + Renov.)"
          value={`${data?.summary.newSubCount ?? 0} + ${data?.summary.renewalCount ?? 0}`}
          icon={<IconReceipt className="size-5" />}
        />
        <MetricCard
          label="Ingresos (periodo)"
          value={formatEuro(data?.summary.totalRevenue ?? 0)}
        />
        <MetricCard
          label="Clicks (?ref= periodo)"
          value={data?.summary.clicksInRange ?? code.totalClicks}
        />
        <MetricCard label="Usos confirmados (total)" value={code.usedCount} />
        <MetricCard
          label="Límite"
          value={code.maxUses ? `${code.usedCount}/${code.maxUses}` : "∞"}
        />
        <MetricCard
          label="Estado"
          value={
            code.isActive ? (
              <Badge variant="default">Activo</Badge>
            ) : (
              <Badge variant="secondary">Inactivo</Badge>
            )
          }
        />
      </div>

      {/* Comisiones */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <MetricCard
          label="% Comisión"
          value={
            form.tieredEnabled
              ? formatCommissionTiersCompact({
                  enabled: true,
                  month1Percent: Number(form.tierMonth1) || 0,
                  months2To6Percent: Number(form.tierMonths2To6) || 0,
                  months7To12Percent: Number(form.tierMonths7To12) || 0,
                  month13PlusPercent: Number(form.tierMonth13Plus) || 0,
                })
              : `${Number(form.commissionPercent) || code.commissionPercent || 0} % fijo`
          }
        />
        <MetricCard
          label="Comisión mes actual"
          value={formatEuro(data?.summary.commissionCurrentMonth ?? 0)}
        />
        <MetricCard
          label="Comisión mes anterior"
          value={formatEuro(data?.summary.commissionPreviousMonth ?? 0)}
        />
        <MetricCard
          label="Comisión (periodo)"
          value={formatEuro(data?.summary.commissionTotal ?? 0)}
        />
      </div>

      {data && (
        <ReferralAnalyticsCharts
          series={data.series}
          rangeLabel={data.range.label}
        />
      )}

      {code.ownerType === "partner" && (
        <PartnerPortalCard
          referralCodeId={code.id}
          partnerName={code.ownerName}
        />
      )}

      {/* Edit form */}
      <Card>
        <CardHeader>
          <CardTitle>Configuración</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {code.ownerType === "partner" && (
              <div className="md:col-span-2">
                <label className="text-sm font-medium">Nombre del tercero</label>
                <Input
                  value={form.partnerName}
                  onChange={(e) =>
                    setForm({ ...form, partnerName: e.target.value })
                  }
                  placeholder="Nombre del representante / agencia"
                  maxLength={120}
                />
              </div>
            )}
            <div>
              <label className="text-sm font-medium">Descuento (%)</label>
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
              <label className="text-sm font-medium">Comisión creador (%)</label>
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
            <div>
              <label className="text-sm font-medium">Etiqueta visible</label>
              <Input
                value={form.label}
                onChange={(e) => setForm({ ...form, label: e.target.value })}
                placeholder="Cupón creadora Alexa"
                maxLength={80}
              />
            </div>
            <div>
              <label className="text-sm font-medium">Usos máximos</label>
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
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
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

            <div className="md:col-span-2 rounded-md border p-3 bg-muted/30 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium">
                    Comisión escalonada por antigüedad (suscripciones)
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Desactivado = % fijo ({form.commissionPercent || "0"}%) en altas y renovaciones.
                    Activado = aplica los porcentajes por mes del suscriptor (las compras en tienda mantienen el % base).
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
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">
                      Mes 1 (alta) (%)
                    </label>
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      value={form.tierMonth1}
                      onChange={(e) =>
                        setForm({ ...form, tierMonth1: e.target.value })
                      }
                      className="tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">
                      Meses 2 a 6 (%)
                    </label>
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      value={form.tierMonths2To6}
                      onChange={(e) =>
                        setForm({ ...form, tierMonths2To6: e.target.value })
                      }
                      className="tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">
                      Meses 7 a 12 (%)
                    </label>
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      value={form.tierMonths7To12}
                      onChange={(e) =>
                        setForm({ ...form, tierMonths7To12: e.target.value })
                      }
                      className="tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">
                      Mes 13+ (%)
                    </label>
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      value={form.tierMonth13Plus}
                      onChange={(e) =>
                        setForm({ ...form, tierMonth13Plus: e.target.value })
                      }
                      className="tabular-nums"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="md:col-span-2 rounded-md border p-3 bg-muted/30 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium">
                  Mantener comisiones en renovaciones al pausar o caducar
                </p>
                <p className="text-xs text-muted-foreground">
                  Si está activado, los usuarios ya suscritos con este código
                  seguirán generando comisión en sus renovaciones aunque pauses o
                  caduque esta promoción.
                </p>
              </div>
              <Switch
                checked={form.continueRecurringOnDisable}
                onCheckedChange={(v) =>
                  setForm({ ...form, continueRecurringOnDisable: v })
                }
              />
            </div>

            <div className="flex items-center gap-2">
              <Switch
                checked={form.isActive}
                onCheckedChange={(v) => setForm({ ...form, isActive: v })}
              />
              <label className="text-sm font-medium">Código activo</label>
            </div>
          </div>
          <div className="flex justify-end">
            <Button onClick={handleSave} disabled={saving}>
              {saving && <IconLoader2 className="mr-2 size-4 animate-spin" />}
              Guardar cambios
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Conversiones */}
      <Card>
        <CardHeader>
          <CardTitle>Conversiones del periodo</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead>Detalle</TableHead>
                <TableHead className="text-right">Importe</TableHead>
                <TableHead className="text-right">Descuento</TableHead>
                <TableHead className="text-right">Comisión</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!data?.conversions.length ? (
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
                      <TableCell className="text-right tabular-nums text-muted-foreground">
                        {c.discountAmount > 0
                          ? `-${formatEuro(c.discountAmount)}`
                          : "—"}
                      </TableCell>
                      <TableCell
                        className={`text-right font-semibold tabular-nums ${
                          refunded ? "line-through text-rose-500" : "text-emerald-500"
                        }`}
                      >
                        {c.commissionAmount > 0 ? formatEuro(c.commissionAmount) : "—"}
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}

function MetricCard({
  label,
  value,
  icon,
}: {
  label: string
  value: React.ReactNode
  icon?: React.ReactNode
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-center justify-between">
          <p className="text-xs text-muted-foreground uppercase tracking-wide">
            {label}
          </p>
          {icon}
        </div>
        <p className="text-2xl font-bold mt-2 tabular-nums">{value}</p>
      </CardContent>
    </Card>
  )
}
