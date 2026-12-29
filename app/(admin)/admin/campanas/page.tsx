"use client"

import * as React from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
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
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  IconPlus,
  IconSend,
  IconCopy,
  IconTrash,
  IconEdit,
  IconArrowLeft,
  IconMail,
  IconUsers,
  IconCheck,
  IconAlertTriangle,
  IconLoader2,
  IconDeviceFloppy,
  IconRefresh,
  IconLockOpen,
  IconChartBar,
  IconLink,
} from "@tabler/icons-react"
import {
  CampaignPromoField,
  type AdminPromoCodeSummary,
} from "@/components/admin/campaign-promo-field"
import { CampaignImageField } from "@/components/admin/campaign-image-field"
import {
  AdminPollBuilder,
  createEmptyPollDraft,
  pollDraftToPayload,
  pollStateToDraft,
  type AdminPollDraft,
} from "@/components/admin/admin-poll-builder"
import type { EditorialPollRecord, PollPublicState } from "@/lib/editorial-polls"

type CampaignAudienceSegment =
  | "newsletter_subscribers"
  | "all_users"
  | "active_members"
  | "free_users"
  | "all_contacts"

type CampaignStatus = "draft" | "sending" | "sent" | "partial"
type CampaignPollMode = "none" | "linked" | "standalone"

interface EmailCampaignRecord {
  id: string
  name: string
  status: CampaignStatus
  segment: CampaignAudienceSegment
  subject: string
  previewText: string
  eyebrow: string
  heroImageUrl: string
  heading: string
  bodyText: string
  highlightTitle: string
  highlightBody: string
  promoCode: string
  promoCodeNote: string
  pollMode: CampaignPollMode
  linkedPollId: string
  ctaLabel: string
  ctaUrl: string
  footnote: string
  stats: {
    totalRaw: number
    eligible: number
    excludedOptOut: number
    sent: number
    failed: number
  } | null
  createdAt: string
  updatedAt: string
  sentAt: string | null
  createdByEmail: string | null
}

interface NewsPollOption {
  poll: EditorialPollRecord
  postId: string
  postTitle: string
  postSlug: string
  postStatus: string
  totalVotes: number
}

interface SegmentOption {
  id: CampaignAudienceSegment
  label: string
  description: string
}

type PromoOption = AdminPromoCodeSummary

interface LandingOption {
  slug: string
  title: string
  url: string
}

interface AudienceCount {
  totalRaw: number
  eligibleCount: number
  excludedOptOutCount: number
}

const EMPTY_FORM = {
  name: "",
  segment: "newsletter_subscribers" as CampaignAudienceSegment,
  subject: "",
  previewText: "",
  eyebrow: "LANZAMIENTO BUKKAKERY",
  heroImageUrl: "",
  heading: "",
  bodyText: "",
  highlightTitle: "",
  highlightBody: "",
  promoCode: "",
  promoCodeNote: "",
  pollMode: "none" as CampaignPollMode,
  linkedPollId: "",
  ctaLabel: "Descubrir la oferta",
  ctaUrl: "/suscripciones",
  footnote: "",
}

const STATUS_META: Record<CampaignStatus, { label: string; color: string }> = {
  draft: { label: "Borrador", color: "text-muted-foreground" },
  sending: { label: "Enviando...", color: "text-amber-500" },
  sent: { label: "Enviada", color: "text-emerald-600" },
  partial: { label: "Envío parcial", color: "text-amber-600" },
}

