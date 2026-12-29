"use client"

import * as React from "react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { ImageIcon, Loader2, Upload, X } from "lucide-react"
import { toast } from "sonner"

interface CampaignImageFieldProps {
  value: string
  onChange: (url: string) => void
  label?: string
  placeholder?: string
  folder?: string
}

export function CampaignImageField({
  value,
  onChange,
  label = "Imagen principal / Hero (opcional)",
  placeholder = "https://cdn.bukkakery.com/...",
  folder = "banners",
}: CampaignImageFieldProps) {
  const inputRef = React.useRef<HTMLInputElement | null>(null)
  const [uploading, setUploading] = React.useState(false)
  const [previewError, setPreviewError] = React.useState(false)

  React.useEffect(() => {
    setPreviewError(false)
  }, [value])

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setUploading(true)
    try {
      const formData = new FormData()
      formData.append("file", file)
      formData.append("folder", folder)

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.url) {
        throw new Error(data?.error || "No se pudo subir la imagen")
      }
      onChange(String(data.url))
      toast.success("Imagen subida correctamente")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al subir la imagen")
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ""
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-medium">{label}</label>
        <div className="flex items-center gap-1.5">
          {value.trim() && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs text-muted-foreground"
              onClick={() => onChange("")}
            >
              <X className="size-3 mr-1" />
              Quitar
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 px-2.5 text-xs whitespace-nowrap"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
          >
            {uploading ? (
              <Loader2 className="size-3.5 mr-1.5 animate-spin" />
            ) : (
              <Upload className="size-3.5 mr-1.5" />
            )}
            {uploading ? "Subiendo..." : "Subir imagen"}
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>
      </div>

      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />

      {value.trim() && (
        <div className="border rounded-md overflow-hidden bg-muted/30 max-w-xs">
          {!previewError ? (
            <img
              src={value}
              alt="Vista previa de imagen de campaña"
              referrerPolicy="no-referrer"
              onError={() => setPreviewError(true)}
              className="w-full aspect-video object-cover block"
            />
          ) : (
            <div className="w-full aspect-video flex flex-col items-center justify-center gap-1 text-xs text-muted-foreground p-3 text-center">
              <ImageIcon className="size-4" />
              <span>No se pudo cargar la vista previa de esta URL</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
