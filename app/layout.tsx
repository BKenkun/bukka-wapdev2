import type React from "react"
import type { Metadata } from "next"
import { Montserrat } from "next/font/google"
import "./globals.css"
import { Providers } from "./providers"
import { getSeoMetadata } from "@/lib/get-site-settings"
import { ClarityScript } from "@/components/clarity-script"
import { getRequestLocale, getRequestMessages } from "@/lib/i18n/server"
import { auth } from "@/auth"

const Analytics = () => null

const montserrat = Montserrat({
  subsets: ["latin"],
  variable: "--font-montserrat",
  display: "swap",
})

export async function generateMetadata(): Promise<Metadata> {
  const seo = await getSeoMetadata()
  const rawBaseUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "http://localhost:3000"
  let metadataBase: URL
  try {
    metadataBase = new URL(rawBaseUrl.startsWith("http") ? rawBaseUrl : `https://${rawBaseUrl}`)
  } catch {
    metadataBase = new URL("http://localhost:3000")
  }

  return {
    metadataBase,
    title: {
      default: seo.title,
      template: `%s | ${seo.siteName}`,
    },
    description: seo.description,
    icons: seo.favicon
      ? {
          icon: seo.favicon,
          apple: seo.favicon,
        }
      : {
          icon: "/64x64.svg",
          apple: "/apple-icon.png",
        },
    openGraph: {
      title: seo.title,
      description: seo.description,
      siteName: seo.siteName,
      type: "website",
      images: ["/64x64.svg"],
    },
    twitter: {
      card: "summary_large_image",
      title: seo.title,
      description: seo.description,
      images: ["/64x64.svg"],
    },
  }
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const [locale, initialSession] = await Promise.all([
    getRequestLocale(),
    auth().catch(() => null),
  ])
  const messages = await getRequestMessages(locale)

  return (
    <html lang={locale} suppressHydrationWarning>
      <body className={`${montserrat.variable} font-sans antialiased bg-black text-white`} suppressHydrationWarning>
        <Providers
          initialLocale={locale}
          initialMessages={messages}
          initialSession={initialSession}
        >
          {children}
        </Providers>
        <Analytics />
        <ClarityScript />
      </body>
    </html>
  )
}
