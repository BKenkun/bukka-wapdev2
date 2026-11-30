"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Loader2, Lock, ShieldCheck } from "lucide-react"
import { toast } from "sonner"

export function CreatorLoginForm() {
  const router = useRouter()
  const [email, setEmail] = React.useState("")
  const [password, setPassword] = React.useState("")
  const [loading, setLoading] = React.useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!email.trim() || !password) {
      toast.error("Introduce tu email y contraseña")
      return
    }
    setLoading(true)
    try {
      const res = await fetch("/api/creator/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || "Credenciales inválidas")
      }
      toast.success(`Bienvenida, ${data?.name || "creadora"}`)
      router.push("/creadoras")
      router.refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo iniciar sesión")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-12 bg-[#09090B]">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-zinc-800 bg-zinc-900/70 text-xs text-zinc-300">
            <ShieldCheck className="size-3.5 text-sky-400" />
            Portal Privado de Creadoras
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Acceso al Dashboard
          </h1>
          <p className="text-sm text-zinc-400">
            Consulta tus referidos, comisiones acumuladas y solicita tus liquidaciones.
          </p>
        </div>

        <Card className="bg-[#111114] border-zinc-800/80 text-zinc-100">
          <CardHeader>
            <CardTitle className="text-lg">Iniciar sesión</CardTitle>
            <CardDescription className="text-zinc-400">
              Utiliza las credenciales exclusivas del portal asignadas por administración.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-zinc-200">
                  Email del portal
                </label>
                <Input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tu-email@creadora.com"
                  className="bg-zinc-900 border-zinc-800 text-white placeholder:text-zinc-500"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-zinc-200">
                  Contraseña
                </label>
                <Input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="bg-zinc-900 border-zinc-800 text-white placeholder:text-zinc-500"
                  required
                />
              </div>

              <Button
                type="submit"
                disabled={loading}
                className="w-full bg-white text-zinc-950 hover:bg-zinc-200 font-semibold"
              >
                {loading ? (
                  <Loader2 className="mr-2 size-4 animate-spin" />
                ) : (
                  <Lock className="mr-2 size-4" />
                )}
                Entrar a mi Dashboard
              </Button>
            </form>
          </CardContent>
        </Card>

        <p className="text-center text-xs text-zinc-500 leading-relaxed">
          Esta sesión es aislada y exclusiva para consultar tus estadísticas y cobros.
          Si aún no tienes acceso o caducó tu enlace, contacta con el equipo.
        </p>
      </div>
    </div>
  )
}
