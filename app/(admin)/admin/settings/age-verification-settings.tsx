"use client"

import * as React from "react"
import { IconLoader2, IconShieldCheck, IconEye } from "@tabler/icons-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { toast } from "sonner"

interface AgeVerificationData {
  enabled: boolean
  okysafeEnabled: boolean
  title: string
  description: string
  enterButtonText: string
  exitButtonText: string
  exitUrl: string
}

const DEFAULT_DATA: AgeVerificationData = {
  enabled: true,
  okysafeEnabled: true,
  title: "Este es un Sitio Web para adultos",
  description: "Este sitio web contiene material restringido a menores de edad, que incluye desnudez y representaciones explícitas de actividad sexual. Al entrar, afirma que tiene por lo menos 18 años de edad o la mayoría de edad en la jurisdicción desde que está accediendo el sitio web y que da consentimiento en ver contenido sexualmente explícito.",
  enterButtonText: "Tengo 18 años o más - Entrar",
  exitButtonText: "Soy menor de 18 años - Salir",
  exitUrl: "https://www.google.com",
}

export function AgeVerificationSettings() {
  const [isLoading, setIsLoading] = React.useState(true)
  const [isSaving, setIsSaving] = React.useState(false)
  const [data, setData] = React.useState<AgeVerificationData>(DEFAULT_DATA)

  React.useEffect(() => {
    loadSettings()
  }, [])

  const loadSettings = async () => {
    try {
      const response = await fetch("/api/admin/settings/age-verification")
      if (response.ok) {
        const result = await response.json()
        setData({ ...DEFAULT_DATA, ...result })
      }
    } catch (error) {
      console.error("Error loading settings:", error)
    } finally {
      setIsLoading(false)
    }
  }

  const handleSave = async () => {
    setIsSaving(true)
    try {
      const response = await fetch("/api/admin/settings/age-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      })

      if (!response.ok) {
        throw new Error("Error al guardar")
      }

      toast.success("Configuración guardada correctamente")
    } catch (error) {
      toast.error("Error al guardar la configuración")
    } finally {
      setIsSaving(false)
    }
  }

  const updateField = (field: keyof AgeVerificationData, value: string | boolean) => {
    setData((prev) => ({ ...prev, [field]: value }))
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <IconLoader2 className="size-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Estado */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <IconShieldCheck className="size-5" />
            Verificación de Edad
          </CardTitle>
          <CardDescription>
            Configura el modal de verificación de edad que se muestra al entrar al sitio
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Activar verificación de edad</Label>
              <p className="text-sm text-muted-foreground">
                Muestra el modal de verificación antes de acceder al contenido
              </p>
            </div>
            <Switch
              checked={data.enabled}
              onCheckedChange={(checked) => updateField("enabled", checked)}
            />
          </div>

          <Separator />

          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label>Verificación con OkySafe</Label>
              <p className="text-sm text-muted-foreground">
                Usa OkySafe para verificar la edad por email. Si se desactiva, se muestra un verificador simple con aceptación de términos.
              </p>
            </div>
            <Switch
              checked={data.okysafeEnabled}
              onCheckedChange={(checked) => updateField("okysafeEnabled", checked)}
            />
          </div>
        </CardContent>
      </Card>

      {/* Contenido del Modal */}
      <Card>
        <CardHeader>
          <CardTitle>Contenido del Modal</CardTitle>
          <CardDescription>
            Textos que se muestran en el modal de verificación
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <Label htmlFor="title">Título</Label>
            <Input
              id="title"
              value={data.title}
              onChange={(e) => updateField("title", e.target.value)}
              placeholder="Este es un Sitio Web para adultos"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">Descripción</Label>
            <Textarea
              id="description"
              value={data.description}
              onChange={(e) => updateField("description", e.target.value)}
              placeholder="Descripción del aviso de contenido para adultos..."
              rows={4}
            />
          </div>

          <Separator />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="enterButtonText">Texto botón "Entrar"</Label>
              <Input
                id="enterButtonText"
                value={data.enterButtonText}
                onChange={(e) => updateField("enterButtonText", e.target.value)}
                placeholder="Tengo 18 años o más - Entrar"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="exitButtonText">Texto botón "Salir"</Label>
              <Input
                id="exitButtonText"
                value={data.exitButtonText}
                onChange={(e) => updateField("exitButtonText", e.target.value)}
                placeholder="Soy menor de 18 años - Salir"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="exitUrl">URL de salida (cuando pulsa "Salir")</Label>
            <Input
              id="exitUrl"
              value={data.exitUrl}
              onChange={(e) => updateField("exitUrl", e.target.value)}
              placeholder="https://www.google.com"
            />
          </div>
        </CardContent>
      </Card>

      {/* Vista previa */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <IconEye className="size-5" />
            Vista Previa
          </CardTitle>
          <CardDescription>
            Así se verá el modal de verificación de edad
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!data.okysafeEnabled ? (
            <div
              className="bg-white text-neutral-900 border border-neutral-200 shadow-sm overflow-hidden text-left"
              style={{ fontFamily: "Montserrat, sans-serif" }}
            >
              <div className="h-[3px] w-full bg-[#FA4860]" />
              <div className="p-6">
                <p className="text-center font-black uppercase tracking-[-0.02em] text-neutral-900 text-2xl leading-none">
                  BUKKAKERY
                </p>
                <div className="mt-2 flex items-center justify-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.2em]">
                  <span className="text-neutral-900">18+ RESTRICTED</span>
                  <span className="text-neutral-300">|</span>
                  <span className="text-neutral-900">ADULTS ONLY</span>
                </div>
                <div className="my-4 h-px w-full bg-neutral-200" />
                <h2 className="text-center font-black uppercase tracking-[-0.02em] text-neutral-900 text-base mb-3">
                  {data.title || "Warning: This Website is for Adults Only"}
                </h2>
                <p className="text-neutral-600 text-xs mb-3 leading-relaxed">
                  This Website is for use solely by individuals who are at least 18 years of age...
                </p>
                <div className="bg-neutral-50 border border-neutral-200 p-3.5 mb-4">
                  <p className="text-neutral-900 font-extrabold uppercase tracking-[0.06em] text-[10px] mb-2">
                    By clicking &ldquo;{data.enterButtonText || "Yes, I'm older than 18"}&rdquo; below, you confirm:
                  </p>
                  <ul className="text-neutral-600 text-xs space-y-1">
                    <li>• You are at least 18 years of age...</li>
                    <li>• You will promptly leave this Website...</li>
                    <li>• You will not hold the Website&rsquo;s owners responsible...</li>
                    <li>• You acknowledge the Terms of Service...</li>
                  </ul>
                </div>
                <div className="flex flex-col-reverse sm:flex-row gap-3">
                  <span className="flex-1 py-2.5 px-3 border border-neutral-300 text-neutral-900 text-xs font-bold uppercase tracking-[0.1em] text-center">
                    {data.exitButtonText || "I am under 18 - Exit"}
                  </span>
                  <span className="flex-1 py-2.5 px-3 bg-[#FA4860] text-white text-xs font-extrabold uppercase tracking-[0.12em] text-center">
                    {data.enterButtonText || "Yes, I'm older than 18"}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div
              className="bg-white text-neutral-900 border border-neutral-200 shadow-sm overflow-hidden text-center"
              style={{ fontFamily: "Montserrat, sans-serif" }}
            >
              <div className="h-[3px] w-full bg-[#FA4860]" />
              <div className="p-8">
                <p className="font-black uppercase tracking-[-0.02em] text-neutral-900 text-2xl leading-none">
                  BUKKAKERY
                </p>
                <div className="mt-2 flex items-center justify-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.2em]">
                  <span className="text-neutral-900">18+ RESTRICTED</span>
                  <span className="text-neutral-300">|</span>
                  <span className="text-neutral-900">ADULTS ONLY</span>
                </div>
                <div className="my-5 h-px w-full bg-neutral-200" />
                <h2 className="text-neutral-900 font-black uppercase tracking-[-0.02em] mb-3 text-lg">
                  {data.title}
                </h2>
                <p className="text-neutral-600 mb-6 text-sm max-w-md mx-auto leading-relaxed">
                  {data.description}
                </p>
                <div className="flex flex-col gap-2.5 max-w-xs mx-auto">
                  <span className="px-4 py-2.5 bg-[#FA4860] text-white text-xs font-extrabold uppercase tracking-[0.12em]">
                    Verify My Age
                  </span>
                  <span className="px-4 py-2.5 border border-neutral-300 text-neutral-600 text-xs font-bold uppercase tracking-[0.1em]">
                    {data.exitButtonText}
                  </span>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Botón Guardar */}
      <div className="flex justify-end">
        <Button onClick={handleSave} disabled={isSaving}>
          {isSaving && <IconLoader2 className="mr-2 size-4 animate-spin" />}
          Guardar Cambios
        </Button>
      </div>
    </div>
  )
}
