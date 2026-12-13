"use client"

import { useRouter } from "next/navigation"
import { ChevronDown } from "lucide-react"
import { useTranslations } from "@/components/locale-provider"

interface ForumSortSelectProps {
  currentSort: string
  categorySlug?: string
}

export function ForumSortSelect({ currentSort, categorySlug }: ForumSortSelectProps) {
  const router = useRouter()
  const t = useTranslations("forum")

  const handleSortChange = (newSort: string) => {
    const params = new URLSearchParams()
    if (categorySlug) params.set("categoria", categorySlug)
    if (newSort !== "recent") params.set("orden", newSort)
    const queryString = params.toString()
    router.push(`/forum${queryString ? `?${queryString}` : ""}`)
  }

  return (
    <div className="relative inline-flex items-center">
      <select
        aria-label={t("sortTopicsAria")}
        value={currentSort}
        onChange={(e) => handleSortChange(e.target.value)}
        className="appearance-none px-3.5 py-2 pr-9 font-montserrat text-[13px] font-medium cursor-pointer outline-none transition-colors"
        style={{
          backgroundColor: "var(--form-input-bg, var(--surface-bg))",
          border: "1px solid var(--form-input-border, var(--border-color))",
          color: "var(--form-input-text, var(--text-primary))",
        }}
      >
        <option value="recent">{t("sortRecent")}</option>
        <option value="popular">{t("sortPopular")}</option>
        <option value="replies">{t("sortReplies")}</option>
      </select>
      <ChevronDown
        className="w-4 h-4 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
        style={{ color: "var(--text-muted)" }}
      />
    </div>
  )
}
