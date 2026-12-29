import { isCampaignCurrentlyActive } from "@/lib/calendar-config"
import { getCalendarCampaignConfig } from "@/lib/calendar-server"
import { CalendarCampaignBannerClient } from "./calendar-campaign-banner-client"

interface CalendarCampaignBannerProps {
  surface: "home" | "shop"
}

export async function CalendarCampaignBanner({ surface }: CalendarCampaignBannerProps) {
  const config = await getCalendarCampaignConfig()
  if (!isCampaignCurrentlyActive(config)) return null
  if (surface === "home" && !config.showHomeBanner) return null
  if (surface === "shop" && !config.showShopBanner) return null

  return (
    <CalendarCampaignBannerClient
      year={config.year}
      bannerEyebrow={config.bannerEyebrow}
      bannerHeadline={config.bannerHeadline}
      bannerCtaLabel={config.bannerCtaLabel}
    />
  )
}
