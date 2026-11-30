"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Loader2, KeyRound, AlertTriangle, ShieldCheck } from "lucide-react"
import { toast } from "sonner"

export function CreatorActivateForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const token = searchParams.get("token") || ""

  const [checking, setChecking] = React.useState(true)
  const [inviteError, setInviteError] = React.useState<string | null>(null)
  const [performerName, setPerformerName] = React.useState("")
  const [portalEmail, setPortalEmail] = React.useState("")

  const [password, setPassword] = React.useState("")
  const [confirmPassword, setConfirmPassword] = React.useState("")
  const [submitting, setSubmitting] = React.useState(false)

  React.useEffect(() => {
    let active = true
    async function verify() {
      if (!token) {
        if (active) {
          setInviteError("No se encontró ningún token de invitación en el enlace.")
          setChecking(false)
        }
        return
      }
      try {
        const res = await fetch(
          `/api/creator/auth/activate?token=${encodeURIComponent(token)}`
        )
        const data = await res.json().catch(() => null)
        if (!active) return
        if (!res.ok || !data?.valid) {
          setInviteError(
            data?.error || "El enlace de invitación no es válido o ha caducado."
          )
        } else {
          setPerformerName(data.performerName || "")
          setPortalEmail(data.portalEmail || "")
        }
      } catch {
        if (active) setInviteError("Error al verificar la invitación.")
      } finally {
        if (active) setChecking(false)
      }
    }
    verify()
    return () => {
      active = false
    }
  }, [token])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (password.length < 8) {
      toast.error("La contraseña debe tener al menos 8 caracteres")
      return
    }
    if (password !== confirmPassword) {
      toast.error("Las contraseñas no coinciden")
      return
    }
    setSubmitting(true)
    try {
      const res = await fetch("/api/creator/auth/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || "No se pudo activar la cuenta")
      }
      toast.success("Acceso activado correctamente")
      router.push("/creadoras")
      router.refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al activar")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-12 bg-[#09090B]">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-zinc-800 bg-zinc-900/70 text-xs text-zinc-300">
            <ShieldCheck className="size-3.5 text-sky-400" />
            Activación Portal Creadoras
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Configura tu acceso privado
          </h1>
        </div>

        <Card className="bg-[#111114] border-zinc-800/80 text-zinc-100">
          {checking ? (
            <CardContent className="py-12 flex flex-col items-center gap-3">
              <Loader2 className="size-7 animate-spin text-sky-400" />
              <p className="text-sm text-zinc-400">Verificando invitación...</p>
            </CardContent>
          ) : inviteError ? (
            <CardContent className="py-8 space-y-4 text-center">
              <div className="mx-auto size-11 rounded-full bg-rose-500/10 border border-rose-500/30 flex items-center justify-center">
                <AlertTriangle className="size-5 text-rose-400" />
              </div>
              <div className="space-y-1">
                <p className="font-semibold text-white">Invitación no disponible</p>
                <p className="text-sm text-zinc-400">{inviteError}</p>
              </div>
              <Button variant="outline" asChild className="border-zinc-700 text-zinc-200">
                <Link href="/creadoras/login">Ir a iniciar sesión</Link>
              </Button>
            </CardContent>
          ) : (
            <>
              <CardHeader>
                <CardTitle className="text-lg">
                  Hola, {performerName}
                </CardTitle>
                <CardDescription className="text-zinc-400">
                  Elige una contraseña personal para acceder con{" "}
                  <span className="text-zinc-200 font-medium">{portalEmail}</span>.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-zinc-200">
                      Nueva contraseña
                    </label>
                    <Input
                      type="password"
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mínimo 8 caracteres"
                      className="bg-zinc-900 border-zinc-800 text-white"
                      required
                      minLength={8}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-zinc-200">
                      Repetir contraseña
                    </label>
                    <Input
                      type="password"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repite la contraseña"
                      className="bg-zinc-900 border-zinc-800 text-white"
                      required
                      minLength={8}
                    />
                  </div>
                  <Button
                    type="submit"
                    disabled={submitting}
                    className="w-full bg-white text-zinc-950 hover:bg-zinc-200 font-semibold"
                  >
                    {submitting ? (
                      <Loader2 className="mr-2 size-4 animate-spin" />
                    ) : (
                      <KeyRound className="mr-2 size-4" />
                    )}
                    Activar y entrar al Dashboard
                  </Button>
                </form>
              </CardContent>
            </>
          )}
        </Card>
      </div>
    </div>
  )
}
