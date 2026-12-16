import type React from "react"
import { prisma } from "@/lib/prisma"
import { ThemeStylesProvider } from "@/components/theme-styles-provider"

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
    console.error("[AuthLayout] Error loading theme settings:", error)
  }
  return undefined
}

interface AuthLayoutProps {
  children: React.ReactNode
}

export default async function AuthLayout({ children }: AuthLayoutProps) {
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
