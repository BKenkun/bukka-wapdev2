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
    console.error("Error loading theme settings for admin auth:", error)
  }
  return undefined
}

export default async function AdminAuthLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const initialTheme = await getThemeSettings()

  return (
    <ThemeStylesProvider initialTheme={initialTheme}>
      {children}
    </ThemeStylesProvider>
  )
}
