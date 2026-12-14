"use client"

import * as React from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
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
import { toast } from "sonner"
import {
  IconCheck,
  IconX,
  IconExternalLink,
  IconCopy,
  IconLoader2,
  IconTrash,
  IconEye,
  IconUserCheck,
} from "@tabler/icons-react"

export interface AffiliateApplicationItem {
  id: string
  name: string
  email: string
  primaryPlatform: string
  followerCount: number
  socialLinks: Array<{ platform: string; url: string }>
  country: string | null
  pitch: string
  status: "PENDING" | "APPROVED" | "REJECTED"
  adminNotes: string | null
  rejectionReason: string | null
  reviewedBy: string | null
  reviewedAt: string | null
  affiliateAccountId: string | null
  referralCodeId: string | null
  referralCode: { id: string; code: string; isActive: boolean } | null
  createdAt: string
}

const PLATFORM_LABELS: Record<string, string> = {
  x: "X / Twitter",
  instagram: "Instagram",
  tiktok: "TikTok",
  onlyfans: "OnlyFans / Fansly",
  youtube: "YouTube",
  telegram: "Telegram / Discord",
  website: "Web / Blog",
  agency: "Agencia / Red",
  other: "Otra",
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw)
    return u.protocol === "https:" || u.protocol === "http:"
  } catch {
    return false
  }
}

function suggestCodeFromName(name: string): string {
  const clean = name
    .toUpperCase()
    .replace(/^@/, "")
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 12)
  return clean ? `${clean}10` : "PARTNER10"
}

interface AffiliateApplicationsTabProps {
  onPendingCountChange?: (count: number) => void
  onApproved?: () => void
}

