"use client"

import { Check, ChevronDown, Globe } from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { LOCALE_META, SUPPORTED_LOCALE_OPTIONS } from "@/lib/i18n/config"
import { useLocale, useTranslations } from "./locale-provider"

interface LocaleSwitcherProps {
  align?: "start" | "end"
  variant?: "default" | "header"
}

export function LocaleSwitcher({ align = "end", variant = "default" }: LocaleSwitcherProps) {
  const { locale, setLocale, isUpdating } = useLocale()
  const t = useTranslations("footer")
  const current = LOCALE_META[locale]
  const isHeader = variant === "header"

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {isHeader ? (
          <button
            type="button"
            disabled={isUpdating}
            title={current.nativeName}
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
            <ChevronDown className="hidden sm:inline-block w-3 h-3 shrink-0 opacity-70" aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            disabled={isUpdating}
            aria-label={`${t("languageAria")}: ${current.nativeName}`}
            className="inline-flex items-center gap-2 px-3 py-1.5 border text-xs font-bold uppercase tracking-wider transition-opacity hover:opacity-85 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
            style={{
              borderColor: "var(--footer-border-color, var(--border-color))",
              color: "var(--footer-title-color, var(--text-primary))",
              backgroundColor: "transparent",
              fontFamily: "var(--global-font)",
            }}
          >
            <Globe className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{current.nativeName}</span>
            <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-70" aria-hidden="true" />
          </button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={align}
        className="w-44 rounded-none"
        style={{
          backgroundColor: "var(--global-bg, #09090b)",
          borderColor: "var(--footer-border-color, var(--border-color))",
        }}
      >
        {SUPPORTED_LOCALE_OPTIONS.map((option) => {
          const isSelected = option.code === locale
          return (
            <DropdownMenuItem
              key={option.code}
              onSelect={() => {
                void setLocale(option.code)
              }}
              className="flex items-center justify-between gap-2 cursor-pointer rounded-none text-xs font-semibold"
              style={{
                color: isSelected
                  ? "var(--brand-color, #FA4860)"
                  : "var(--text-primary, #FFFFFF)",
              }}
            >
              <span>{option.nativeName}</span>
              <span className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider opacity-70">
                {option.shortLabel}
                {isSelected && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
              </span>
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
