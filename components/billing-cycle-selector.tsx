"use client"

import type { BillingInterval } from "@/lib/subscription-billing-shared"

export interface BillingCycleTab {
  interval: BillingInterval
  label: string
  savingsPercent?: number
}

interface BillingCycleSelectorProps {
  tabs: BillingCycleTab[]
  value: BillingInterval
  onChange: (interval: BillingInterval) => void
}

export function BillingCycleSelector({
  tabs,
  value,
  onChange,
}: BillingCycleSelectorProps) {
  if (tabs.length < 2) return null

  return (
    <div className="flex justify-center">
      <div
        role="tablist"
        aria-label="Billing cycle"
        className="inline-flex flex-wrap items-stretch border"
        style={{
          borderColor: "var(--border-color)",
          backgroundColor: "var(--surface-bg)",
        }}
      >
        {tabs.map((tab) => {
          const isSelected = tab.interval === value
          return (
            <button
              key={tab.interval}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => onChange(tab.interval)}
              className="px-5 py-2.5 font-montserrat text-[13px] font-semibold tracking-[0.06em] uppercase transition-colors flex items-center gap-2 cursor-pointer"
              style={{
                backgroundColor: isSelected ? "var(--brand-color)" : "transparent",
                color: isSelected ? "#FFFFFF" : "var(--text-primary)",
              }}
            >
              <span>{tab.label}</span>
              {tab.savingsPercent && tab.savingsPercent > 0 ? (
                <span
                  className="text-[11px] font-bold tabular-nums"
                  style={{
                    color: isSelected ? "#FFFFFF" : "var(--accent-color)",
                    opacity: isSelected ? 0.92 : 1,
                  }}
                >
                  -{tab.savingsPercent}%
                </span>
              ) : null}
            </button>
          )
        })}
      </div>
    </div>
  )
}
