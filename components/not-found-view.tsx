"use client"

import Link from "next/link"
import { Home, Play } from "lucide-react"
import { useTranslations } from "@/components/locale-provider"

export function NotFoundView() {
  const t = useTranslations("notFound")
  const tNav = useTranslations("nav")

  const quickLinks = [
    { label: tNav("videos"), href: "/videos" },
    { label: tNav("performers"), href: "/performers" },
    { label: tNav("shop"), href: "/shop" },
    { label: tNav("news"), href: "/news" },
  ]

  return (
    <main
      className="flex-1 flex flex-col justify-center min-h-[calc(100vh-220px)] px-4 sm:px-6 md:px-8 py-16 md:py-24"
      style={{
        backgroundColor: "var(--global-bg, #000000)",
        color: "var(--text-primary, #FFFFFF)",
        fontFamily: "var(--global-font, 'Montserrat', sans-serif)",
      }}
    >
      <div className="w-full max-w-2xl mx-auto flex flex-col items-center text-center motion-safe:animate-[fadeInUp_0.2s_cubic-bezier(0.16,1,0.3,1)_both]">
        {/* Clean unboxed editorial metadata */}
        <p
          className="flex items-center gap-2.5 text-xs sm:text-sm font-medium tracking-wide mb-5"
          style={{ color: "var(--text-muted, #999999)" }}
        >
          <span>{t("errorLabel")} 404</span>
          <span aria-hidden="true">·</span>
          <span>{t("pageNotFound")}</span>
        </p>

        {/* Dominant typographic focal anchor */}
        <div
          className="text-[clamp(5.25rem,14vw,9.25rem)] font-black leading-none tracking-tight tabular-nums select-none"
          style={{ color: "var(--text-primary, #FFFFFF)" }}
          aria-hidden="true"
        >
          404
        </div>

        {/* Precision brand hairline rule */}
        <div
          className="h-[2px] w-16 my-7"
          style={{ backgroundColor: "var(--brand-color, #FA4860)" }}
          aria-hidden="true"
        />

        {/* Headline */}
        <h1
          className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-balance mb-4"
          style={{ color: "var(--text-primary, #FFFFFF)" }}
        >
          {t("heading")}
        </h1>

        {/* Concise helper copy */}
        <p
          className="text-sm sm:text-base leading-relaxed max-w-md mb-10"
          style={{ color: "var(--text-muted, #999999)" }}
        >
          {t("description")}
        </p>

        {/* Actions: single clear primary CTA + secondary navigation */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 w-full sm:w-auto">
          <Link
            href="/"
            className="btn-primary inline-flex items-center justify-center gap-2.5 whitespace-nowrap shrink-0 w-full sm:w-auto min-h-[44px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"
          >
            <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t("backToHome")}</span>
          </Link>

          <Link
            href="/videos"
            className="btn-secondary inline-flex items-center justify-center gap-2.5 whitespace-nowrap shrink-0 w-full sm:w-auto min-h-[44px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-primary)]"
          >
            <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t("exploreVideos")}</span>
          </Link>
        </div>

        {/* Quiet site navigation links */}
        <nav
          aria-label={t("exploreSectionsAria")}
          className="w-full max-w-md mt-14 pt-8 border-t flex flex-wrap items-center justify-center gap-x-8 gap-y-3"
          style={{ borderColor: "var(--border-color, #262626)" }}
        >
          {quickLinks.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="text-sm font-medium whitespace-nowrap shrink-0 transition-opacity duration-150 hover:opacity-100 opacity-75 hover:underline underline-offset-4"
              style={{ color: "var(--text-primary, #FFFFFF)" }}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </div>
    </main>
  )
}
