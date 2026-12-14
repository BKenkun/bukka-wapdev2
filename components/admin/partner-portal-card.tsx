"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { toast } from "sonner"
import {
  KeyRound,
  Mail,
  Link2,
  Copy,
  Check,
  Loader2,
  ShieldCheck,
} from "lucide-react"

interface PartnerPortalCardProps {
  referralCodeId: string
  partnerName: string
}

interface PartnerPortalState {
  id: string | null
  name: string
  portalEmail: string | null
  portalActive: boolean
  hasPassword: boolean
  portalPayoutMethod: string | null
  portalPayoutDetails: string | null
  hasPendingInvite: boolean
  linkedCodes: string[]
}

export function PartnerPortalCard({
  referralCodeId,
  partnerName,
}: PartnerPortalCardProps) {
  const [loading, setLoading] = React.useState(true)
  const [portalEmail, setPortalEmail] = React.useState("")
  const [portalActive, setPortalActive] = React.useState(false)
  const [hasPassword, setHasPassword] = React.useState(false)
  const [hasPendingInvite, setHasPendingInvite] = React.useState(false)
  const [payoutMethod, setPayoutMethod] = React.useState<string | null>(null)
  const [payoutDetails, setPayoutDetails] = React.useState<string | null>(null)
  const [linkedCodes, setLinkedCodes] = React.useState<string[]>([])
  const [accountName, setAccountName] = React.useState(partnerName)

  const [manualPassword, setManualPassword] = React.useState("")
  const [inviteUrl, setInviteUrl] = React.useState<string | null>(null)
  const [copied, setCopied] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [inviting, setInviting] = React.useState(false)

  React.useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      try {
        const res = await fetch(`/api/admin/referral-codes/${referralCodeId}/portal`)
        const data = await res.json().catch(() => null)
        if (!active || !res.ok || !data?.portal) return
        const p = data.portal as PartnerPortalState
        setAccountName(p.name || partnerName)
        setPortalEmail(p.portalEmail || "")
        setPortalActive(Boolean(p.portalActive))
        setHasPassword(Boolean(p.hasPassword))
        setHasPendingInvite(Boolean(p.hasPendingInvite))
        setPayoutMethod(p.portalPayoutMethod ?? null)
        setPayoutDetails(p.portalPayoutDetails ?? null)
        setLinkedCodes(Array.isArray(p.linkedCodes) ? p.linkedCodes : [])
      } catch {
        // Non-blocking
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => {
      active = false
    }
  }, [referralCodeId, partnerName])

  async function savePortalSettings(opts?: { withPassword?: boolean }) {
    setSaving(true)
    try {
      const payload: Record<string, unknown> = {
        portalEmail: portalEmail.trim() || null,
        portalActive,
      }
      if (opts?.withPassword) {
        if (manualPassword.trim().length < 8) {
          toast.error("La contraseña debe tener al menos 8 caracteres")
          setSaving(false)
          return
        }
        payload.password = manualPassword
      }

      const res = await fetch(`/api/admin/referral-codes/${referralCodeId}/portal`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || "Error al guardar acceso")
      }

      setHasPassword(Boolean(data?.portal?.hasPassword))
      if (Array.isArray(data?.portal?.linkedCodes)) {
        setLinkedCodes(data.portal.linkedCodes)
      }
      if (opts?.withPassword) {
        setManualPassword("")
        setHasPendingInvite(false)
        toast.success("Contraseña del portal actualizada")
      } else {
        toast.success("Configuración del portal guardada")
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al guardar")
    } finally {
      setSaving(false)
    }
  }

  async function generateInvite(sendEmail: boolean) {
    const cleanEmail = portalEmail.trim().toLowerCase()
    if (!cleanEmail) {
      toast.error("Introduce primero el email de acceso para el portal")
      return
    }
    setInviting(true)
    try {
      const res = await fetch(`/api/admin/referral-codes/${referralCodeId}/portal`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ portalEmail: cleanEmail, sendEmail }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || "No se pudo generar la invitación")
      }

      setPortalEmail(data.portalEmail)
      setPortalActive(true)
      setHasPendingInvite(true)
      setInviteUrl(data.activateUrl)
      if (Array.isArray(data.linkedCodes)) {
        setLinkedCodes(data.linkedCodes)
      }

      if (sendEmail) {
        if (data.emailSent) {
          toast.success(`Invitación enviada a ${data.portalEmail}`)
        } else {
          toast.warning(
            "Enlace generado, pero el servidor de email no pudo enviarlo. Cópialo manualmente."
          )
        }
      } else {
        toast.success("Enlace de activación listo para copiar")
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al invitar")
    } finally {
      setInviting(false)
    }
  }

  function copyUrl() {
    if (!inviteUrl) return
    navigator.clipboard
      .writeText(inviteUrl)
      .then(() => {
        setCopied(true)
        toast.success("Enlace de activación copiado")
        setTimeout(() => setCopied(false), 2000)
      })
      .catch(() => toast.error("No se pudo copiar"))
  }

  return (
    <Card>
      <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="size-4 text-sky-500" />
            Portal privado de afiliado ({accountName})
          </CardTitle>
          <CardDescription>
            Permite que este colaborador externo acceda a{" "}
            <code className="text-xs">/creadoras</code> con sesión aislada para ver sus estadísticas y solicitar pagos.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {loading ? (
            <Badge variant="outline">Cargando...</Badge>
          ) : hasPassword ? (
            <Badge variant="default">Contraseña activa</Badge>
          ) : hasPendingInvite ? (
            <Badge variant="secondary">Invitación pendiente</Badge>
          ) : (
            <Badge variant="outline">Sin configurar</Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {linkedCodes.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span>Códigos incluidos en su dashboard:</span>
            {linkedCodes.map((c) => (
              <Badge key={c} variant="outline" className="font-mono text-xs">
                {c}
              </Badge>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
          <div className="md:col-span-2 space-y-1.5">
            <label className="text-sm font-medium">
              Email de acceso al portal
            </label>
            <Input
              type="email"
              value={portalEmail}
              onChange={(e) => setPortalEmail(e.target.value)}
              placeholder="afiliado@ejemplo.com"
              disabled={loading}
            />
          </div>

          <div className="flex items-center justify-between rounded-md border px-3 py-2">
            <div>
              <p className="text-sm font-medium">Acceso habilitado</p>
              <p className="text-xs text-muted-foreground">
                Desactívalo para revocar su login
              </p>
            </div>
            <Switch
              checked={portalActive}
              onCheckedChange={setPortalActive}
              disabled={loading}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={saving || loading}
            onClick={() => savePortalSettings()}
          >
            {saving && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
            Guardar email y estado
          </Button>

          <Button
            type="button"
            size="sm"
            disabled={inviting || loading}
            onClick={() => generateInvite(true)}
          >
            {inviting ? (
              <Loader2 className="mr-1.5 size-3.5 animate-spin" />
            ) : (
              <Mail className="mr-1.5 size-3.5" />
            )}
            Enviar invitación por email
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={inviting || loading}
            onClick={() => generateInvite(false)}
          >
            <Link2 className="mr-1.5 size-3.5" />
            Generar enlace (WhatsApp)
          </Button>
        </div>

        {inviteUrl && (
          <div className="rounded-md border border-sky-500/30 bg-sky-500/5 p-3 space-y-2">
            <p className="text-xs font-medium text-sky-400">
              Enlace directo de activación (caduca en 7 días):
            </p>
            <div className="flex items-center gap-2">
              <Input
                readOnly
                value={inviteUrl}
                className="font-mono text-xs h-8"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={copyUrl}
              >
                {copied ? (
                  <Check className="size-3.5 text-emerald-500" />
                ) : (
                  <Copy className="size-3.5" />
                )}
              </Button>
            </div>
          </div>
        )}

        <div className="border-t pt-4 grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
          <div className="space-y-1.5">
            <label className="text-sm font-medium flex items-center gap-1.5">
              <KeyRound className="size-3.5 text-muted-foreground" />
              Asignar contraseña manualmente (opcional)
            </label>
            <div className="flex gap-2">
              <Input
                type="password"
                value={manualPassword}
                onChange={(e) => setManualPassword(e.target.value)}
                placeholder="Mínimo 8 caracteres"
                disabled={loading}
              />
              <Button
                type="button"
                variant="outline"
                disabled={saving || loading || !manualPassword}
                onClick={() => savePortalSettings({ withPassword: true })}
              >
                Establecer
              </Button>
            </div>
          </div>

          {(payoutMethod || payoutDetails) && (
            <div className="rounded-md border bg-muted/30 p-2.5 text-xs space-y-0.5">
              <p className="font-medium text-foreground">
                Datos de cobro guardados por el afiliado:
              </p>
              <p className="text-muted-foreground">
                {payoutMethod || "Sin método"} · {payoutDetails || "—"}
              </p>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
