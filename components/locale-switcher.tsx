"use client"

import * as React from "react"
import { Check, ChevronDown, Globe } from "lucide-react"
import { LOCALE_META, SUPPORTED_LOCALE_OPTIONS } from "@/lib/i18n/config"
import { useLocale, useTranslations } from "./locale-provider"

interface LocaleSwitcherProps {
  align?: "start" | "end"
  variant?: "default" | "header" | "modal"
}

export function LocaleSwitcher({ align = "end", variant = "default" }: LocaleSwitcherProps) {
  const { locale, setLocale, isUpdating } = useLocale()
  const t = useTranslations("footer")
  const current = LOCALE_META[locale]
  const isHeader = variant === "header"
  const isModal = variant === "modal"

  const [open, setOpen] = React.useState(false)
  const [openUpward, setOpenUpward] = React.useState(false)
  const containerRef = React.useRef<HTMLDivElement>(null)

  const handleToggle = () => {
    if (!open && containerRef.current && typeof window !== "undefined") {
      const rect = containerRef.current.getBoundingClientRect()
      const spaceBelow = window.innerHeight - rect.bottom
      const spaceAbove = rect.top
      setOpenUpward(spaceBelow < 310 && spaceAbove > spaceBelow)
    }
    setOpen((prev) => !prev)
  }

  React.useEffect(() => {
    if (!open) return

    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false)
      }
    }

    document.addEventListener("mousedown", handleClickOutside)
    document.addEventListener("touchstart", handleClickOutside)
    document.addEventListener("keydown", handleKeyDown)
    return () => {
      document.removeEventListener("mousedown", handleClickOutside)
      document.removeEventListener("touchstart", handleClickOutside)
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [open])

  const borderColor = isModal
    ? "var(--border-color)"
    : "var(--footer-border-color, var(--border-color))"

  return (
    <div ref={containerRef} className="relative inline-flex">
      {isHeader ? (
        <button
          type="button"
          disabled={isUpdating}
          onClick={handleToggle}
          title={current.nativeName}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={`${t("languageAria")}: ${current.nativeName}`}
          className="inline-flex items-center gap-0.5 sm:gap-1 px-1 sm:px-1.5 py-0.5 sm:py-1 text-[11px] sm:text-xs font-bold uppercase tracking-wide sm:tracking-wider transition-opacity hover:opacity-80 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
          style={{
            color: "var(--header-nav-text, var(--text-primary))",
            backgroundColor: "transparent",
            fontFamily: "var(--global-font)",
          }}
        >
          <Globe className="w-3.5 h-3.5 sm:w-[18px] sm:h-[18px] shrink-0" aria-hidden="true" />
          <span>{current.shortLabel}</span>
          <ChevronDown
            className={`hidden sm:inline-block w-3 h-3 shrink-0 opacity-70 transition-transform ${open ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>
      ) : (
        <button
          type="button"
          disabled={isUpdating}
          onClick={handleToggle}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={`${t("languageAria")}: ${current.nativeName}`}
          className="inline-flex items-center gap-2 px-3 py-1.5 border text-xs font-bold uppercase tracking-wider transition-opacity hover:opacity-85 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
          style={{
            borderColor,
            color: isModal
              ? "var(--text-primary)"
              : "var(--footer-title-color, var(--text-primary))",
            backgroundColor: isModal ? "var(--surface-bg, transparent)" : "transparent",
            fontFamily: "var(--global-font)",
          }}
        >
          <Globe className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{current.nativeName}</span>
          <ChevronDown
            className={`w-3.5 h-3.5 shrink-0 opacity-70 transition-transform ${open ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>
      )}

      {open && (
        <div
          role="listbox"
          aria-label={t("languageAria")}
          className={`absolute ${align === "start" ? "left-0" : "right-0"} ${
            openUpward ? "bottom-full mb-1.5" : "top-full mt-1.5"
          } z-[120] w-44 border py-1 shadow-lg`}
          style={{
            backgroundColor: "var(--global-bg, #09090b)",
            borderColor,
          }}
        >
          {SUPPORTED_LOCALE_OPTIONS.map((option) => {
            const isSelected = option.code === locale
            return (
              <button
                key={option.code}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  setOpen(false)
                  void setLocale(option.code)
                }}
                className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs font-semibold transition-colors cursor-pointer hover:bg-black/5 dark:hover:bg-white/10"
                style={{
                  color: isSelected
                    ? "var(--brand-color, #FA4860)"
                    : "var(--text-primary, #FFFFFF)",
                  fontFamily: "var(--global-font)",
                }}
              >
                <span>{option.nativeName}</span>
                <span className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider opacity-70">
                  {option.shortLabel}
                  {isSelected && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                </span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
