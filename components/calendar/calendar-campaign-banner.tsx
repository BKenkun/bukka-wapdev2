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
    <div className="w-full bg-[#111113] border-y border-white/10 text-[#F5F3EF]">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-[13px] min-w-0">
          <span className="font-semibold text-[#FA4860] tracking-wide whitespace-nowrap">
            {config.bannerEyebrow}
          </span>
          <span className="text-neutral-500" aria-hidden="true">
            ·
          </span>
          <span className="text-neutral-200 truncate">{config.bannerHeadline}</span>
        </div>

        <Link
          href="/calendar"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-white hover:text-[#FA4860] transition-colors whitespace-nowrap shrink-0"
        >
          <span>{config.bannerCtaLabel}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  )
}
