import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { isCampaignCurrentlyActive } from "@/lib/calendar-config"
import { getCalendarCampaignConfig } from "@/lib/calendar-server"

interface CalendarCampaignBannerProps {
  surface: "home" | "shop"
}

export async function CalendarCampaignBanner({ surface }: CalendarCampaignBannerProps) {
  const config = await getCalendarCampaignConfig()
  if (!isCampaignCurrentlyActive(config)) return null
  if (surface === "home" && !config.showHomeBanner) return null
  if (surface === "shop" && !config.showShopBanner) return null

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
            {config.bannerEyebrow}
          </span>
          <span style={{ color: "var(--text-muted, #999999)" }} aria-hidden="true">
            ·
          </span>
          <span
            className="font-medium truncate"
            style={{ color: "var(--text-secondary, #E0E0E0)" }}
          >
            {config.bannerHeadline}
          </span>
        </div>

        <Link
          href="/calendar"
          className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider transition-opacity hover:opacity-80 whitespace-nowrap shrink-0"
          style={{ color: "var(--brand-color, #FA4860)" }}
        >
          <span>{config.bannerCtaLabel}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  )
}
