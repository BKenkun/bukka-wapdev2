"use client"

import { useState } from "react"
import { Languages, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { useLocale, useTranslations } from "@/components/locale-provider"
import type { TranslatableEntityType } from "@/lib/i18n/content-types"

interface UgcTranslateButtonProps {
  entityType: Extract<
    TranslatableEntityType,
    "COMMENT" | "PHOTO_COMMENT" | "FORUM_POST" | "FORUM_REPLY"
  >
  entityId: string
  fields?: string[]
  isTranslated: boolean
  showingOriginal: boolean
  onTranslated: (translatedFields: Record<string, string>) => void
  onToggleOriginal: () => void
  className?: string
}

/**
 * On-demand translate button for User-Generated Content (video comments, photo comments,
 * forum topics, and forum replies). Translates via server cache + AI provider and lets
 * readers toggle seamlessly between original and translated text.
 */
export function UgcTranslateButton({
  entityType,
  entityId,
  fields = ["content"],
  isTranslated,
  showingOriginal,
  onTranslated,
  onToggleOriginal,
  className = "",
}: UgcTranslateButtonProps) {
  const { locale } = useLocale()
  const t = useTranslations("translation")
  const [loading, setLoading] = useState(false)

  const handleClick = async () => {
    if (isTranslated) {
      onToggleOriginal()
      return
    }
    if (loading) return

    setLoading(true)
    try {
      const response = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entityType,
          entityId,
          targetLocale: locale,
          fields,
        }),
      })

      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { code?: string }
        if (response.status === 503 || data.code === "TRANSLATION_PROVIDER_UNCONFIGURED") {
          toast.info(t("providerUnavailable"))
        } else if (response.status === 429) {
          toast.error(t("rateLimited"))
        } else {
          toast.error(t("translateError"))
        }
        return
      }

      const data = (await response.json()) as { fields?: Record<string, string> }
      if (data.fields) {
        onTranslated(data.fields)
      }
    } catch {
      toast.error(t("translateError"))
    } finally {
      setLoading(false)
    }
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={loading}
      className={`inline-flex items-center gap-1.5 text-[12px] font-medium cursor-pointer hover:opacity-75 transition-opacity disabled:opacity-50 bg-transparent border-none p-0 ${className}`}
      style={{ color: isTranslated && !showingOriginal ? "var(--brand-color)" : "var(--text-muted)" }}
    >
      {loading ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
      ) : (
        <Languages className="w-3.5 h-3.5" />
      )}
      <span>
        {loading
          ? t("translating")
          : isTranslated
            ? showingOriginal
              ? t("showTranslation")
              : t("showOriginal")
            : t("translate")}
      </span>
    </button>
  )
}
