"use client"

import * as React from "react"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { DATE_PRESETS, type DatePresetValue } from "./types"

export interface PeriodFilterLabels {
  presets?: Partial<Record<DatePresetValue, string>>
  typePlaceholder?: string
  allTypes?: string
  newSub?: string
  renewal?: string
  shop?: string
}

interface PeriodFilterBarProps {
  preset: DatePresetValue
  onPresetChange: (value: DatePresetValue) => void
  from: string
  to: string
  onFromChange: (value: string) => void
  onToChange: (value: string) => void
  conversionType?: string
  onConversionTypeChange?: (value: string) => void
  ownerType?: string
  onOwnerTypeChange?: (value: string) => void
  darkSurface?: boolean
  labels?: PeriodFilterLabels
}

export function PeriodFilterBar({
  preset,
  onPresetChange,
  from,
  to,
  onFromChange,
  onToChange,
  conversionType,
  onConversionTypeChange,
  ownerType,
  onOwnerTypeChange,
  darkSurface = false,
  labels,
}: PeriodFilterBarProps) {
  const portalContainerStyle: React.CSSProperties | undefined = darkSurface
    ? {
        backgroundColor: "var(--surface-bg)",
        borderColor: "var(--border-color)",
      }
    : undefined

  const portalInputStyle: React.CSSProperties | undefined = darkSurface
    ? {
        backgroundColor: "var(--form-input-bg)",
        borderColor: "var(--form-input-border)",
        color: "var(--form-input-text)",
      }
    : undefined

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 border p-3 ${
        darkSurface ? "rounded-none" : "rounded-lg bg-card border-border"
      }`}
      style={portalContainerStyle}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {DATE_PRESETS.map((p) => {
          const active = preset === p.value
          const labelText = labels?.presets?.[p.value] ?? p.label

          if (darkSurface) {
            return (
              <button
                key={p.value}
                type="button"
                onClick={() => onPresetChange(p.value)}
                className="px-2.5 py-1.5 text-xs rounded-none uppercase tracking-wider transition-opacity cursor-pointer"
                style={
                  active
                    ? {
                        backgroundColor: "var(--btn-primary-bg, #35b1a4)",
                        color: "var(--btn-primary-text, #FFFFFF)",
                        fontWeight: 700,
                      }
                    : {
                        backgroundColor: "transparent",
                        color: "var(--text-muted)",
                        fontWeight: 600,
                      }
                }
              >
                {labelText}
              </button>
            )
          }

          return (
            <button
              key={p.value}
              type="button"
              onClick={() => onPresetChange(p.value)}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              }`}
            >
              {labelText}
            </button>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {preset === "custom" && (
          <div className="flex items-center gap-1.5">
            <Input
              type="date"
              value={from}
              onChange={(e) => onFromChange(e.target.value)}
              className={`h-8 w-[140px] text-xs ${darkSurface ? "rounded-none" : ""}`}
              style={portalInputStyle}
            />
            <span
              className="text-xs"
              style={darkSurface ? { color: "var(--text-muted)" } : undefined}
            >
              –
            </span>
            <Input
              type="date"
              value={to}
              onChange={(e) => onToChange(e.target.value)}
              className={`h-8 w-[140px] text-xs ${darkSurface ? "rounded-none" : ""}`}
              style={portalInputStyle}
            />
          </div>
        )}

        {onOwnerTypeChange && ownerType && (
          <Select value={ownerType} onValueChange={onOwnerTypeChange}>
            <SelectTrigger
              className={`h-8 w-[145px] text-xs ${darkSurface ? "rounded-none" : ""}`}
              style={portalInputStyle}
            >
              <SelectValue placeholder="Titular" />
            </SelectTrigger>
            <SelectContent style={portalContainerStyle}>
              <SelectItem value="all">Todos los titulares</SelectItem>
              <SelectItem value="performer">Solo actrices</SelectItem>
              <SelectItem value="partner">Solo terceros</SelectItem>
            </SelectContent>
          </Select>
        )}

        {onConversionTypeChange && conversionType && (
          <Select value={conversionType} onValueChange={onConversionTypeChange}>
            <SelectTrigger
              className={`h-8 w-[180px] text-xs ${darkSurface ? "rounded-none" : ""}`}
              style={portalInputStyle}
            >
              <SelectValue placeholder={labels?.typePlaceholder ?? "Tipo"} />
            </SelectTrigger>
            <SelectContent
              className={darkSurface ? "rounded-none" : undefined}
              style={
                darkSurface
                  ? {
                      backgroundColor: "var(--surface-bg)",
                      borderColor: "var(--border-color)",
                      color: "var(--text-primary)",
                    }
                  : undefined
              }
            >
              <SelectItem value="all">
                {labels?.allTypes ?? "Todas las conversiones"}
              </SelectItem>
              <SelectItem value="SUBSCRIPTION_NEW">
                {labels?.newSub ?? "Nuevas suscripciones"}
              </SelectItem>
              <SelectItem value="SUBSCRIPTION_RENEWAL">
                {labels?.renewal ?? "Renovaciones"}
              </SelectItem>
              <SelectItem value="SHOP_PURCHASE">
                {labels?.shop ?? "Compras tienda"}
              </SelectItem>
            </SelectContent>
          </Select>
        )}
      </div>
    </div>
  )
}
