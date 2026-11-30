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
}: PeriodFilterBarProps) {
  const containerClass = darkSurface
    ? "bg-[#111114] border-zinc-800/80"
    : "bg-card border-border"

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 ${containerClass}`}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {DATE_PRESETS.map((p) => {
          const active = preset === p.value
          return (
            <button
              key={p.value}
              type="button"
              onClick={() => onPresetChange(p.value)}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                active
                  ? darkSurface
                    ? "bg-white text-zinc-950"
                    : "bg-primary text-primary-foreground"
                  : darkSurface
                    ? "text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted"
              }`}
            >
              {p.label}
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
              className={`h-8 w-[140px] text-xs ${
                darkSurface ? "bg-zinc-900 border-zinc-800 text-zinc-100" : ""
              }`}
            />
            <span className="text-xs text-muted-foreground">–</span>
            <Input
              type="date"
              value={to}
              onChange={(e) => onToChange(e.target.value)}
              className={`h-8 w-[140px] text-xs ${
                darkSurface ? "bg-zinc-900 border-zinc-800 text-zinc-100" : ""
              }`}
            />
          </div>
        )}

        {onOwnerTypeChange && ownerType && (
          <Select value={ownerType} onValueChange={onOwnerTypeChange}>
            <SelectTrigger
              className={`h-8 w-[145px] text-xs ${
                darkSurface ? "bg-zinc-900 border-zinc-800 text-zinc-100" : ""
              }`}
            >
              <SelectValue placeholder="Titular" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos los titulares</SelectItem>
              <SelectItem value="performer">Solo actrices</SelectItem>
              <SelectItem value="partner">Solo terceros</SelectItem>
            </SelectContent>
          </Select>
        )}

        {onConversionTypeChange && conversionType && (
          <Select value={conversionType} onValueChange={onConversionTypeChange}>
            <SelectTrigger
              className={`h-8 w-[170px] text-xs ${
                darkSurface ? "bg-zinc-900 border-zinc-800 text-zinc-100" : ""
              }`}
            >
              <SelectValue placeholder="Tipo" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas las conversiones</SelectItem>
              <SelectItem value="SUBSCRIPTION_NEW">Nuevas suscripciones</SelectItem>
              <SelectItem value="SUBSCRIPTION_RENEWAL">Renovaciones</SelectItem>
              <SelectItem value="SHOP_PURCHASE">Compras tienda</SelectItem>
            </SelectContent>
          </Select>
        )}
      </div>
    </div>
  )
}
