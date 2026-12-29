"use client"

import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { useLocale, useTranslations } from "@/components/locale-provider"
import {
  isDefaultSpanishBannerCta,
  isDefaultSpanishBannerEyebrow,
  isDefaultSpanishBannerHeadline,
} from "@/lib/calendar-config"

interface CalendarCampaignBannerClientProps {
  year: number
  bannerEyebrow: string
  bannerHeadline: string
  bannerCtaLabel: string
}

export function CalendarCampaignBannerClient({
  year,
  bannerEyebrow,
  bannerHeadline,
  bannerCtaLabel,
}: CalendarCampaignBannerClientProps) {
  const { locale } = useLocale()
  const t = useTranslations("calendar")

  const eyebrow =
    locale !== "es" && isDefaultSpanishBannerEyebrow(bannerEyebrow)
      ? t("bannerEyebrow")
      : bannerEyebrow || t("bannerEyebrow")

  const headline =
    locale !== "es" && isDefaultSpanishBannerHeadline(bannerHeadline, year)
      ? t("bannerHeadline", { year })
      : bannerHeadline || t("bannerHeadline", { year })

  const ctaLabel =
    locale !== "es" && isDefaultSpanishBannerCta(bannerCtaLabel)
      ? t("bannerCtaLabel")
      : bannerCtaLabel || t("bannerCtaLabel")

  return (
    <div
      className="w-full border-y"
      style={{
        backgroundColor: "var(--surface-bg, #1A1A1A)",
        borderColor: "var(--border-color, #262626)",
        color: "var(--text-primary, #FFFFFF)",
        fontFamily: "var(--global-font)",
      }}
    >
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-[13px] min-w-0">
          <span
            className="font-extrabold uppercase tracking-wider whitespace-nowrap"
            style={{ color: "var(--brand-color, #FA4860)" }}
          >
            {eyebrow}
          </span>
          <span style={{ color: "var(--text-muted, #999999)" }} aria-hidden="true">
            ·
          </span>
          <span
            className="font-medium truncate"
            style={{ color: "var(--text-secondary, #E0E0E0)" }}
          >
            {headline}
          </span>
        </div>

        <Link
          href="/calendar"
          className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider transition-opacity hover:opacity-80 whitespace-nowrap shrink-0"
          style={{ color: "var(--brand-color, #FA4860)" }}
        >
          <span>{ctaLabel}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  )
}