export default function AdminCampaignsPage() {
  const [campaigns, setCampaigns] = React.useState<EmailCampaignRecord[]>([])
  const [segments, setSegments] = React.useState<SegmentOption[]>([])
  const [promoCodes, setPromoCodes] = React.useState<PromoOption[]>([])
  const [publishedLandings, setPublishedLandings] = React.useState<LandingOption[]>([])
  const [newsPolls, setNewsPolls] = React.useState<NewsPollOption[]>([])
  const [campaignPolls, setCampaignPolls] = React.useState<Record<string, PollPublicState>>({})
  const [loading, setLoading] = React.useState(true)

  const [mode, setMode] = React.useState<"list" | "editor">("list")
  const [editingId, setEditingId] = React.useState<string | null>(null)
  const [editingStatus, setEditingStatus] = React.useState<CampaignStatus>("draft")
  const [form, setForm] = React.useState({ ...EMPTY_FORM })
  const [standalonePollDraft, setStandalonePollDraft] = React.useState<AdminPollDraft>(() =>
    createEmptyPollDraft(true)
  )
  const [saving, setSaving] = React.useState(false)

  const [audience, setAudience] = React.useState<AudienceCount | null>(null)
  const [loadingAudience, setLoadingAudience] = React.useState(false)

  const [testEmail, setTestEmail] = React.useState("")
  const [sendingTest, setSendingTest] = React.useState(false)

  const [confirmSendOpen, setConfirmSendOpen] = React.useState(false)
  const [sendingBatch, setSendingBatch] = React.useState(false)
  const [recoveringId, setRecoveringId] = React.useState<string | null>(null)

  const fetchCampaigns = React.useCallback(async () => {
    try {
      const res = await fetch("/api/admin/campaigns", { cache: "no-store" })
      if (!res.ok) throw new Error("Error cargando campañas")
      const data = await res.json()
      setCampaigns(data.campaigns || [])
      setSegments(data.segments || [])
      setPromoCodes(data.promoCodes || [])
      setPublishedLandings(data.publishedLandings || [])
      setNewsPolls(data.newsPolls || [])
      setCampaignPolls(data.campaignPolls || {})
      if (data.adminEmail && !testEmail) {
        setTestEmail(data.adminEmail)
      }
    } catch {
      toast.error("No se pudieron cargar las campañas")
    } finally {
      setLoading(false)
    }
  }, [testEmail])

  React.useEffect(() => {
    void fetchCampaigns()
  }, [fetchCampaigns])

  const fetchAudienceCount = React.useCallback(async (seg: CampaignAudienceSegment) => {
    setLoadingAudience(true)
    try {
      const res = await fetch(`/api/admin/campaigns/audience?segment=${encodeURIComponent(seg)}`, {
        cache: "no-store",
      })
      if (res.ok) {
        const data = await res.json()
        setAudience({
          totalRaw: Number(data.totalRaw ?? 0),
          eligibleCount: Number(data.eligibleCount ?? 0),
          excludedOptOutCount: Number(data.excludedOptOutCount ?? 0),
        })
      }
    } catch {
      // Non-blocking
    } finally {
      setLoadingAudience(false)
    }
  }, [])

  React.useEffect(() => {
    if (mode === "editor") {
      void fetchAudienceCount(form.segment)
    }
  }, [mode, form.segment, fetchAudienceCount])

  function openNewCampaign() {
    setEditingId(null)
    setEditingStatus("draft")
    setForm({ ...EMPTY_FORM })
    setStandalonePollDraft(createEmptyPollDraft(true))
    setMode("editor")
  }

  function openEditCampaign(c: EmailCampaignRecord) {
    setEditingId(c.id)
    setEditingStatus(c.status)
    setForm({
      name: c.name,
      segment: c.segment,
      subject: c.subject,
      previewText: c.previewText,
      eyebrow: c.eyebrow,
      heroImageUrl: c.heroImageUrl,
      heading: c.heading,
      bodyText: c.bodyText,
      highlightTitle: c.highlightTitle,
      highlightBody: c.highlightBody,
      promoCode: c.promoCode,
      promoCodeNote: c.promoCodeNote,
      pollMode: c.pollMode || "none",
      linkedPollId: c.linkedPollId || "",
      ctaLabel: c.ctaLabel,
      ctaUrl: c.ctaUrl,
      footnote: c.footnote,
    })
    const existingStandalone = campaignPolls[c.id]
    setStandalonePollDraft(
      existingStandalone ? pollStateToDraft(existingStandalone) : createEmptyPollDraft(true)
    )
    setMode("editor")
  }

  async function saveDraft(): Promise<EmailCampaignRecord | null> {
    if (!form.name.trim() || !form.subject.trim() || !form.heading.trim() || !form.bodyText.trim()) {
      toast.error("Completa nombre interno, asunto, titular y mensaje")
      return null
    }

    if (form.pollMode === "linked" && !form.linkedPollId) {
      toast.error("Selecciona una encuesta de /news para vincular al correo")
      return null
    }

    let standalonePollPayload = null
    if (form.pollMode === "standalone") {
      standalonePollPayload = pollDraftToPayload({ ...standalonePollDraft, enabled: true })
      if (!standalonePollPayload || standalonePollPayload.question.length < 3) {
        toast.error("Escribe la pregunta de la encuesta independiente (mínimo 3 caracteres)")
        return null
      }
      if (standalonePollPayload.options.length < 2) {
        toast.error("Añade al menos 2 opciones para la encuesta independiente")
        return null
      }
    }

    setSaving(true)
    try {
      const url = editingId ? `/api/admin/campaigns/${editingId}` : "/api/admin/campaigns"
      const method = editingId ? "PATCH" : "POST"
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          standalonePoll: standalonePollPayload,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || "Error al guardar la campaña")
        return null
      }

      const saved: EmailCampaignRecord = data.campaign
      setEditingId(saved.id)
      setEditingStatus(saved.status)
      toast.success("Borrador guardado")
      await fetchCampaigns()
      return saved
    } catch {
      toast.error("Error de red al guardar")
      return null
    } finally {
      setSaving(false)
    }
  }

  async function handleSendTest() {
    if (!testEmail.trim() || !testEmail.includes("@")) {
      toast.error("Introduce un email válido para la prueba")
      return
    }
    const saved = await saveDraft()
    if (!saved) return

    setSendingTest(true)
    try {
      const res = await fetch(`/api/admin/campaigns/${saved.id}/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: testEmail.trim() }),
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || "No se pudo enviar la prueba")
        return
      }
      toast.success(`Correo de prueba enviado a ${testEmail.trim()}`)
    } catch {
      toast.error("Error de red al enviar prueba")
    } finally {
      setSendingTest(false)
    }
  }

  async function handleOpenConfirmSend() {
    const saved = await saveDraft()
    if (!saved) return
    await fetchAudienceCount(form.segment)
    setConfirmSendOpen(true)
  }

  async function handleConfirmBatchSend() {
    if (!editingId) return
    setSendingBatch(true)
    try {
      const res = await fetch(`/api/admin/campaigns/${editingId}/send`, {
        method: "POST",
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || "Error al enviar la campaña")
        return
      }
      const updated: EmailCampaignRecord = data.campaign
      setEditingStatus(updated.status)
      setConfirmSendOpen(false)
      toast.success(
        `Campaña enviada: ${updated.stats?.sent ?? 0} entregados, ${updated.stats?.failed ?? 0} fallidos`
      )
      await fetchCampaigns()
      setMode("list")
    } catch {
      toast.error("Error de red al ejecutar el envío")
    } finally {
      setSendingBatch(false)
    }
  }

  async function handleDuplicate(id: string) {
    try {
      const res = await fetch(`/api/admin/campaigns/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "duplicate" }),
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || "Error al duplicar")
        return
      }
      toast.success("Campaña duplicada como borrador")
      await fetchCampaigns()
      openEditCampaign(data.campaign)
    } catch {
      toast.error("Error al duplicar")
    }
  }

  async function handleDelete(id: string) {
    try {
      const res = await fetch(`/api/admin/campaigns/${id}`, { method: "DELETE" })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || "Error al eliminar")
        return
      }
      toast.success("Campaña eliminada")
      await fetchCampaigns()
    } catch {
      toast.error("Error al eliminar")
    }
  }

  function isStaleSending(c: EmailCampaignRecord): boolean {
    if (c.status !== "sending") return false
    const updatedMs = new Date(c.updatedAt).getTime()
    if (Number.isNaN(updatedMs)) return true
    return Date.now() - updatedMs >= 15 * 60 * 1000
  }

  async function handleRetryFailed(id: string) {
    setRecoveringId(id)
    try {
      const res = await fetch(`/api/admin/campaigns/${id}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ retryFailedOnly: true }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        toast.error(data?.error || "No se pudo reintentar el envío")
        return
      }
      const updated: EmailCampaignRecord = data.campaign
      if (editingId === id) setEditingStatus(updated.status)
      toast.success(
        `Reintento completado: ${updated.stats?.sent ?? 0} entregados en total, ${updated.stats?.failed ?? 0} fallidos restantes`
      )
      await fetchCampaigns()
    } catch {
      toast.error("Error de red al reintentar el envío")
    } finally {
      setRecoveringId(null)
    }
  }

  async function handleUnlockStuck(id: string) {
    setRecoveringId(id)
    try {
      const res = await fetch(`/api/admin/campaigns/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "unlock" }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        toast.error(data?.error || "No se pudo desbloquear la campaña")
        return
      }
      const unlocked: EmailCampaignRecord = data.campaign
      if (editingId === id) setEditingStatus(unlocked.status)
      toast.success("Campaña desbloqueada correctamente")
      await fetchCampaigns()
    } catch {
      toast.error("Error de red al desbloquear")
    } finally {
      setRecoveringId(null)
    }
  }

  const segmentLabel = (segId: CampaignAudienceSegment) =>
    segments.find((s) => s.id === segId)?.label || segId

  const previewParagraphs = form.bodyText
    .split(/\n{2,}|\r\n\r\n/)
    .map((b) => b.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean)

  const isReadOnly = editingStatus === "sent" || editingStatus === "sending"

  if (mode === "editor") {
    return (
      <div className="px-4 lg:px-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
          <div className="flex items-center gap-3 min-w-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setMode("list")}
              className="rounded-none"
            >
              <IconArrowLeft className="size-4 mr-1.5" />
              Volver
            </Button>
            <div className="min-w-0">
              <div className="text-xs uppercase tracking-wider text-muted-foreground">
                Marketing / Estudio de Campañas
              </div>
              <h1 className="text-xl font-bold tracking-tight truncate">
                {editingId ? form.name || "Editar campaña" : "Nueva campaña de email"}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isReadOnly && (
              <Button
                variant="outline"
                onClick={saveDraft}
                disabled={saving}
                className="rounded-none"
              >
                {saving ? (
                  <IconLoader2 className="size-4 mr-1.5 animate-spin" />
                ) : (
                  <IconDeviceFloppy className="size-4 mr-1.5" />
                )}
                Guardar borrador
              </Button>
            )}
            {editingId && editingStatus === "partial" && (
              <Button
                variant="outline"
                onClick={() => handleRetryFailed(editingId)}
                disabled={recoveringId === editingId}
                className="rounded-none"
              >
                {recoveringId === editingId ? (
                  <IconLoader2 className="size-4 mr-1.5 animate-spin" />
                ) : (
                  <IconRefresh className="size-4 mr-1.5" />
                )}
                Reintentar fallidos
              </Button>
            )}
            {!isReadOnly && (
              <Button
                onClick={handleOpenConfirmSend}
                disabled={saving || sendingBatch}
                className="rounded-none bg-[#FA4860] hover:bg-[#e13b52] text-white"
              >
                <IconSend className="size-4 mr-1.5" />
                Enviar campaña
              </Button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-6 space-y-6">
            <section className="border bg-card p-5 space-y-4">
              <div className="flex items-center justify-between border-b pb-3">
                <h2 className="text-xs font-bold uppercase tracking-wider">
                  01 · Audiencia y Asunto
                </h2>
                <span className={`text-xs font-semibold uppercase tracking-wider ${STATUS_META[editingStatus].color}`}>
                  {STATUS_META[editingStatus].label}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Nombre interno *
                  </label>
                  <Input
                    value={form.name}
                    disabled={isReadOnly}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="Ej. Lanzamiento Verano 2026"
                    className="rounded-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Segmento de audiencia *
                  </label>
                  <Select
                    value={form.segment}
                    disabled={isReadOnly}
                    onValueChange={(v) =>
                      setForm((f) => ({ ...f, segment: v as CampaignAudienceSegment }))
                    }
                  >
                    <SelectTrigger className="rounded-none">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {segments.map((seg) => (
                        <SelectItem key={seg.id} value={seg.id}>
                          {seg.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="border bg-muted/40 p-3.5 grid grid-cols-3 gap-3 text-xs">
                <div>
                  <div className="text-muted-foreground uppercase tracking-wider text-[10px]">
                    Contactos segmento
                  </div>
                  <div className="text-base font-bold tabular-nums mt-0.5">
                    {loadingAudience ? "..." : (audience?.totalRaw ?? 0).toLocaleString("es-ES")}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground uppercase tracking-wider text-[10px]">
                    Elegibles (opt-in)
                  </div>
                  <div className="text-base font-bold tabular-nums text-emerald-600 mt-0.5">
                    {loadingAudience ? "..." : (audience?.eligibleCount ?? 0).toLocaleString("es-ES")}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground uppercase tracking-wider text-[10px]">
                    Excluidos por baja
                  </div>
                  <div className="text-base font-bold tabular-nums text-muted-foreground mt-0.5">
                    {loadingAudience ? "..." : (audience?.excludedOptOutCount ?? 0).toLocaleString("es-ES")}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Asunto del correo *
                </label>
                <Input
                  value={form.subject}
                  disabled={isReadOnly}
                  onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
                  placeholder="Ej. Ya disponible: oferta exclusiva de lanzamiento en BUKKAKERY"
                  className="rounded-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Texto de previsualización (Preheader)
                </label>
                <Input
                  value={form.previewText}
                  disabled={isReadOnly}
                  onChange={(e) => setForm((f) => ({ ...f, previewText: e.target.value }))}
                  placeholder="Texto breve que se ve junto al asunto en la bandeja de entrada"
                  className="rounded-none"
                />
              </div>
            </section>

            <section className="border bg-card p-5 space-y-4">
              <div className="border-b pb-3">
                <h2 className="text-xs font-bold uppercase tracking-wider">
                  02 · Contenido Editorial Bukkakery
                </h2>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Antetítulo (Eyebrow)
                  </label>
                  <Input
                    value={form.eyebrow}
                    disabled={isReadOnly}
                    onChange={(e) => setForm((f) => ({ ...f, eyebrow: e.target.value }))}
                    placeholder="LANZAMIENTO EXCLUSIVO"
                    className="rounded-none"
                  />
                </div>
                <div className={isReadOnly ? "pointer-events-none opacity-60" : ""}>
                  <CampaignImageField
                    value={form.heroImageUrl}
                    onChange={(url) => setForm((f) => ({ ...f, heroImageUrl: url }))}
                    label="Imagen principal (URL o subida directa)"
                    placeholder="https://... o /images/..."
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Titular principal *
                </label>
                <Input
                  value={form.heading}
                  disabled={isReadOnly}
                  onChange={(e) => setForm((f) => ({ ...f, heading: e.target.value }))}
                  placeholder="Bienvenida a la nueva temporada de Bukkakery"
                  className="rounded-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Cuerpo del mensaje * (separa párrafos con línea en blanco)
                </label>
                <Textarea
                  rows={6}
                  value={form.bodyText}
                  disabled={isReadOnly}
                  onChange={(e) => setForm((f) => ({ ...f, bodyText: e.target.value }))}
                  placeholder={"Primer párrafo presentando la novedad o el motivo del lanzamiento...\n\nSegundo párrafo detallando los beneficios principales."}
                  className="rounded-none"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Caja destacada · Título (opcional)
                  </label>
                  <Input
                    value={form.highlightTitle}
                    disabled={isReadOnly}
                    onChange={(e) => setForm((f) => ({ ...f, highlightTitle: e.target.value }))}
                    placeholder="Ej. Solo durante 72 horas"
                    className="rounded-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Caja destacada · Detalle (opcional)
                  </label>
                  <Input
                    value={form.highlightBody}
                    disabled={isReadOnly}
                    onChange={(e) => setForm((f) => ({ ...f, highlightBody: e.target.value }))}
                    placeholder="Acceso completo al catálogo 4K y descuentos exclusivos en tienda."
                    className="rounded-none"
                  />
                </div>
              </div>
            </section>

            <section className="border bg-card p-5 space-y-4">
              <div className="border-b pb-3">
                <h2 className="text-xs font-bold uppercase tracking-wider">
                  03 · Oferta, Código Promocional y Botón CTA
                </h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                <div className={isReadOnly ? "pointer-events-none opacity-60" : ""}>
                  <CampaignPromoField
                    value={form.promoCode}
                    promoCodes={promoCodes}
                    loading={loading}
                    label="Código promocional (opcional)"
                    placeholder="LANZAMIENTO20"
                    onChange={(code) => {
                      const found = promoCodes.find((p) => p.code.toUpperCase() === code)
                      setForm((f) => ({
                        ...f,
                        promoCode: code,
                        promoCodeNote:
                          f.promoCodeNote ||
                          (found
                            ? found.discountType === "PERCENTAGE"
                              ? `${Number(found.discountValue)}% de descuento aplicado al canjearlo`
                              : `${Number(found.discountValue).toFixed(2)} € de descuento directo`
                            : ""),
                      }))
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Nota bajo el código
                  </label>
                  <Input
                    value={form.promoCodeNote}
                    disabled={isReadOnly}
                    onChange={(e) => setForm((f) => ({ ...f, promoCodeNote: e.target.value }))}
                    placeholder="Válido en planes de suscripción hasta fin de mes"
                    className="rounded-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Texto del botón CTA
                  </label>
                  <Input
                    value={form.ctaLabel}
                    disabled={isReadOnly}
                    onChange={(e) => setForm((f) => ({ ...f, ctaLabel: e.target.value }))}
                    placeholder="Activar oferta ahora"
                    className="rounded-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Enlace de destino (ruta /... o https://)
                  </label>
                  <div className="flex gap-2">
                    <Input
                      value={form.ctaUrl}
                      disabled={isReadOnly}
                      onChange={(e) => setForm((f) => ({ ...f, ctaUrl: e.target.value }))}
                      placeholder="/oferta/lanzamiento"
                      className="rounded-none"
                    />
                    {!isReadOnly && (
                      <Select
                        value=""
                        onValueChange={(url) => setForm((f) => ({ ...f, ctaUrl: url }))}
                      >
                        <SelectTrigger className="rounded-none w-[130px]">
                          <SelectValue placeholder="Destinos" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="/suscripciones">Suscripciones</SelectItem>
                          <SelectItem value="/shop">Tienda</SelectItem>
                          {publishedLandings.map((l) => (
                            <SelectItem key={l.slug} value={l.url}>
                              Landing: {l.title}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Nota al pie (opcional)
                </label>
                <Input
                  value={form.footnote}
                  disabled={isReadOnly}
                  onChange={(e) => setForm((f) => ({ ...f, footnote: e.target.value }))}
                  placeholder="Oferta sujeta a disponibilidad. Puedes cancelar cuando quieras."
                  className="rounded-none"
                />
              </div>
            </section>

            <section className="border bg-card p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
                  <IconChartBar className="size-4 text-[#FA4860]" />
                  Encuesta interactiva en el correo (opcional)
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Incluye botones de voto en 1 clic directamente en el correo. Puedes vincular una encuesta ya creada en <span className="font-mono">/news</span> (acumula votos de web + email) o crear una independiente solo para esta campaña.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    { id: "none", label: "Sin encuesta" },
                    { id: "linked", label: "Vincular de /news" },
                    { id: "standalone", label: "Encuesta independiente" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isReadOnly}
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        pollMode: opt.id,
                        ...(opt.id !== "linked" ? { linkedPollId: "" } : {}),
                      }))
                    }
                    className={`px-3 py-2.5 border text-xs font-semibold transition-colors whitespace-nowrap ${
                      form.pollMode === opt.id
                        ? "border-[#FA4860] bg-[#FA4860]/10 text-foreground"
                        : "border-border text-muted-foreground hover:text-foreground hover:bg-muted/40"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {form.pollMode === "linked" && (
                <div className="space-y-3 pt-2 border-t">
                  {newsPolls.length === 0 ? (
                    <div className="border bg-muted/30 p-3 text-xs text-muted-foreground">
                      Todavía no hay publicaciones en <span className="font-mono">/admin/news</span> con encuesta activa. Crea una encuesta en cualquier noticia o cambia a <strong>Encuesta independiente</strong>.
                    </div>
                  ) : (
                    <>
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                          Selecciona la publicación de /news
                        </label>
                        <Select
                          value={form.linkedPollId}
                          disabled={isReadOnly}
                          onValueChange={(val) =>
                            setForm((f) => ({ ...f, linkedPollId: val }))
                          }
                        >
                          <SelectTrigger className="rounded-none">
                            <SelectValue placeholder="Elige una encuesta de /news..." />
                          </SelectTrigger>
                          <SelectContent>
                            {newsPolls.map((item) => (
                              <SelectItem key={item.poll.id} value={item.poll.id}>
                                {item.postTitle} — {item.poll.question} ({item.totalVotes} votos)
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      {(() => {
                        const selected = newsPolls.find((n) => n.poll.id === form.linkedPollId)
                        if (!selected) return null
                        return (
                          <div className="border bg-muted/30 p-3 space-y-1.5 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold flex items-center gap-1.5">
                                <IconLink className="size-3.5 text-[#FA4860]" />
                                {selected.poll.question}
                              </span>
                              <span className="text-muted-foreground tabular-nums shrink-0">
                                {selected.totalVotes} votos ·{" "}
                                {selected.poll.accessMode === "authenticated"
                                  ? "Solo cuentas"
                                  : "Abierta"}
                              </span>
                            </div>
                            <div className="text-muted-foreground">
                              Opciones: {selected.poll.options.map((o) => o.label).join(" · ")}
                            </div>
                          </div>
                        )
                      })()}
                    </>
                  )}
                </div>
              )}

              {form.pollMode === "standalone" && (
                <AdminPollBuilder
                  value={standalonePollDraft}
                  onChange={setStandalonePollDraft}
                  stats={editingId ? campaignPolls[editingId] ?? null : null}
                  disabled={isReadOnly}
                  alwaysEnabled
                  compact
                />
              )}
            </section>

            <section className="border bg-card p-5 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider">
                Envío de Prueba
              </div>
              <p className="text-xs text-muted-foreground">
                Envíate una copia real con asunto <span className="font-mono">[PRUEBA]</span> para verificar cómo se ve en tu cliente de correo antes de lanzar a la lista.
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  type="email"
                  value={testEmail}
                  onChange={(e) => setTestEmail(e.target.value)}
                  placeholder="tu-correo@ejemplo.com"
                  className="rounded-none flex-1"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleSendTest}
                  disabled={sendingTest || saving}
                  className="rounded-none shrink-0"
                >
                  {sendingTest ? (
                    <IconLoader2 className="size-4 mr-1.5 animate-spin" />
                  ) : (
                    <IconMail className="size-4 mr-1.5" />
                  )}
                  Enviar prueba
                </Button>
              </div>
            </section>
          </div>

          <div className="xl:col-span-6 xl:sticky xl:top-6">
            <div className="border bg-card">
              <div className="px-4 py-3 border-b flex items-center justify-between bg-muted/40">
                <span className="text-xs font-bold uppercase tracking-wider">
                  Vista previa en vivo
                </span>
                <span className="text-xs text-muted-foreground truncate max-w-[300px]">
                  Asunto: <strong className="text-foreground">{form.subject || "(sin asunto)"}</strong>
                </span>
              </div>

              <div className="p-4 sm:p-6 bg-[#f6f9fc] overflow-x-auto">
                <div className="mx-auto max-w-[600px] bg-white text-[#111827] border border-neutral-200">
                  <div className="bg-black px-8 py-6 text-center">
                    <div
                      className="text-[26px] font-extrabold tracking-[4px]"
                      style={{ color: "#FA4860" }}
                    >
                      BUKKAKERY
                    </div>
                  </div>

                  <div className="p-8 sm:p-10 space-y-5">
                    {form.eyebrow.trim() && (
                      <div className="text-[11px] font-bold tracking-[2px] uppercase text-[#FA4860]">
                        {form.eyebrow}
                      </div>
                    )}

                    {form.heroImageUrl.trim() && (
                      <div className="w-full overflow-hidden border border-neutral-200 bg-neutral-100">
                        <img
                          src={form.heroImageUrl}
                          alt={form.heading || "Cabecera"}
                          className="w-full h-auto max-h-[300px] object-cover block"
                        />
                      </div>
                    )}

                    <h2 className="text-2xl font-bold leading-8 text-[#111827]">
                      {form.heading || "Titular de tu campaña"}
                    </h2>

                    <div className="space-y-4 text-[15px] leading-6 text-[#374151]">
                      {previewParagraphs.length > 0 ? (
                        previewParagraphs.map((p, idx) => <p key={idx}>{p}</p>)
                      ) : (
                        <p className="text-neutral-400 italic">
                          Escribe el cuerpo del correo en el panel izquierdo para ver la vista previa...
                        </p>
                      )}
                    </div>

                    {(form.highlightTitle.trim() || form.highlightBody.trim()) && (
                      <div className="bg-[#111111] border-l-4 border-[#FA4860] px-6 py-5">
                        {form.highlightTitle.trim() && (
                          <div className="text-white font-bold text-[15px] mb-1">
                            {form.highlightTitle}
                          </div>
                        )}
                        {form.highlightBody.trim() && (
                          <div className="text-neutral-300 text-sm leading-relaxed">
                            {form.highlightBody}
                          </div>
                        )}
                      </div>
                    )}

                    {form.promoCode.trim() && (
                      <div className="bg-[#fff5f7] border border-dashed border-[#FA4860] px-6 py-5 text-center">
                        <div className="text-[11px] font-bold tracking-[1.8px] uppercase text-[#9f1239] mb-1.5">
                          CÓDIGO PROMOCIONAL
                        </div>
                        <div className="text-2xl font-extrabold tracking-[4px] font-mono text-[#111827]">
                          {form.promoCode.toUpperCase()}
                        </div>
                        {form.promoCodeNote.trim() && (
                          <div className="text-xs text-[#4b5563] mt-1.5">
                            {form.promoCodeNote}
                          </div>
                        )}
                      </div>
                    )}

                    {(() => {
                      let previewPoll: {
                        question: string
                        description?: string
                        options: string[]
                        accessMode: "public" | "authenticated"
                      } | null = null

                      if (form.pollMode === "linked" && form.linkedPollId) {
                        const found = newsPolls.find((n) => n.poll.id === form.linkedPollId)
                        if (found) {
                          previewPoll = {
                            question: found.poll.question,
                            description: found.poll.description,
                            options: found.poll.options.map((o) => o.label),
                            accessMode: found.poll.accessMode,
                          }
                        }
                      } else if (form.pollMode === "standalone") {
                        const opts = standalonePollDraft.options
                          .map((o) => o.label.trim())
                          .filter(Boolean)
                        if (standalonePollDraft.question.trim() && opts.length >= 2) {
                          previewPoll = {
                            question: standalonePollDraft.question.trim(),
                            description: standalonePollDraft.description.trim(),
                            options: opts,
                            accessMode: standalonePollDraft.accessMode,
                          }
                        }
                      }

                      if (!previewPoll) return null

                      return (
                        <div className="bg-[#fafafa] border border-neutral-200 px-6 py-5 space-y-3">
                          <div className="text-[11px] font-bold tracking-[1.8px] uppercase text-[#FA4860]">
                            ENCUESTA · VOTA EN 1 CLIC
                          </div>
                          <div className="text-lg font-bold text-[#111827] leading-snug">
                            {previewPoll.question}
                          </div>
                          {previewPoll.description && (
                            <div className="text-xs text-[#4b5563] leading-relaxed">
                              {previewPoll.description}
                            </div>
                          )}
                          <div className="space-y-2 pt-1">
                            {previewPoll.options.map((label, idx) => (
                              <div
                                key={idx}
                                className="bg-white border border-[#111827] px-4 py-2.5 text-sm font-semibold text-[#111827]"
                              >
                                {label}
                              </div>
                            ))}
                          </div>
                          <div className="text-[11px] text-[#6b7280]">
                            {previewPoll.accessMode === "authenticated"
                              ? "Exclusiva para usuarios registrados de Bukkakery. Haz clic en tu opción para votar."
                              : "Haz clic en tu opción favorita para registrar tu voto al instante y ver los resultados."}
                          </div>
                        </div>
                      )
                    })()}

                    {form.ctaLabel.trim() && form.ctaUrl.trim() && (
                      <div className="pt-2 text-center">
                        <span className="inline-block bg-[#FA4860] text-white font-semibold text-base px-8 py-4 rounded-[4px]">
                          {form.ctaLabel}
                        </span>
                      </div>
                    )}

                    {form.footnote.trim() && (
                      <div className="text-xs text-[#6b7280] leading-5 pt-4 border-t border-neutral-200">
                        {form.footnote}
                      </div>
                    )}
                  </div>

                  <div className="bg-[#f6f9fc] px-8 py-6 text-center text-xs text-[#6b7280] space-y-2 border-t border-neutral-200">
                    <div>
                      Has recibido este correo porque aceptaste comunicaciones comerciales de BUKKAKERY.
                    </div>
                    <div>
                      <span className="underline font-semibold text-[#111827]">
                        Gestionar preferencias de email
                      </span>
                      {" · "}
                      <span className="underline">Darse de baja en 1 clic</span>
                    </div>
                    <div className="text-[11px] text-[#9ca3af]">
                      © {new Date().getFullYear()} BUKKAKERY
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <Dialog open={confirmSendOpen} onOpenChange={setConfirmSendOpen}>
          <DialogContent className="rounded-none max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <IconAlertTriangle className="size-5 text-[#FA4860]" />
                Confirmar envío de campaña
              </DialogTitle>
              <DialogDescription>
                Esta acción enviará el correo a todos los contactos elegibles del segmento seleccionado respetando las bajas de marketing.
              </DialogDescription>
            </DialogHeader>

            <div className="border bg-muted/40 p-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Campaña:</span>
                <span className="font-semibold">{form.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Segmento:</span>
                <span className="font-medium">{segmentLabel(form.segment)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Destinatarios elegibles:</span>
                <span className="font-bold tabular-nums text-emerald-600">
                  {(audience?.eligibleCount ?? 0).toLocaleString("es-ES")}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Excluidos por baja:</span>
                <span className="tabular-nums text-muted-foreground">
                  {(audience?.excludedOptOutCount ?? 0).toLocaleString("es-ES")}
                </span>
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button
                variant="outline"
                onClick={() => setConfirmSendOpen(false)}
                disabled={sendingBatch}
                className="rounded-none"
              >
                Cancelar
              </Button>
              <Button
                onClick={handleConfirmBatchSend}
                disabled={sendingBatch || (audience?.eligibleCount ?? 0) === 0}
                className="rounded-none bg-[#FA4860] hover:bg-[#e13b52] text-white"
              >
                {sendingBatch ? (
                  <IconLoader2 className="size-4 mr-1.5 animate-spin" />
                ) : (
                  <IconSend className="size-4 mr-1.5" />
                )}
                {sendingBatch ? "Enviando lotes..." : "Confirmar y enviar"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    )
  }

  const totalSentCampaigns = campaigns.filter((c) => c.status === "sent" || c.status === "partial").length
  const totalDelivered = campaigns.reduce((sum, c) => sum + (c.stats?.sent ?? 0), 0)
  const totalDrafts = campaigns.filter((c) => c.status === "draft").length

  return (
    <div className="px-4 lg:px-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
        <div>
          <div className="text-xs uppercase tracking-wider text-muted-foreground">
            Negocio y Marketing
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Campañas de Email y Newsletter</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Crea correos de lanzamiento y boletines con la identidad de Bukkakery y envíalos respetando las preferencias de baja.
          </p>
        </div>
        <Button
          onClick={openNewCampaign}
          className="rounded-none bg-[#FA4860] hover:bg-[#e13b52] text-white whitespace-nowrap shrink-0"
        >
          <IconPlus className="size-4 mr-1.5" />
          Nueva campaña
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 border divide-y sm:divide-y-0 sm:divide-x bg-card">
        <div className="p-4">
          <div className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <IconMail className="size-3.5" />
            Campañas enviadas
          </div>
          <div className="text-2xl font-bold tabular-nums mt-1">{totalSentCampaigns}</div>
        </div>
        <div className="p-4">
          <div className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <IconCheck className="size-3.5 text-emerald-600" />
            Correos entregados
          </div>
          <div className="text-2xl font-bold tabular-nums mt-1">
            {totalDelivered.toLocaleString("es-ES")}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <IconUsers className="size-3.5" />
            Borradores activos
          </div>
          <div className="text-2xl font-bold tabular-nums mt-1">{totalDrafts}</div>
        </div>
      </div>

      <div className="border bg-card">
        {loading ? (
          <div className="p-10 text-center text-sm text-muted-foreground">
            Cargando campañas...
          </div>
        ) : campaigns.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <IconMail className="size-10 mx-auto text-muted-foreground/50" />
            <div className="font-semibold">Todavía no has creado ninguna campaña</div>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              Diseña tu primer boletín o correo de oferta de lanzamiento con vista previa en vivo, prueba de envío y segmentación automática.
            </p>
            <Button
              onClick={openNewCampaign}
              className="rounded-none bg-[#FA4860] hover:bg-[#e13b52] text-white mt-2"
            >
              <IconPlus className="size-4 mr-1.5" />
              Crear primera campaña
            </Button>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Campaña / Asunto</TableHead>
                <TableHead>Segmento</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Enviados</TableHead>
                <TableHead className="text-right">Fecha</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {campaigns.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <div className="font-semibold">{c.name}</div>
                    <div className="text-xs text-muted-foreground truncate max-w-[300px]">
                      {c.subject}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs">{segmentLabel(c.segment)}</TableCell>
                  <TableCell>
                    <span className={`text-xs font-bold uppercase tracking-wider ${STATUS_META[c.status].color}`}>
                      {STATUS_META[c.status].label}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs">
                    {c.stats ? (
                      <div>
                        <span className="font-semibold">{c.stats.sent}</span> / {c.stats.eligible}
                        {c.stats.failed > 0 && (
                          <span className="text-rose-600 ml-1">({c.stats.failed} err)</span>
                        )}
                      </div>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-xs text-muted-foreground">
                    {new Date(c.sentAt || c.updatedAt).toLocaleDateString("es-ES", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                    })}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex items-center gap-1">
                      {c.status === "partial" && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={recoveringId === c.id}
                          onClick={() => handleRetryFailed(c.id)}
                          title="Reintentar solo destinatarios fallidos (sin duplicar enviados)"
                          className="h-8 px-2 text-xs rounded-none whitespace-nowrap"
                        >
                          {recoveringId === c.id ? (
                            <IconLoader2 className="size-3.5 mr-1 animate-spin" />
                          ) : (
                            <IconRefresh className="size-3.5 mr-1" />
                          )}
                          Reintentar
                        </Button>
                      )}
                      {isStaleSending(c) && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={recoveringId === c.id}
                          onClick={() => handleUnlockStuck(c.id)}
                          title="Desbloquear campaña detenida hace más de 15 minutos"
                          className="h-8 px-2 text-xs rounded-none whitespace-nowrap text-amber-600"
                        >
                          {recoveringId === c.id ? (
                            <IconLoader2 className="size-3.5 mr-1 animate-spin" />
                          ) : (
                            <IconLockOpen className="size-3.5 mr-1" />
                          )}
                          Desbloquear
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openEditCampaign(c)}
                        title={c.status === "draft" ? "Editar" : "Ver"}
                      >
                        <IconEdit className="size-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDuplicate(c.id)}
                        title="Duplicar como borrador"
                      >
                        <IconCopy className="size-4" />
                      </Button>
                      {c.status !== "sending" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDelete(c.id)}
                          title="Eliminar"
                          className="text-destructive hover:text-destructive"
                        >
                          <IconTrash className="size-4" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  )
}