export function AffiliateApplicationsTab({
  onPendingCountChange,
  onApproved,
}: AffiliateApplicationsTabProps) {
  const [applications, setApplications] = React.useState<AffiliateApplicationItem[]>([])
  const [counts, setCounts] = React.useState({
    PENDING: 0,
    APPROVED: 0,
    REJECTED: 0,
    TOTAL: 0,
  })
  const [statusFilter, setStatusFilter] = React.useState<
    "PENDING" | "APPROVED" | "REJECTED" | "ALL"
  >("PENDING")
  const [loading, setLoading] = React.useState(true)

  // Inspect / Approve dialog
  const [selected, setSelected] = React.useState<AffiliateApplicationItem | null>(null)
  const [dialogMode, setDialogMode] = React.useState<"review" | "reject">("review")
  const [codeInput, setCodeInput] = React.useState("")
  const [discountInput, setDiscountInput] = React.useState("10")
  const [commissionInput, setCommissionInput] = React.useState("20")
  const [continueRecurring, setContinueRecurring] = React.useState(true)
  const [sendEmail, setSendEmail] = React.useState(true)
  const [adminNotes, setAdminNotes] = React.useState("")
  const [rejectionReason, setRejectionReason] = React.useState("")
  const [submitting, setSubmitting] = React.useState(false)

  // Post-approval activation link banner inside dialog
  const [approvedResult, setApprovedResult] = React.useState<{
    name: string
    code: string
    activateUrl: string
    emailSent: boolean
  } | null>(null)

  const fetchApplications = React.useCallback(
    async (filter: "PENDING" | "APPROVED" | "REJECTED" | "ALL") => {
      setLoading(true)
      try {
        const qs = filter === "ALL" ? "" : `?status=${filter}`
        const res = await fetch(`/api/admin/referrals/applications${qs}`)
        const data = await res.json()
        if (res.ok && Array.isArray(data?.applications)) {
          setApplications(data.applications)
          if (data.counts) {
            setCounts(data.counts)
            onPendingCountChange?.(data.counts.PENDING ?? 0)
          }
        }
      } catch {
        toast.error("Error al cargar solicitudes de afiliados")
      } finally {
        setLoading(false)
      }
    },
    [onPendingCountChange]
  )

  React.useEffect(() => {
    fetchApplications(statusFilter)
  }, [statusFilter, fetchApplications])

  function openReviewDialog(app: AffiliateApplicationItem, mode: "review" | "reject") {
    setSelected(app)
    setDialogMode(mode)
    setApprovedResult(null)
    setCodeInput(suggestCodeFromName(app.name))
    setDiscountInput("10")
    setCommissionInput("20")
    setContinueRecurring(true)
    setSendEmail(true)
    setAdminNotes(app.adminNotes || "")
    setRejectionReason(app.rejectionReason || "")
  }

  async function handleApprove(e: React.FormEvent) {
    e.preventDefault()
    if (!selected) return
    setSubmitting(true)
    try {
      const res = await fetch(`/api/admin/referrals/applications/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "approve",
          code: codeInput.trim().toUpperCase(),
          discountPercent: Number(discountInput) || 0,
          commissionPercent: Number(commissionInput) || 0,
          continueRecurringOnDisable: continueRecurring,
          sendEmail,
          adminNotes: adminNotes.trim(),
        }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || "No se pudo aprobar la solicitud")
      }
      setApprovedResult({
        name: selected.name,
        code: data.referralCode?.code || codeInput.trim().toUpperCase(),
        activateUrl: data.activateUrl,
        emailSent: Boolean(data.emailSent),
      })
      toast.success("Solicitud aprobada y cuenta de afiliado creada")
      fetchApplications(statusFilter)
      onApproved?.()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al aprobar")
    } finally {
      setSubmitting(false)
    }
  }

  async function handleReject(e: React.FormEvent) {
    e.preventDefault()
    if (!selected) return
    setSubmitting(true)
    try {
      const res = await fetch(`/api/admin/referrals/applications/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reject",
          rejectionReason: rejectionReason.trim(),
          adminNotes: adminNotes.trim(),
        }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || "No se pudo rechazar")
      }
      toast.success("Solicitud rechazada")
      setSelected(null)
      fetchApplications(statusFilter)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al rechazar")
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("¿Eliminar permanentemente esta solicitud?")) return
    try {
      const res = await fetch(`/api/admin/referrals/applications/${id}`, {
        method: "DELETE",
      })
      if (!res.ok) throw new Error()
      toast.success("Solicitud eliminada")
      fetchApplications(statusFilter)
    } catch {
      toast.error("Error al eliminar la solicitud")
    }
  }

  function copyText(text: string, msg: string) {
    navigator.clipboard
      .writeText(text)
      .then(() => toast.success(msg))
      .catch(() => toast.error("No se pudo copiar"))
  }

  return (
    <Card>
      <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <CardTitle>Solicitudes de entrada al Programa de Afiliados</CardTitle>
          <CardDescription>
            Revisa perfiles públicos, seguidores y plan de tráfico antes de aprobar y
            generar su código + acceso privado al portal.
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: "PENDING", label: `Pendientes (${counts.PENDING})` },
              { key: "APPROVED", label: `Aprobadas (${counts.APPROVED})` },
              { key: "REJECTED", label: `Rechazadas (${counts.REJECTED})` },
              { key: "ALL", label: `Todas (${counts.TOTAL})` },
            ] as const
          ).map((f) => (
            <Button
              key={f.key}
              type="button"
              size="sm"
              variant={statusFilter === f.key ? "default" : "outline"}
              onClick={() => setStatusFilter(f.key)}
            >
              {f.label}
            </Button>
          ))}
        </div>
      </CardHeader>

      <CardContent className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Fecha</TableHead>
              <TableHead>Solicitante</TableHead>
              <TableHead>Plataforma y alcance</TableHead>
              <TableHead>Redes acreditadas</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8">
                  <IconLoader2 className="size-6 animate-spin mx-auto" />
                </TableCell>
              </TableRow>
            ) : applications.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="text-center py-10 text-muted-foreground text-sm"
                >
                  No hay solicitudes en este estado.
                </TableCell>
              </TableRow>
            ) : (
              applications.map((app) => (
                <TableRow key={app.id}>
                  <TableCell className="text-xs tabular-nums whitespace-nowrap text-muted-foreground">
                    {new Date(app.createdAt).toLocaleDateString("es-ES")}
                  </TableCell>
                  <TableCell>
                    <div className="font-medium text-sm">{app.name}</div>
                    <div className="text-xs text-muted-foreground">{app.email}</div>
                    {app.country && (
                      <div className="text-[11px] text-muted-foreground">
                        Audiencia: {app.country}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-xs">
                    <div className="font-medium">
                      {PLATFORM_LABELS[app.primaryPlatform] || app.primaryPlatform}
                    </div>
                    <div className="text-muted-foreground tabular-nums">
                      {app.followerCount.toLocaleString("es-ES")} seguidores / alcance
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1 max-w-[240px]">
                      {app.socialLinks.slice(0, 3).map((link, idx) =>
                        isSafeHttpUrl(link.url) ? (
                          <a
                            key={idx}
                            href={link.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-primary hover:underline inline-flex items-center gap-1 truncate"
                          >
                            <IconExternalLink className="size-3 shrink-0" />
                            <span className="truncate">
                              {link.url.replace(/^https?:\/\/(www\.)?/i, "")}
                            </span>
                          </a>
                        ) : null
                      )}
                      {app.socialLinks.length > 3 && (
                        <span className="text-[11px] text-muted-foreground">
                          +{app.socialLinks.length - 3} enlaces más
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    {app.status === "PENDING" ? (
                      <Badge
                        variant="outline"
                        className="border-amber-500/30 bg-amber-500/10 text-amber-500"
                      >
                        Pendiente
                      </Badge>
                    ) : app.status === "APPROVED" ? (
                      <div className="space-y-1">
                        <Badge
                          variant="outline"
                          className="border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
                        >
                          Aprobada
                        </Badge>
                        {app.referralCode && (
                          <div>
                            <Link
                              href={`/admin/referidos/${app.referralCode.id}`}
                              className="font-mono text-xs font-semibold hover:underline"
                            >
                              {app.referralCode.code}
                            </Link>
                          </div>
                        )}
                      </div>
                    ) : (
                      <Badge
                        variant="outline"
                        className="border-rose-500/30 bg-rose-500/10 text-rose-500"
                      >
                        Rechazada
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1.5">
                      {app.status === "PENDING" ? (
                        <>
                          <Button
                            size="sm"
                            onClick={() => openReviewDialog(app, "review")}
                          >
                            <IconUserCheck className="mr-1.5 size-3.5" />
                            Revisar y aprobar
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openReviewDialog(app, "reject")}
                          >
                            <IconX className="size-4 text-rose-500" />
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openReviewDialog(app, "review")}
                          >
                            <IconEye className="mr-1.5 size-3.5" />
                            Ver detalle
                          </Button>
                          {app.status === "REJECTED" && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleDelete(app.id)}
                              title="Eliminar solicitud"
                            >
                              <IconTrash className="size-4 text-muted-foreground" />
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </CardContent>

      {/* Review / Approve / Reject Dialog */}
      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) {
            setSelected(null)
            setApprovedResult(null)
          }
        }}
      >
        <DialogContent className="max-w-xl text-foreground max-h-[90vh] overflow-y-auto">
          {approvedResult ? (
            <div className="space-y-4">
              <DialogHeader>
                <DialogTitle>¡Afiliado aprobado y activado!</DialogTitle>
                <DialogDescription>
                  Se ha creado la cuenta de portal y el código{" "}
                  <strong className="font-mono text-foreground">
                    {approvedResult.code}
                  </strong>{" "}
                  para {approvedResult.name}.
                </DialogDescription>
              </DialogHeader>

              <div className="rounded-md border p-3.5 bg-muted/40 space-y-2">
                <p className="text-xs font-medium">
                  Enlace único de activación (válido 7 días):
                </p>
                <div className="flex items-center gap-2">
                  <Input
                    readOnly
                    value={approvedResult.activateUrl}
                    className="font-mono text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      copyText(
                        approvedResult.activateUrl,
                        "Enlace de activación copiado"
                      )
                    }
                  >
                    <IconCopy className="mr-1.5 size-3.5" />
                    Copiar
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  {approvedResult.emailSent
                    ? "También se ha enviado la invitación automáticamente por email."
                    : "Comparte este enlace directamente por email o DM para que configure su contraseña."}
                </p>
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  onClick={() => {
                    setSelected(null)
                    setApprovedResult(null)
                  }}
                >
                  Cerrar
                </Button>
              </div>
            </div>
          ) : selected ? (
            <div className="space-y-5">
              <DialogHeader>
                <DialogTitle>
                  {dialogMode === "reject"
                    ? `Rechazar solicitud de ${selected.name}`
                    : selected.status === "PENDING"
                      ? `Revisar y aprobar a ${selected.name}`
                      : `Detalle de solicitud · ${selected.name}`}
                </DialogTitle>
                <DialogDescription>
                  {selected.email} ·{" "}
                  {PLATFORM_LABELS[selected.primaryPlatform] ||
                    selected.primaryPlatform}{" "}
                  · {selected.followerCount.toLocaleString("es-ES")} seguidores
                  {selected.country ? ` · ${selected.country}` : ""}
                </DialogDescription>
              </DialogHeader>

              {/* Verified Social Links & Pitch Summary */}
              <div className="space-y-3 rounded-md border p-3.5 bg-muted/30 text-sm">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
                    Redes y enlaces aportados
                  </p>
                  <div className="space-y-1">
                    {selected.socialLinks.map((link, idx) =>
                      isSafeHttpUrl(link.url) ? (
                        <div key={idx} className="flex items-center gap-2 text-xs">
                          <span className="font-medium text-muted-foreground w-28 shrink-0">
                            {PLATFORM_LABELS[link.platform] || link.platform}:
                          </span>
                          <a
                            href={link.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-primary hover:underline inline-flex items-center gap-1 break-all"
                          >
                            {link.url}
                            <IconExternalLink className="size-3 shrink-0" />
                          </a>
                        </div>
                      ) : null
                    )}
                  </div>
                </div>

                <div className="pt-2 border-t">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                    Plan de promoción y audiencia
                  </p>
                  <p className="text-xs leading-relaxed whitespace-pre-wrap">
                    {selected.pitch}
                  </p>
                </div>
              </div>

              {selected.status === "PENDING" && dialogMode === "review" ? (
                <form onSubmit={handleApprove} className="space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="text-xs font-medium">Código asignado *</label>
                      <Input
                        value={codeInput}
                        onChange={(e) =>
                          setCodeInput(e.target.value.toUpperCase())
                        }
                        maxLength={32}
                        required
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium">Dto. Fan (%)</label>
                      <Input
                        type="number"
                        min="0"
                        max="100"
                        step="1"
                        value={discountInput}
                        onChange={(e) => setDiscountInput(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium">Comisión (%)</label>
                      <Input
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        value={commissionInput}
                        onChange={(e) => setCommissionInput(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="space-y-2.5 rounded-md border p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium">
                        Mantener renovaciones si el código se pausa
                      </span>
                      <Switch
                        checked={continueRecurring}
                        onCheckedChange={setContinueRecurring}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium">
                        Enviar invitación de activación por email al aprobar
                      </span>
                      <Switch
                        checked={sendEmail}
                        onCheckedChange={setSendEmail}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium">
                      Notas internas (opcional)
                    </label>
                    <Textarea
                      rows={2}
                      value={adminNotes}
                      onChange={(e) => setAdminNotes(e.target.value)}
                      placeholder="Ej: Perfil verificado en X con buen engagement."
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <Button
                      type="button"
                      variant="ghost"
                      className="text-rose-500 hover:text-rose-600"
                      onClick={() => setDialogMode("reject")}
                    >
                      Rechazar en su lugar
                    </Button>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setSelected(null)}
                      >
                        Cancelar
                      </Button>
                      <Button type="submit" disabled={submitting}>
                        {submitting ? (
                          <IconLoader2 className="mr-2 size-4 animate-spin" />
                        ) : (
                          <IconCheck className="mr-1.5 size-4" />
                        )}
                        Aprobar y crear acceso
                      </Button>
                    </div>
                  </div>
                </form>
              ) : selected.status === "PENDING" && dialogMode === "reject" ? (
                <form onSubmit={handleReject} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium">
                      Motivo del rechazo (opcional)
                    </label>
                    <Textarea
                      rows={2}
                      value={rejectionReason}
                      onChange={(e) => setRejectionReason(e.target.value)}
                      placeholder="Ej: Audiencia insuficiente o perfiles privados sin verificar."
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium">
                      Notas internas (opcional)
                    </label>
                    <Textarea
                      rows={2}
                      value={adminNotes}
                      onChange={(e) => setAdminNotes(e.target.value)}
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setDialogMode("review")}
                    >
                      Volver
                    </Button>
                    <Button
                      type="submit"
                      variant="destructive"
                      disabled={submitting}
                    >
                      {submitting && (
                        <IconLoader2 className="mr-2 size-4 animate-spin" />
                      )}
                      Confirmar rechazo
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="space-y-3 text-xs text-muted-foreground">
                  {selected.reviewedAt && (
                    <p>
                      Revisada el{" "}
                      {new Date(selected.reviewedAt).toLocaleString("es-ES")} por{" "}
                      <strong className="text-foreground">
                        {selected.reviewedBy || "Admin"}
                      </strong>
                    </p>
                  )}
                  {selected.rejectionReason && (
                    <p className="text-rose-500">
                      Motivo rechazo: {selected.rejectionReason}
                    </p>
                  )}
                  {selected.adminNotes && (
                    <p>Notas internas: {selected.adminNotes}</p>
                  )}
                  <div className="flex justify-end gap-2 pt-2">
                    {selected.referralCode && (
                      <Button variant="outline" size="sm" asChild>
                        <Link href={`/admin/referidos/${selected.referralCode.id}`}>
                          Abrir código {selected.referralCode.code}
                        </Link>
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setSelected(null)}
                    >
                      Cerrar
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </Card>
  )
}
