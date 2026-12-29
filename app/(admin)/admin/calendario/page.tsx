"use client"

import * as React from "react"
import Link from "next/link"
import { toast } from "sonner"
import {
  Calendar as CalendarIcon,
  Check,
  Download,
  ExternalLink,
  EyeOff,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Star,
  Trash2,
  Users,
} from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  type CalendarCampaignConfig,
  type CalendarLanguage,
  type CalendarOrientation,
  type CalendarPerformerPool,
  type CalendarPhotoCandidate,
  type CalendarTheme,
  type CalendarWeekStart,
} from "@/lib/calendar-config"

interface AdminCalendarResponse {
  config: CalendarCampaignConfig
  isCurrentlyActive: boolean
  stats: {
    paidCalendarsCount: number
    paidRevenue: number
    availablePerformers: number
    availablePhotos: number
  }
  pool: {
    curatedPhotos: CalendarPhotoCandidate[]
    performers: CalendarPerformerPool[]
  }
}

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`
}

export default function AdminCalendarCampaignPage() {
  const [loading, setLoading] = React.useState(true)
  const [saving, setSaving] = React.useState(false)
  const [actionLoading, setActionLoading] = React.useState<string | null>(null)
  const [previewLoading, setPreviewLoading] = React.useState(false)

  const [config, setConfig] = React.useState<CalendarCampaignConfig | null>(null)
  const [isCurrentlyActive, setIsCurrentlyActive] = React.useState(false)
  const [stats, setStats] = React.useState<AdminCalendarResponse["stats"] | null>(null)
  const [performers, setPerformers] = React.useState<CalendarPerformerPool[]>([])

  // Quick edition creation state
  const [newPerformerId, setNewPerformerId] = React.useState("")
  const [curationPerformerId, setCurationPerformerId] = React.useState("")

  // Admin test PDF options
  const [testEditionId, setTestEditionId] = React.useState<string>("auto")
  const [testOrientation, setTestOrientation] = React.useState<CalendarOrientation>("vertical")
  const [testTheme, setTestTheme] = React.useState<CalendarTheme>("noir")
  const [testLanguage, setTestLanguage] = React.useState<CalendarLanguage>("es")
  const [testWeekStart, setTestWeekStart] = React.useState<CalendarWeekStart>("monday")
  const [testDedication, setTestDedication] = React.useState("Edición Coleccionista")

  const loadData = React.useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch("/api/admin/calendar", { cache: "no-store" })
      if (!res.ok) throw new Error("Error cargando campaña")
      const data: AdminCalendarResponse = await res.json()
      setConfig(data.config)
      setIsCurrentlyActive(data.isCurrentlyActive)
      setStats(data.stats)
      setPerformers(data.pool.performers)
      if (!newPerformerId && data.pool.performers[0]) {
        setNewPerformerId(data.pool.performers[0].id)
      }
      if (!curationPerformerId && data.pool.performers[0]) {
        setCurationPerformerId(data.pool.performers[0].id)
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error cargando datos")
    } finally {
      setLoading(false)
    }
  }, [newPerformerId, curationPerformerId])

  React.useEffect(() => {
    void loadData()
  }, [loadData])

  const handleSave = async (overrideConfig?: CalendarCampaignConfig) => {
    const target = overrideConfig || config
    if (!target) return
    setSaving(true)
    try {
      const res = await fetch("/api/admin/calendar", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(target),
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || "No se pudo guardar la campaña")
        return
      }
      setConfig(data.config)
      setIsCurrentlyActive(data.isCurrentlyActive)
      toast.success("Campaña guardada y productos sincronizados con /shop")
    } catch {
      toast.error("Error de red al guardar")
    } finally {
      setSaving(false)
    }
  }

  const handleQuickAction = async (
    action: "auto_all_stars" | "create_performer_edition",
    extra?: Record<string, unknown>
  ) => {
    setActionLoading(action)
    try {
      const res = await fetch("/api/admin/calendar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || "No se pudo crear la edición")
        return
      }
      setConfig(data.config)
      toast.success("Edición creada y sincronizada en /shop")
    } catch {
      toast.error("Error creando la edición")
    } finally {
      setActionLoading(null)
    }
  }

  const handleDownloadPreviewPdf = async (override?: {
    editionId?: string
    orientation?: CalendarOrientation
    theme?: CalendarTheme
  }) => {
    setPreviewLoading(true)
    try {
      const res = await fetch("/api/admin/calendar/preview-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          editionId:
            override?.editionId ?? (testEditionId === "auto" ? null : testEditionId),
          orientation: override?.orientation ?? testOrientation,
          theme: override?.theme ?? testTheme,
          language: testLanguage,
          weekStart: testWeekStart,
          dedication: testDedication,
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        toast.error(err.error || "No se pudo generar el PDF de muestra")
        return
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `Bukkakery-Calendario-${config?.year || "2027"}-${
        override?.orientation ?? testOrientation
      }-MUESTRA.pdf`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      toast.success("PDF de muestra de 14 páginas descargado")
    } catch {
      toast.error("Error generando el PDF de muestra")
    } finally {
      setPreviewLoading(false)
    }
  }

  const toggleCuratedPhoto = (photoId: string) => {
    if (!config) return
    const exists = config.curatedPhotoIds.includes(photoId)
    setConfig({
      ...config,
      curatedPhotoIds: exists
        ? config.curatedPhotoIds.filter((id) => id !== photoId)
        : [...config.curatedPhotoIds, photoId],
    })
  }

  const toggleExcludedPhoto = (photoId: string) => {
    if (!config) return
    const exists = config.excludedPhotoIds.includes(photoId)
    setConfig({
      ...config,
      excludedPhotoIds: exists
        ? config.excludedPhotoIds.filter((id) => id !== photoId)
        : [...config.excludedPhotoIds, photoId],
    })
  }

  const toggleExcludedPerformer = (performerId: string) => {
    if (!config) return
    const exists = config.excludedPerformerIds.includes(performerId)
    setConfig({
      ...config,
      excludedPerformerIds: exists
        ? config.excludedPerformerIds.filter((id) => id !== performerId)
        : [...config.excludedPerformerIds, performerId],
    })
  }

  if (loading || !config) {
    return (
      <div className="p-6 flex items-center justify-center min-h-[400px]">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  const selectedCurationPerformer =
    performers.find((p) => p.id === curationPerformerId) || performers[0] || null

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Header & Master Campaign Switch */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <CalendarIcon className="w-5 h-5 text-[#FA4860]" />
            <h1 className="text-2xl font-bold tracking-tight">
              Campaña Calendario Digital PDF
            </h1>
            <span
              className={`text-xs font-semibold px-2 py-0.5 border ${
                isCurrentlyActive
                  ? "border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
                  : "border-muted-foreground/30 text-muted-foreground"
              }`}
            >
              {isCurrentlyActive ? "ACTIVA EN WEB" : "PAUSADA"}
            </span>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Activa campañas anuales (Año Nuevo, ediciones limitadas), gestiona ediciones oficiales,
            precios y prueba el PDF editorial de 14 páginas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="outline" size="sm" asChild>
            <Link href="/calendar" target="_blank">
              <ExternalLink className="w-4 h-4 mr-1.5" />
              Ver /calendar
            </Link>
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={previewLoading}
            onClick={() => void handleDownloadPreviewPdf()}
          >
            {previewLoading ? (
              <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
            ) : (
              <Download className="w-4 h-4 mr-1.5" />
            )}
            PDF de muestra
          </Button>
          <Button size="sm" disabled={saving} onClick={() => void handleSave()}>
            {saving ? (
              <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
            ) : (
              <Save className="w-4 h-4 mr-1.5" />
            )}
            Guardar y sincronizar
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Año de campaña</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{config.year}</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {config.editions.filter((e) => e.enabled).length} ediciones activas + Personalizado
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Calendarios vendidos</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {stats?.paidCalendarsCount ?? 0}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Pedidos digitales pagados
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Ingresos digitales</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {(stats?.paidRevenue ?? 0).toFixed(2)} €
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            100% margen · sin envío físico
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Archivo fotográfico</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {stats?.availablePhotos ?? 0}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            {stats?.availablePerformers ?? 0} actrices · {config.curatedPhotoIds.length} destacadas
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="campaign" className="space-y-5">
        <TabsList>
          <TabsTrigger value="campaign">Campaña, Precios y Banners</TabsTrigger>
          <TabsTrigger value="editions">
            Ediciones Oficiales ({config.editions.length})
          </TabsTrigger>
          <TabsTrigger value="curation">
            Curación de Fotos ({config.curatedPhotoIds.length})
          </TabsTrigger>
          <TabsTrigger value="preview">Prueba PDF (14 págs.)</TabsTrigger>
        </TabsList>

        {/* TAB 1: CAMPAIGN, PRICING & BANNERS */}
        <TabsContent value="campaign" className="space-y-5">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <CardTitle>Estado de la Campaña</CardTitle>
                  <CardDescription>
                    Al activar, el estudio /calendar, los banners y las fichas digitales en /shop se
                    publican automáticamente. Al desactivar, pasan a borrador sin afectar descargas
                    previas.
                  </CardDescription>
                </div>
                <Switch
                  checked={config.enabled}
                  onCheckedChange={(checked) => setConfig({ ...config, enabled: checked })}
                />
              </div>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="cal-year">Año del calendario</Label>
                <Input
                  id="cal-year"
                  type="number"
                  min={2024}
                  max={2040}
                  value={config.year}
                  onChange={(e) =>
                    setConfig({ ...config, year: Number(e.target.value) || config.year })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cal-starts">Inicio programado (opcional)</Label>
                <Input
                  id="cal-starts"
                  type="datetime-local"
                  value={toDatetimeLocalValue(config.startsAt)}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      startsAt: e.target.value ? new Date(e.target.value).toISOString() : null,
                    })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cal-ends">Fin programado (opcional)</Label>
                <Input
                  id="cal-ends"
                  type="datetime-local"
                  value={toDatetimeLocalValue(config.endsAt)}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      endsAt: e.target.value ? new Date(e.target.value).toISOString() : null,
                    })
                  }
                />
              </div>

              <div className="md:col-span-3 space-y-1.5">
                <Label htmlFor="cal-title">Título editorial de campaña</Label>
                <Input
                  id="cal-title"
                  value={config.campaignTitle}
                  onChange={(e) => setConfig({ ...config, campaignTitle: e.target.value })}
                />
              </div>
              <div className="md:col-span-3 space-y-1.5">
                <Label htmlFor="cal-sub">Subtítulo / descripción en /calendar</Label>
                <Textarea
                  id="cal-sub"
                  rows={2}
                  value={config.campaignSubtitle}
                  onChange={(e) => setConfig({ ...config, campaignSubtitle: e.target.value })}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Precios y Formatos Permitidos</CardTitle>
              <CardDescription>
                Los suscriptores VIP con descuento en tienda reciben automáticamente su porcentaje
                de ahorro sobre estos precios.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="cal-base">Precio base ediciones (€)</Label>
                  <Input
                    id="cal-base"
                    type="number"
                    step="0.10"
                    min={1}
                    value={config.basePrice}
                    onChange={(e) =>
                      setConfig({ ...config, basePrice: Number(e.target.value) || 0 })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cal-sup">Suplemento personalizado (€)</Label>
                  <Input
                    id="cal-sup"
                    type="number"
                    step="0.10"
                    min={0}
                    value={config.customSupplement}
                    onChange={(e) =>
                      setConfig({ ...config, customSupplement: Number(e.target.value) || 0 })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Precio final Personalizado</Label>
                  <div className="h-10 px-3 border flex items-center text-sm font-semibold tabular-nums bg-muted/40">
                    {(config.basePrice + config.customSupplement).toFixed(2)} €
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t">
                <div className="flex items-center justify-between p-3 border">
                  <div>
                    <div className="text-sm font-medium">Permitir A4 Vertical Editorial</div>
                    <div className="text-xs text-muted-foreground">Estilo revista de colección</div>
                  </div>
                  <Switch
                    checked={config.allowVertical}
                    onCheckedChange={(checked) => setConfig({ ...config, allowVertical: checked })}
                  />
                </div>
                <div className="flex items-center justify-between p-3 border">
                  <div>
                    <div className="text-sm font-medium">Permitir A4 Apaisado</div>
                    <div className="text-xs text-muted-foreground">Estilo escritorio / pared</div>
                  </div>
                  <Switch
                    checked={config.allowHorizontal}
                    onCheckedChange={(checked) =>
                      setConfig({ ...config, allowHorizontal: checked })
                    }
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Banners Promocionales</CardTitle>
              <CardDescription>
                Franja editorial discreta visible únicamente cuando la campaña esté activa.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex items-center justify-between p-3 border">
                  <Label>Mostrar banner en Home</Label>
                  <Switch
                    checked={config.showHomeBanner}
                    onCheckedChange={(checked) => setConfig({ ...config, showHomeBanner: checked })}
                  />
                </div>
                <div className="flex items-center justify-between p-3 border">
                  <Label>Mostrar banner en /shop</Label>
                  <Switch
                    checked={config.showShopBanner}
                    onCheckedChange={(checked) => setConfig({ ...config, showShopBanner: checked })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <Label>Etiqueta corta</Label>
                  <Input
                    value={config.bannerEyebrow}
                    onChange={(e) => setConfig({ ...config, bannerEyebrow: e.target.value })}
                  />
                </div>
                <div className="md:col-span-2 space-y-1.5">
                  <Label>Titular del banner</Label>
                  <Input
                    value={config.bannerHeadline}
                    onChange={(e) => setConfig({ ...config, bannerHeadline: e.target.value })}
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: OFFICIAL EDITIONS */}
        <TabsContent value="editions" className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Generación Rápida de Ediciones Oficiales</CardTitle>
              <CardDescription>
                Crea ediciones listas para vender en un clic; cada edición se sincroniza también
                como producto digital en /shop.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col md:flex-row gap-3">
              <Button
                variant="default"
                disabled={actionLoading !== null}
                onClick={() => void handleQuickAction("auto_all_stars")}
              >
                {actionLoading === "auto_all_stars" ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4 mr-2" />
                )}
                Crear Edición All-Stars (12 actrices)
              </Button>

              <div className="flex flex-1 gap-2">
                <Select value={newPerformerId} onValueChange={setNewPerformerId}>
                  <SelectTrigger className="flex-1">
                    <SelectValue placeholder="Elegir actriz para edición monográfica" />
                  </SelectTrigger>
                  <SelectContent>
                    {performers.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name} ({p.photoCount} fotos)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  disabled={!newPerformerId || actionLoading !== null}
                  onClick={() =>
                    void handleQuickAction("create_performer_edition", {
                      performerId: newPerformerId,
                    })
                  }
                >
                  {actionLoading === "create_performer_edition" ? (
                    <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  ) : (
                    <Plus className="w-4 h-4 mr-1.5" />
                  )}
                  Crear Monográfica
                </Button>
              </div>
            </CardContent>
          </Card>

          <div className="space-y-3">
            {config.editions.length === 0 ? (
              <Card>
                <CardContent className="py-10 text-center text-sm text-muted-foreground">
                  Aún no has creado ediciones oficiales. Usa los botones superiores para generar una
                  Edición All-Stars o una Edición Monográfica en un clic.
                </CardContent>
              </Card>
            ) : (
              config.editions.map((ed, idx) => (
                <Card key={ed.id}>
                  <CardContent className="pt-6 flex flex-col md:flex-row gap-4 items-start">
                    {ed.coverImageUrl && (
                      <img
                        src={ed.coverImageUrl}
                        alt={ed.title}
                        className="w-20 h-28 object-cover shrink-0 border"
                      />
                    )}
                    <div className="flex-1 space-y-3 w-full">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div className="md:col-span-2 space-y-1">
                          <Label className="text-xs">Título de edición</Label>
                          <Input
                            value={ed.title}
                            onChange={(e) => {
                              const next = [...config.editions]
                              next[idx] = { ...ed, title: e.target.value }
                              setConfig({ ...config, editions: next })
                            }}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">
                            Precio especial (€, vacío = {config.basePrice.toFixed(2)}€)
                          </Label>
                          <Input
                            type="number"
                            step="0.10"
                            placeholder={`${config.basePrice.toFixed(2)}`}
                            value={ed.priceOverride ?? ""}
                            onChange={(e) => {
                              const next = [...config.editions]
                              next[idx] = {
                                ...ed,
                                priceOverride: e.target.value ? Number(e.target.value) : null,
                              }
                              setConfig({ ...config, editions: next })
                            }}
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Subtítulo editorial</Label>
                        <Input
                          value={ed.subtitle}
                          onChange={(e) => {
                            const next = [...config.editions]
                            next[idx] = { ...ed, subtitle: e.target.value }
                            setConfig({ ...config, editions: next })
                          }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div className="flex items-center gap-4 text-xs text-muted-foreground">
                          <span>
                            {ed.mode === "performer"
                              ? `Monográfica · ${ed.performerName || "Actriz"}`
                              : "Colección Multi-Actriz"}
                          </span>
                          <span>·</span>
                          <span>{ed.slots.length} láminas</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="flex items-center gap-2 mr-2">
                            <Label className="text-xs">Visible</Label>
                            <Switch
                              checked={ed.enabled}
                              onCheckedChange={(checked) => {
                                const next = [...config.editions]
                                next[idx] = { ...ed, enabled: checked }
                                setConfig({ ...config, editions: next })
                              }}
                            />
                          </div>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={previewLoading}
                            onClick={() => void handleDownloadPreviewPdf({ editionId: ed.id })}
                          >
                            <Download className="w-3.5 h-3.5 mr-1" />
                            PDF
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-destructive hover:text-destructive"
                            onClick={() => {
                              setConfig({
                                ...config,
                                editions: config.editions.filter((x) => x.id !== ed.id),
                              })
                            }}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </TabsContent>

        {/* TAB 3: PHOTO CURATION & EXCLUSIONS */}
        <TabsContent value="curation" className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Selección Oficial y Control de Catálogo</CardTitle>
              <CardDescription>
                Marca con estrella las fotos que aparecerán en la pestaña «Selección Oficial» del
                personalizador, o excluye actrices/fotos específicas. Recuerda pulsar Guardar al
                terminar.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-4 space-y-1.5 max-h-[540px] overflow-y-auto pr-1">
                {performers.map((perf) => {
                  const isExcluded = config.excludedPerformerIds.includes(perf.id)
                  const isSelected = selectedCurationPerformer?.id === perf.id
                  const curatedCount = perf.photos.filter((p) =>
                    config.curatedPhotoIds.includes(p.id)
                  ).length
                  return (
                    <div
                      key={perf.id}
                      className={`flex items-center justify-between gap-2 p-2 border ${
                        isSelected ? "border-[#FA4860] bg-muted/40" : "border-border"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setCurationPerformerId(perf.id)}
                        className="flex items-center gap-2.5 text-left min-w-0 flex-1 cursor-pointer"
                      >
                        {perf.profileImage ? (
                          <img
                            src={perf.profileImage}
                            alt={perf.name}
                            className="w-9 h-9 object-cover shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 bg-muted flex items-center justify-center shrink-0">
                            <Users className="w-4 h-4 text-muted-foreground" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div
                            className={`text-sm font-medium truncate ${
                              isExcluded ? "line-through text-muted-foreground" : ""
                            }`}
                          >
                            {perf.name}
                          </div>
                          <div className="text-xs text-muted-foreground tabular-nums">
                            {perf.photoCount} fotos · {curatedCount} destacadas
                          </div>
                        </div>
                      </button>
                      <Button
                        variant={isExcluded ? "destructive" : "ghost"}
                        size="icon"
                        className="h-8 w-8 shrink-0"
                        title={isExcluded ? "Actriz excluida (clic para incluir)" : "Excluir actriz"}
                        onClick={() => toggleExcludedPerformer(perf.id)}
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  )
                })}
              </div>

              <div className="lg:col-span-8">
                {selectedCurationPerformer ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {selectedCurationPerformer.photos.map((photo) => {
                      const isCurated = config.curatedPhotoIds.includes(photo.id)
                      const isExcluded = config.excludedPhotoIds.includes(photo.id)
                      return (
                        <div
                          key={photo.id}
                          className={`relative aspect-[3/4] border overflow-hidden group ${
                            isCurated
                              ? "border-[#FA4860] ring-1 ring-[#FA4860]"
                              : isExcluded
                              ? "opacity-40 border-destructive"
                              : "border-border"
                          }`}
                        >
                          <img
                            src={photo.imageUrl}
                            alt={photo.performerName}
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute top-2 right-2 flex gap-1">
                            <button
                              type="button"
                              onClick={() => toggleCuratedPhoto(photo.id)}
                              title="Marcar en Selección Oficial"
                              className={`w-7 h-7 flex items-center justify-center border cursor-pointer ${
                                isCurated
                                  ? "bg-[#FA4860] text-white border-[#FA4860]"
                                  : "bg-black/70 text-white border-white/20 hover:bg-[#FA4860]"
                              }`}
                            >
                              {isCurated ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Star className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleExcludedPhoto(photo.id)}
                              title="Excluir foto del personalizador"
                              className={`w-7 h-7 flex items-center justify-center border cursor-pointer ${
                                isExcluded
                                  ? "bg-destructive text-white border-destructive"
                                  : "bg-black/70 text-white border-white/20 hover:bg-destructive"
                              }`}
                            >
                              <EyeOff className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Selecciona una actriz para curar sus fotografías.
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 4: ADMIN FREE PDF PROOF GENERATOR */}
        <TabsContent value="preview">
          <Card>
            <CardHeader>
              <CardTitle>Generador de PDF de Prueba (Gratis para Admin)</CardTitle>
              <CardDescription>
                Genera y descarga un calendario real completo de 14 páginas con las fotos de tu web
                para comprobar la maquetación, nitidez y acabados antes de activar la campaña.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label>Edición a probar</Label>
                <Select value={testEditionId} onValueChange={setTestEditionId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Automática (All-Stars {config.year})</SelectItem>
                    {config.editions.map((ed) => (
                      <SelectItem key={ed.id} value={ed.id}>
                        {ed.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Formato</Label>
                <Select
                  value={testOrientation}
                  onValueChange={(v) => setTestOrientation(v as CalendarOrientation)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="vertical">A4 Vertical Editorial</SelectItem>
                    <SelectItem value="horizontal">A4 Apaisado</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Acabado editorial</Label>
                <Select value={testTheme} onValueChange={(v) => setTestTheme(v as CalendarTheme)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="noir">Noir Collector (oscuro)</SelectItem>
                    <SelectItem value="ivory">Galería Marfil (impresión)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Idioma del calendario</Label>
                <Select
                  value={testLanguage}
                  onValueChange={(v) => setTestLanguage(v as CalendarLanguage)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="es">Español</SelectItem>
                    <SelectItem value="en">English</SelectItem>
                    <SelectItem value="fr">Français</SelectItem>
                    <SelectItem value="de">Deutsch</SelectItem>
                    <SelectItem value="pt">Português</SelectItem>
                    <SelectItem value="it">Italiano</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Inicio de semana</Label>
                <Select
                  value={testWeekStart}
                  onValueChange={(v) => setTestWeekStart(v as CalendarWeekStart)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="monday">Lunes</SelectItem>
                    <SelectItem value="sunday">Domingo</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Dedicatoria de prueba</Label>
                <Input
                  value={testDedication}
                  onChange={(e) => setTestDedication(e.target.value)}
                />
              </div>

              <div className="md:col-span-3 pt-2">
                <Button disabled={previewLoading} onClick={() => void handleDownloadPreviewPdf()}>
                  {previewLoading ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4 mr-2" />
                  )}
                  Generar y descargar PDF de prueba (14 páginas)
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
