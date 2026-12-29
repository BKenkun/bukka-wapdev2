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
  IconPlus,
  IconEdit,
  IconTrash,
  IconArrowLeft,
  IconCopy,
  IconExternalLink,
  IconDeviceFloppy,
  IconLoader2,
  IconPhoto,
  IconSparkles,
} from "@tabler/icons-react"
import { Switch } from "@/components/ui/switch"
import {
  CampaignPromoField,
  type AdminPromoCodeSummary,
} from "@/components/admin/campaign-promo-field"
import { CampaignImageField } from "@/components/admin/campaign-image-field"

type LandingCtaMode = "subscriptions_promo" | "product_checkout" | "custom_url"
type LandingStatus = "draft" | "published"

interface BenefitItem {
  title: string
  description: string
}

interface ProofItem {
  metric: string
  label: string
}

interface FaqItem {
  question: string
  answer: string
}

interface CampaignLandingRecord {
  id: string
  slug: string
  title: string
  status: LandingStatus
  eyebrow: string
  headline: string
  subheadline: string
  heroImageUrl: string
  expiresAt: string | null
  offerLabel: string
  offerDescription: string
  promoCode: string
  ctaMode: LandingCtaMode
  ctaLabel: string
  targetPlanSlug: string
  targetProductId: string
  customCtaUrl: string
  benefits: BenefitItem[]
  proofItems: ProofItem[]
  faqs: FaqItem[]
  showInCreatorPortal: boolean
  createdAt: string
  updatedAt: string
}

type PromoOption = AdminPromoCodeSummary

interface PlanOption {
  id: string
  name: string
  slug: string
  monthlyPrice: number
}

interface ProductOption {
  id: string
  name: string
  slug: string
  price: number
}

const CTA_MODE_LABELS: Record<LandingCtaMode, string> = {
  subscriptions_promo: "Suscripciones + Promo autoaplicada",
  product_checkout: "Checkout directo de producto",
  custom_url: "URL personalizada",
}

const EMPTY_FORM = {
  slug: "",
  title: "",
  status: "draft" as LandingStatus,
  eyebrow: "OFERTA DE LANZAMIENTO",
  headline: "",
  subheadline: "",
  heroImageUrl: "",
  expiresAt: "",
  offerLabel: "DESCUENTO EXCLUSIVO",
  offerDescription: "",
  promoCode: "",
  ctaMode: "subscriptions_promo" as LandingCtaMode,
  ctaLabel: "Activar oferta ahora",
  targetPlanSlug: "",
  targetProductId: "",
  customCtaUrl: "",
  benefits: [
    { title: "Acceso completo en 4K", description: "Disfruta de todo el catálogo original sin límites desde el primer minuto." },
    { title: "Facturación 100% discreta", description: "Privacidad total en el extracto y cancelación en un clic." },
    { title: "Ventajas exclusivas en tienda", description: "Descuentos especiales para miembros activos en productos oficiales." },
  ] as BenefitItem[],
  proofItems: [
    { metric: "4K · 60fps", label: "Calidad de estudio" },
    { metric: "100%", label: "Facturación discreta" },
  ] as ProofItem[],
  faqs: [
    {
      question: "¿Cómo se aplica el descuento?",
      answer: "Al hacer clic en el botón principal el código promocional se aplica automáticamente sin pasos extra.",
    },
  ] as FaqItem[],
  showInCreatorPortal: true,
}

function slugifyClient(val: string): string {
  return val
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80)
}

