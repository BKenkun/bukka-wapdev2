import type React from "react"
import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import { ThemeStylesProvider } from "@/components/theme-styles-provider"

export const metadata: Metadata = {
  title: "Affiliate Portal | Bukkakery",
  description: "Private affiliate analytics, referral links, and payouts portal",
  robots: {
    index: false,
    follow: false,
  },
}

async function getThemeSettings(): Promise<Record<string, unknown> | undefined> {
  try {
    const themeSetting = await prisma.siteSettings.findUnique({
      where: { key: "design_theme" },
    })
    if (themeSetting?.value) {
      return themeSetting.value as Record<string, unknown>
    }
    const buttonsSetting = await prisma.siteSettings.findUnique({
      where: { key: "design_buttons" },
    })
    if (buttonsSetting?.value) {
      return { buttons: buttonsSetting.value } as Record<string, unknown>
    }
  } catch (error) {
    console.error("[CreatorPortalLayout] Error loading theme settings:", error)
  }
  return undefined
}

export default async function CreatorPortalLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const initialTheme = await getThemeSettings()

  return (
    <ThemeStylesProvider initialTheme={initialTheme}>
      <div
        className="min-h-screen"
        style={{
          backgroundColor: "var(--global-bg, #ffffff)",
          color: "var(--text-primary, #000000)",
          fontFamily: "var(--global-font, 'Montserrat', sans-serif)",
        }}
      >
        {children}
      </div>
    </ThemeStylesProvider>
  )
}
