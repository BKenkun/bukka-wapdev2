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
import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react"

export interface AdminPromoCodeSummary {
  id: string
  code: string
  discountType: "PERCENTAGE" | "FIXED_AMOUNT"
  discountValue: number | string
  applicableTo: string
  maxUses: number | null
  usedCount: number
  startDate: string | null
  endDate: string | null
  isActive: boolean
}

interface CampaignPromoFieldProps {
  value: string
  onChange: (code: string) => void
  promoCodes: AdminPromoCodeSummary[]
  loading?: boolean
  label?: string
  placeholder?: string
  expectedScope?: "all" | "subscription" | "shop"
}

function formatScopeLabel(scope: string): string {
  const upper = String(scope || "ALL").toUpperCase()
  if (upper === "SUBSCRIPTION" || upper === "SUBSCRIPTIONS") return "Suscripciones"
  if (upper === "SHOP") return "Tienda"
  return "Todo"
}

function formatDiscountLabel(promo: AdminPromoCodeSummary): string {
  const num = Number(promo.discountValue ?? 0)
  return promo.discountType === "PERCENTAGE"
    ? `-${num}%`
    : `-${num.toFixed(2)} €`
}

export function CampaignPromoField({
  value,
  onChange,
  promoCodes,
  loading = false,
  label = "Código promocional (opcional)",
  placeholder = "LANZAMIENTO30",
  expectedScope = "all",
}: CampaignPromoFieldProps) {
  const normalized = value.trim().toUpperCase()

  const matched = React.useMemo(
    () => promoCodes.find((p) => p.code.toUpperCase() === normalized) ?? null,
    [promoCodes, normalized]
  )

  const validation = React.useMemo(() => {
    if (!normalized) return null
    if (loading && promoCodes.length === 0) return null
    if (!matched) {
      return {
        tone: "error" as const,
        text: "Código no encontrado en Admin → Cupones. Créalo antes de lanzar la campaña.",
      }
    }

    const now = Date.now()
    const startMs = matched.startDate ? new Date(matched.startDate).getTime() : null
    const endMs = matched.endDate ? new Date(matched.endDate).getTime() : null
    const scopeUpper = String(matched.applicableTo || "ALL").toUpperCase()

    const warnings: string[] = []
    if (!matched.isActive) warnings.push("desactivado")
    if (startMs && now < startMs) warnings.push("aún no iniciado")
    if (endMs && now > endMs) warnings.push("caducado")
    if (matched.maxUses !== null && matched.usedCount >= matched.maxUses) {
      warnings.push("límite de usos agotado")
    }
    if (
      expectedScope === "subscription" &&
      scopeUpper !== "ALL" &&
      scopeUpper !== "SUBSCRIPTION" &&
      scopeUpper !== "SUBSCRIPTIONS"
    ) {
      warnings.push("solo válido para tienda")
    }
    if (expectedScope === "shop" && scopeUpper !== "ALL" && scopeUpper !== "SHOP") {
      warnings.push("solo válido para suscripciones")
    }

    const usesText =
      matched.maxUses !== null
        ? `Usos: ${matched.usedCount}/${matched.maxUses}`
        : `Usos: ${matched.usedCount} (ilimitado)`
    const summary = `${formatDiscountLabel(matched)} · ${formatScopeLabel(matched.applicableTo)} · ${usesText}`

    if (warnings.length > 0) {
      return {
        tone: "warning" as const,
        text: `Atención (${warnings.join(", ")}) · ${summary}`,
      }
    }

    return {
      tone: "valid" as const,
      text: `Cupón activo · ${summary}`,
    }
  }, [normalized, loading, promoCodes.length, matched, expectedScope])

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-medium">{label}</label>
        {promoCodes.length > 0 && (
          <Select
            value={matched ? matched.code : "__none__"}
            onValueChange={(next) => {
              if (next === "__none__") onChange("")
              else onChange(next)
            }}
          >
            <SelectTrigger className="h-7 w-auto min-w-[175px] max-w-[230px] text-xs">
              <SelectValue placeholder="Elegir cupón existente" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">Sin cupón</SelectItem>
              {promoCodes.map((p) => {
                const uses =
                  p.maxUses !== null ? `${p.usedCount}/${p.maxUses}` : `${p.usedCount}`
                return (
                  <SelectItem key={p.id} value={p.code}>
                    <span className="font-mono font-semibold">{p.code}</span>
                    <span className="text-muted-foreground ml-1.5 tabular-nums">
                      · {formatDiscountLabel(p)} · {uses}
                      {!p.isActive ? " (inactivo)" : ""}
                    </span>
                  </SelectItem>
                )
              })}
            </SelectContent>
          </Select>
        )}
      </div>

      <Input
        value={value}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        placeholder={placeholder}
        className="font-mono uppercase"
      />

      {validation && (
        <div
          className={`flex items-start gap-1.5 text-[11px] leading-snug tabular-nums ${
            validation.tone === "valid"
              ? "text-emerald-600 dark:text-emerald-400"
              : validation.tone === "warning"
                ? "text-amber-600 dark:text-amber-400"
                : "text-rose-600 dark:text-rose-400"
          }`}
        >
          {validation.tone === "valid" ? (
            <CheckCircle2 className="size-3.5 shrink-0 mt-0.5" />
          ) : validation.tone === "warning" ? (
            <AlertTriangle className="size-3.5 shrink-0 mt-0.5" />
          ) : (
            <XCircle className="size-3.5 shrink-0 mt-0.5" />
          )}
          <span>{validation.text}</span>
        </div>
      )}
    </div>
  )
}
