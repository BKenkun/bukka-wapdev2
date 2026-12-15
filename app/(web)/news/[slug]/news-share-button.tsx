"use client"

import { useState } from "react"
import { Check, Share2 } from "lucide-react"
import { useTranslations } from "@/components/locale-provider"

interface NewsShareButtonProps {
  title: string
}

export function NewsShareButton({ title }: NewsShareButtonProps) {
  const t = useTranslations("news")
  const [copied, setCopied] = useState(false)

  const handleShare = async () => {
    const url = typeof window !== "undefined" ? window.location.href : ""
    if (!url) return

    try {
      if (navigator.share) {
        await navigator.share({ title, url })
        return
      }
    } catch {
      // Fall back to clipboard copy if user cancels or share fails
    }

    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Ignore clipboard permission errors
    }
  }

  return (
    <button
      type="button"
      onClick={handleShare}
      className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] transition-opacity hover:opacity-75 cursor-pointer"
      style={{
        color: copied ? "var(--brand-color, #FA4860)" : "var(--text-muted)",
        fontFamily: "var(--global-font, var(--font-montserrat, Montserrat, sans-serif))",
      }}
    >
      {copied ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
      <span>{copied ? t("linkCopied") : t("share")}</span>
    </button>
  )
}