export default function AdminLandingsPage() {
  const [landings, setLandings] = React.useState<CampaignLandingRecord[]>([])
  const [promoCodes, setPromoCodes] = React.useState<PromoOption[]>([])
  const [plans, setPlans] = React.useState<PlanOption[]>([])
  const [products, setProducts] = React.useState<ProductOption[]>([])
  const [loading, setLoading] = React.useState(true)

  const [mode, setMode] = React.useState<"list" | "editor">("list")
  const [editingId, setEditingId] = React.useState<string | null>(null)
  const [form, setForm] = React.useState({ ...EMPTY_FORM })
  const [saving, setSaving] = React.useState(false)

  const fetchLandings = React.useCallback(async () => {
    try {
      const res = await fetch("/api/admin/landings", { cache: "no-store" })
      if (!res.ok) throw new Error("Error cargando landings")
      const data = await res.json()
      setLandings(data.landings || [])
      setPromoCodes(data.promoCodes || [])
      setPlans(data.plans || [])
      setProducts(data.products || [])
    } catch {
      toast.error("No se pudieron cargar las landing pages")
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    void fetchLandings()
  }, [fetchLandings])

  function openNew() {
    setEditingId(null)
    setForm({
      ...EMPTY_FORM,
      benefits: EMPTY_FORM.benefits.map((b) => ({ ...b })),
      proofItems: EMPTY_FORM.proofItems.map((p) => ({ ...p })),
      faqs: EMPTY_FORM.faqs.map((f) => ({ ...f })),
    })
    setMode("editor")
  }

  function openEdit(l: CampaignLandingRecord) {
    setEditingId(l.id)
    setForm({
      slug: l.slug,
      title: l.title,
      status: l.status,
      eyebrow: l.eyebrow,
      headline: l.headline,
      subheadline: l.subheadline,
      heroImageUrl: l.heroImageUrl,
      expiresAt: l.expiresAt ? l.expiresAt.slice(0, 16) : "",
      offerLabel: l.offerLabel,
      offerDescription: l.offerDescription,
      promoCode: l.promoCode,
      ctaMode: l.ctaMode,
      ctaLabel: l.ctaLabel,
      targetPlanSlug: l.targetPlanSlug,
      targetProductId: l.targetProductId,
      customCtaUrl: l.customCtaUrl,
      benefits: l.benefits.map((b) => ({ ...b })),
      proofItems: l.proofItems.map((p) => ({ ...p })),
      faqs: l.faqs.map((f) => ({ ...f })),
      showInCreatorPortal: l.showInCreatorPortal !== false,
    })
    setMode("editor")
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (!form.title.trim() || !form.slug.trim() || !form.headline.trim() || !form.ctaLabel.trim()) {
      toast.error("Completa título, slug, titular principal y texto del botón")
      return
    }
    setSaving(true)
    try {
      const payload = {
        ...form,
        expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : null,
      }
      const url = editingId ? `/api/admin/landings/${editingId}` : "/api/admin/landings"
      const method = editingId ? "PATCH" : "POST"
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (!res.ok) {
        toast.error(data.error || "Error al guardar la landing")
        return
      }
      setEditingId(data.landing.id)
      toast.success("Landing guardada correctamente")
      await fetchLandings()
      setMode("list")
    } catch {
      toast.error("Error de red al guardar")
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(id: string) {
    try {
      const res = await fetch(`/api/admin/landings/${id}`, { method: "DELETE" })
      if (!res.ok) {
        toast.error("No se pudo eliminar")
        return
      }
      toast.success("Landing eliminada")
      await fetchLandings()
    } catch {
      toast.error("Error de red")
    }
  }

  async function copyUrl(slug: string, withRefTemplate = false) {
    const origin = typeof window !== "undefined" ? window.location.origin : ""
    const url = withRefTemplate
      ? `${origin}/oferta/${slug}?ref=CODIGO`
      : `${origin}/oferta/${slug}`
    try {
      await navigator.clipboard.writeText(url)
      toast.success(withRefTemplate ? "URL con plantilla ?ref= copiada" : "URL de landing copiada")
    } catch {
      toast.error("No se pudo copiar la URL")
    }
  }

  if (mode === "editor") {
    return (
      <form onSubmit={handleSave} className="px-4 lg:px-6 space-y-6 max-w-5xl">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setMode("list")}
              className="rounded-none"
            >
              <IconArrowLeft className="size-4 mr-1.5" />
              Volver
            </Button>
            <div>
              <div className="text-xs uppercase tracking-wider text-muted-foreground">
                Marketing / Landing Pages
              </div>
              <h1 className="text-xl font-bold tracking-tight">
                {editingId ? form.title || "Editar landing" : "Nueva landing de campaña"}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {editingId && form.status === "published" && form.slug && (
              <Button
                type="button"
                variant="outline"
                asChild
                className="rounded-none"
              >
                <a href={`/oferta/${form.slug}`} target="_blank" rel="noopener noreferrer">
                  <IconExternalLink className="size-4 mr-1.5" />
                  Ver pública
                </a>
              </Button>
            )}
            <Button
              type="submit"
              disabled={saving}
              className="rounded-none bg-[#FA4860] hover:bg-[#e13b52] text-white"
            >
              {saving ? (
                <IconLoader2 className="size-4 mr-1.5 animate-spin" />
              ) : (
                <IconDeviceFloppy className="size-4 mr-1.5" />
              )}
              Guardar landing
            </Button>
          </div>
        </div>

        {/* Section 1: URL & Publishing */}
        <section className="border bg-card p-5 space-y-4">
          <h2 className="text-xs font-bold uppercase tracking-wider border-b pb-3">
            01 · Identidad y Publicación
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs uppercase tracking-wider text-muted-foreground">
                Título interno / SEO *
              </label>
              <Input
                value={form.title}
                onChange={(e) => {
                  const val = e.target.value
                  setForm((f) => ({
                    ...f,
                    title: val,
                    slug: !editingId && !f.slug ? slugifyClient(val) : f.slug,
                  }))
                }}
                placeholder="Oferta de Lanzamiento"
                className="rounded-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs uppercase tracking-wider text-muted-foreground">
                Slug público (/oferta/...) *
              </label>
              <Input
                value={form.slug}
                onChange={(e) => setForm((f) => ({ ...f, slug: slugifyClient(e.target.value) }))}
                placeholder="lanzamiento-2026"
                className="rounded-none font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs uppercase tracking-wider text-muted-foreground">
                Estado
              </label>
              <Select
                value={form.status}
                onValueChange={(v) => setForm((f) => ({ ...f, status: v as LandingStatus }))}
              >
                <SelectTrigger className="rounded-none">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Borrador (oculta)</SelectItem>
                  <SelectItem value="published">Publicada (accesible)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          {form.slug && (
            <div className="text-xs text-muted-foreground font-mono">
              URL pública: <strong className="text-foreground">/oferta/{form.slug}</strong> · Compatible automáticamente con{" "}
              <strong className="text-foreground">/oferta/{form.slug}?ref=CODIGO_CREADORA</strong>
            </div>
          )}
          <div className="pt-3 border-t flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold">Mostrar en Portal de Creadoras</div>
              <p className="text-xs text-muted-foreground">
                Cuando la landing esté publicada y vigente, las creadoras y partners verán su enlace directo con <span className="font-mono">?ref=</span> listo para copiar en 1 clic.
              </p>
            </div>
            <Switch
              checked={form.showInCreatorPortal}
              onCheckedChange={(checked) =>
                setForm((f) => ({ ...f, showInCreatorPortal: Boolean(checked) }))
              }
              aria-label="Mostrar en Portal de Creadoras"
            />
          </div>
        </section>

        {/* Section 2: Hero & Countdown */}
        <section className="border bg-card p-5 space-y-4">
          <h2 className="text-xs font-bold uppercase tracking-wider border-b pb-3">
            02 · Cabecera Hero y Cuenta Atrás
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs uppercase tracking-wider text-muted-foreground">
                Antetítulo (Eyebrow)
              </label>
              <Input
                value={form.eyebrow}
                onChange={(e) => setForm((f) => ({ ...f, eyebrow: e.target.value }))}
                placeholder="OFERTA ESPECIAL DE LANZAMIENTO"
                className="rounded-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs uppercase tracking-wider text-muted-foreground">
                Fecha límite cuenta atrás (opcional)
              </label>
              <Input
                type="datetime-local"
                value={form.expiresAt}
                onChange={(e) => setForm((f) => ({ ...f, expiresAt: e.target.value }))}
                className="rounded-none"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs uppercase tracking-wider text-muted-foreground">
              Titular principal *
            </label>
            <Input
              value={form.headline}
              onChange={(e) => setForm((f) => ({ ...f, headline: e.target.value }))}
              placeholder="Acceso total al universo Bukkakery con descuento de estreno"
              className="rounded-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs uppercase tracking-wider text-muted-foreground">
              Subtítulo / Propuesta de valor
            </label>
            <Textarea
              rows={3}
              value={form.subheadline}
              onChange={(e) => setForm((f) => ({ ...f, subheadline: e.target.value }))}
              placeholder="Explica de forma concreta qué incluye esta oferta y por qué aprovecharla ahora."
              className="rounded-none"
            />
          </div>
          <CampaignImageField
            value={form.heroImageUrl}
            onChange={(url) => setForm((f) => ({ ...f, heroImageUrl: url }))}
            label="Imagen Hero 16:9 (URL o subida directa a R2)"
            placeholder="https://... o /images/..."
          />
        </section>

        {/* Section 3: Configurable CTA & Promo Code */}
        <section className="border bg-card p-5 space-y-4">
          <h2 className="text-xs font-bold uppercase tracking-wider border-b pb-3">
            03 · Acción del Botón Principal (CTA) y Código Promocional
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs uppercase tracking-wider text-muted-foreground">
                Comportamiento del botón principal *
              </label>
              <Select
                value={form.ctaMode}
                onValueChange={(v) => setForm((f) => ({ ...f, ctaMode: v as LandingCtaMode }))}
              >
                <SelectTrigger className="rounded-none">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="subscriptions_promo">
                    1. (Recomendado) Abrir suscripciones con promo autoaplicada
                  </SelectItem>
                  <SelectItem value="product_checkout">
                    2. Ir directo al checkout de un producto
                  </SelectItem>
                  <SelectItem value="custom_url">
                    3. Redirigir a URL personalizada
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs uppercase tracking-wider text-muted-foreground">
                Texto del botón CTA *
              </label>
              <Input
                value={form.ctaLabel}
                onChange={(e) => setForm((f) => ({ ...f, ctaLabel: e.target.value }))}
                placeholder="Activar mi descuento"
                className="rounded-none"
              />
            </div>
          </div>

          {form.ctaMode === "subscriptions_promo" && (
            <div className="space-y-1.5">
              <label className="text-xs uppercase tracking-wider text-muted-foreground">
                Plan destacado en /suscripciones (opcional)
              </label>
              <Select
                value={form.targetPlanSlug || "__none__"}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, targetPlanSlug: v === "__none__" ? "" : v }))
                }
              >
                <SelectTrigger className="rounded-none">
                  <SelectValue placeholder="Mostrar todos los planes sin destacar uno específico" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Sin plan específico</SelectItem>
                  {plans.map((p) => (
                    <SelectItem key={p.id} value={p.slug}>
                      {p.name} ({p.monthlyPrice.toFixed(2)} €)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {form.ctaMode === "product_checkout" && (
            <div className="space-y-1.5">
              <label className="text-xs uppercase tracking-wider text-muted-foreground">
                Producto de tienda para checkout directo *
              </label>
              <Select
                value={form.targetProductId || "__none__"}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, targetProductId: v === "__none__" ? "" : v }))
                }
              >
                <SelectTrigger className="rounded-none">
                  <SelectValue placeholder="Selecciona un producto activo" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Seleccionar producto...</SelectItem>
                  {products.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} — {p.price.toFixed(2)} €
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {form.ctaMode === "custom_url" && (
            <div className="space-y-1.5">
              <label className="text-xs uppercase tracking-wider text-muted-foreground">
                URL de destino personalizada (/ruta o https://...) *
              </label>
              <Input
                value={form.customCtaUrl}
                onChange={(e) => setForm((f) => ({ ...f, customCtaUrl: e.target.value }))}
                placeholder="/shop o https://..."
                className="rounded-none"
              />
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t items-start">
            <CampaignPromoField
              value={form.promoCode}
              promoCodes={promoCodes}
              loading={loading}
              label="Código promocional vinculado"
              placeholder="LANZAMIENTO20"
              expectedScope={
                form.ctaMode === "subscriptions_promo"
                  ? "subscription"
                  : form.ctaMode === "product_checkout"
                    ? "shop"
                    : "all"
              }
              onChange={(code) => setForm((f) => ({ ...f, promoCode: code }))}
            />
            <div className="space-y-1.5">
              <label className="text-xs uppercase tracking-wider text-muted-foreground">
                Etiqueta de oferta
              </label>
              <Input
                value={form.offerLabel}
                onChange={(e) => setForm((f) => ({ ...f, offerLabel: e.target.value }))}
                placeholder="AHORRO DE LANZAMIENTO"
                className="rounded-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs uppercase tracking-wider text-muted-foreground">
                Descripción corta de la oferta
              </label>
              <Input
                value={form.offerDescription}
                onChange={(e) => setForm((f) => ({ ...f, offerDescription: e.target.value }))}
                placeholder="20% de descuento directo en tu primer ciclo"
                className="rounded-none"
              />
            </div>
          </div>
        </section>

        {/* Section 4: Benefits */}
        <section className="border bg-card p-5 space-y-4">
          <div className="flex items-center justify-between border-b pb-3">
            <h2 className="text-xs font-bold uppercase tracking-wider">
              04 · Beneficios Numerados
            </h2>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-none"
              onClick={() =>
                setForm((f) => ({
                  ...f,
                  benefits: [...f.benefits, { title: "", description: "" }],
                }))
              }
            >
              <IconPlus className="size-3.5 mr-1" /> Añadir beneficio
            </Button>
          </div>
          <div className="space-y-3">
            {form.benefits.map((b, idx) => (
              <div key={idx} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-start">
                <Input
                  value={b.title}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      benefits: f.benefits.map((item, i) =>
                        i === idx ? { ...item, title: e.target.value } : item
                      ),
                    }))
                  }
                  placeholder={`Beneficio ${idx + 1} · Título`}
                  className="md:col-span-4 rounded-none"
                />
                <Input
                  value={b.description}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      benefits: f.benefits.map((item, i) =>
                        i === idx ? { ...item, description: e.target.value } : item
                      ),
                    }))
                  }
                  placeholder="Descripción concreta del beneficio"
                  className="md:col-span-7 rounded-none"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="md:col-span-1 text-destructive"
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      benefits: f.benefits.filter((_, i) => i !== idx),
                    }))
                  }
                >
                  <IconTrash className="size-4" />
                </Button>
              </div>
            ))}
          </div>
        </section>

        {/* Section 5: Proof & FAQs */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="border bg-card p-5 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="text-xs font-bold uppercase tracking-wider">
                05 · Datos / Garantías (opcional)
              </h2>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-none"
                onClick={() =>
                  setForm((f) => ({
                    ...f,
                    proofItems: [...f.proofItems, { metric: "", label: "" }],
                  }))
                }
              >
                <IconPlus className="size-3.5 mr-1" /> Añadir
              </Button>
            </div>
            <div className="space-y-2">
              {form.proofItems.map((p, idx) => (
                <div key={idx} className="flex gap-2">
                  <Input
                    value={p.metric}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        proofItems: f.proofItems.map((item, i) =>
                          i === idx ? { ...item, metric: e.target.value } : item
                        ),
                      }))
                    }
                    placeholder="4K · 60fps"
                    className="rounded-none w-32 font-mono"
                  />
                  <Input
                    value={p.label}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        proofItems: f.proofItems.map((item, i) =>
                          i === idx ? { ...item, label: e.target.value } : item
                        ),
                      }))
                    }
                    placeholder="Calidad original"
                    className="rounded-none flex-1"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-destructive"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        proofItems: f.proofItems.filter((_, i) => i !== idx),
                      }))
                    }
                  >
                    <IconTrash className="size-4" />
                  </Button>
                </div>
              ))}
            </div>
          </section>

          <section className="border bg-card p-5 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="text-xs font-bold uppercase tracking-wider">
                06 · Preguntas Frecuentes (opcional)
              </h2>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-none"
                onClick={() =>
                  setForm((f) => ({
                    ...f,
                    faqs: [...f.faqs, { question: "", answer: "" }],
                  }))
                }
              >
                <IconPlus className="size-3.5 mr-1" /> Añadir FAQ
              </Button>
            </div>
            <div className="space-y-3">
              {form.faqs.map((faq, idx) => (
                <div key={idx} className="space-y-2 border p-3">
                  <div className="flex gap-2">
                    <Input
                      value={faq.question}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          faqs: f.faqs.map((item, i) =>
                            i === idx ? { ...item, question: e.target.value } : item
                          ),
                        }))
                      }
                      placeholder="Pregunta"
                      className="rounded-none flex-1"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-destructive"
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          faqs: f.faqs.filter((_, i) => i !== idx),
                        }))
                      }
                    >
                      <IconTrash className="size-4" />
                    </Button>
                  </div>
                  <Textarea
                    rows={2}
                    value={faq.answer}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        faqs: f.faqs.map((item, i) =>
                          i === idx ? { ...item, answer: e.target.value } : item
                        ),
                      }))
                    }
                    placeholder="Respuesta clara y directa"
                    className="rounded-none"
                  />
                </div>
              ))}
            </div>
          </section>
        </div>
      </form>
    )
  }

  return (
    <div className="px-4 lg:px-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
        <div>
          <div className="text-xs uppercase tracking-wider text-muted-foreground">
            Negocio y Marketing
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Landing Pages de Campaña</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Publica páginas de oferta en <span className="font-mono">/oferta/[slug]</span> con cuenta atrás, código promocional autoaplicable y soporte para enlaces de creadoras (<span className="font-mono">?ref=</span>).
          </p>
        </div>
        <Button
          onClick={openNew}
          className="rounded-none bg-[#FA4860] hover:bg-[#e13b52] text-white shrink-0"
        >
          <IconPlus className="size-4 mr-1.5" />
          Nueva landing
        </Button>
      </div>

      <div className="border bg-card">
        {loading ? (
          <div className="p-10 text-center text-sm text-muted-foreground">
            Cargando landing pages...
          </div>
        ) : landings.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <IconPhoto className="size-10 mx-auto text-muted-foreground/50" />
            <div className="font-semibold">Aún no hay landing pages de campaña</div>
            <p className="text-sm text-muted-foreground max-w-md mx-auto">
              Crea una página dedicada para tu oferta de lanzamiento, elige la acción del botón principal y compártela en tus campañas de email y con tus creadoras.
            </p>
            <Button
              onClick={openNew}
              className="rounded-none bg-[#FA4860] hover:bg-[#e13b52] text-white mt-2"
            >
              <IconPlus className="size-4 mr-1.5" />
              Crear primera landing
            </Button>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Landing / Ruta</TableHead>
                <TableHead>Modo CTA</TableHead>
                <TableHead>Código Promo</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {landings.map((l) => (
                <TableRow key={l.id}>
                  <TableCell>
                    <div className="font-semibold">{l.title}</div>
                    <div className="text-xs font-mono text-muted-foreground">
                      /oferta/{l.slug}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs">{CTA_MODE_LABELS[l.ctaMode]}</TableCell>
                  <TableCell className="font-mono text-xs">
                    {l.promoCode || <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell>
                    <span
                      className={`text-xs font-bold uppercase tracking-wider ${
                        l.status === "published" ? "text-emerald-600" : "text-muted-foreground"
                      }`}
                    >
                      {l.status === "published" ? "Publicada" : "Borrador"}
                    </span>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => copyUrl(l.slug, false)}
                        title="Copiar enlace"
                      >
                        <IconCopy className="size-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => copyUrl(l.slug, true)}
                        title="Copiar enlace con plantilla ?ref=CODIGO"
                      >
                        <IconSparkles className="size-4" />
                      </Button>
                      {l.status === "published" && (
                        <Button variant="ghost" size="sm" asChild title="Abrir página pública">
                          <a href={`/oferta/${l.slug}`} target="_blank" rel="noopener noreferrer">
                            <IconExternalLink className="size-4" />
                          </a>
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openEdit(l)}
                        title="Editar"
                      >
                        <IconEdit className="size-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDelete(l.id)}
                        title="Eliminar"
                        className="text-destructive hover:text-destructive"
                      >
                        <IconTrash className="size-4" />
                      </Button>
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
