"use client"

import * as React from "react"
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  XAxis,
  YAxis,
} from "recharts"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  ChartLegend,
  ChartLegendContent,
  type ChartConfig,
} from "@/components/ui/chart"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import type { SeriesPoint } from "./types"

export interface ReferralChartLabels {
  revenueTitle?: string
  revenueLabel?: string
  commissionLabel?: string
  breakdownTitle?: string
  trafficTitle?: string
  breakdownSub?: string
  trafficSub?: string
  tabConversions?: string
  tabClicks?: string
  empty?: string
  clicksLegend?: string
  newSubLegend?: string
  renewalLegend?: string
  shopLegend?: string
}

interface ReferralAnalyticsChartsProps {
  series: SeriesPoint[]
  rangeLabel?: string
  darkSurface?: boolean
  labels?: ReferralChartLabels
}

export function ReferralAnalyticsCharts({
  series,
  rangeLabel,
  darkSurface = false,
  labels,
}: ReferralAnalyticsChartsProps) {
  const [activityView, setActivityView] = React.useState<"conversions" | "clicks">(
    "conversions"
  )

  const revenueStroke = darkSurface ? "#35b1a4" : "#38bdf8"
  const commissionStroke = darkSurface ? "#FA4860" : "#10b981"

  const revenueConfig = React.useMemo(
    () =>
      ({
        revenue: {
          label: labels?.revenueLabel ?? "Ingresos atribuidos",
          color: revenueStroke,
        },
        commission: {
          label: labels?.commissionLabel ?? "Comisión",
          color: commissionStroke,
        },
      }) satisfies ChartConfig,
    [labels?.revenueLabel, labels?.commissionLabel, revenueStroke, commissionStroke]
  )

  const activityConfig = React.useMemo(
    () =>
      ({
        clicks: {
          label: labels?.clicksLegend ?? "Clicks (?ref=)",
          color: darkSurface ? "#FA4860" : "#818cf8",
        },
        newSubCount: {
          label: labels?.newSubLegend ?? "Nuevas subs",
          color: darkSurface ? "#FA4860" : "#22d3ee",
        },
        renewalCount: {
          label: labels?.renewalLegend ?? "Renovaciones",
          color: darkSurface ? "#35b1a4" : "#10b981",
        },
        shopCount: {
          label: labels?.shopLegend ?? "Tienda",
          color: darkSurface ? "#0f766e" : "#f59e0b",
        },
      }) satisfies ChartConfig,
    [
      labels?.clicksLegend,
      labels?.newSubLegend,
      labels?.renewalLegend,
      labels?.shopLegend,
      darkSurface,
    ]
  )

  const portalCardStyle: React.CSSProperties | undefined = darkSurface
    ? {
        backgroundColor: "var(--surface-bg)",
        borderColor: "var(--border-color)",
        color: "var(--text-primary)",
      }
    : undefined

  const emptyText = labels?.empty ?? "Sin actividad registrada en este periodo"
  const barRadius: [number, number, number, number] = darkSurface
    ? [0, 0, 0, 0]
    : [4, 4, 0, 0]

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <Card
        className={darkSurface ? "rounded-none shadow-none" : ""}
        style={portalCardStyle}
      >
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle
                className={
                  darkSurface
                    ? "text-sm font-bold uppercase tracking-wider"
                    : "text-base font-semibold"
                }
                style={darkSurface ? { color: "var(--text-primary)" } : undefined}
              >
                {labels?.revenueTitle ?? "Ingresos y comisiones"}
              </CardTitle>
              {rangeLabel && (
                <p
                  className={`text-xs mt-0.5 ${darkSurface ? "" : "text-muted-foreground"}`}
                  style={darkSurface ? { color: "var(--text-muted)" } : undefined}
                >
                  {rangeLabel}
                </p>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {series.length === 0 ? (
            <div
              className={`h-[260px] flex items-center justify-center text-sm ${
                darkSurface ? "" : "text-muted-foreground"
              }`}
              style={darkSurface ? { color: "var(--text-muted)" } : undefined}
            >
              {emptyText}
            </div>
          ) : (
            <ChartContainer config={revenueConfig} className="h-[260px] w-full">
              <AreaChart
                data={series}
                margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="fillRevenue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={revenueStroke} stopOpacity={0.32} />
                    <stop offset="95%" stopColor={revenueStroke} stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="fillCommission" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={commissionStroke} stopOpacity={0.35} />
                    <stop offset="95%" stopColor={commissionStroke} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} strokeDasharray="3 3" opacity={0.25} />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  minTickGap={18}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={56}
                  tickFormatter={(v) => `${v}€`}
                />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      formatter={(val, name) => (
                        <div className="flex items-center justify-between gap-4 w-full">
                          <span className="text-muted-foreground">
                            {name === "revenue"
                              ? (labels?.revenueLabel ?? "Ingresos")
                              : (labels?.commissionLabel ?? "Comisión")}
                          </span>
                          <span className="font-mono font-semibold tabular-nums">
                            {Number(val).toFixed(2)} €
                          </span>
                        </div>
                      )}
                    />
                  }
                />
                <ChartLegend content={<ChartLegendContent />} />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="var(--color-revenue)"
                  strokeWidth={2}
                  fill="url(#fillRevenue)"
                />
                <Area
                  type="monotone"
                  dataKey="commission"
                  stroke="var(--color-commission)"
                  strokeWidth={2}
                  fill="url(#fillCommission)"
                />
              </AreaChart>
            </ChartContainer>
          )}
        </CardContent>
      </Card>

      <Card
        className={darkSurface ? "rounded-none shadow-none" : ""}
        style={portalCardStyle}
      >
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle
                className={
                  darkSurface
                    ? "text-sm font-bold uppercase tracking-wider"
                    : "text-base font-semibold"
                }
                style={darkSurface ? { color: "var(--text-primary)" } : undefined}
              >
                {activityView === "conversions"
                  ? (labels?.breakdownTitle ?? "Desglose de conversiones")
                  : (labels?.trafficTitle ?? "Tráfico por enlace (?ref=)")}
              </CardTitle>
              <p
                className={`text-xs mt-0.5 ${darkSurface ? "" : "text-muted-foreground"}`}
                style={darkSurface ? { color: "var(--text-muted)" } : undefined}
              >
                {activityView === "conversions"
                  ? (labels?.breakdownSub ?? "Nuevas suscripciones, renovaciones y tienda")
                  : (labels?.trafficSub ?? "Clicks únicos por sesión atribuidos")}
              </p>
            </div>
            <div
              className={`inline-flex border p-0.5 text-xs ${
                darkSurface ? "rounded-none" : "rounded-md border-border bg-muted/50"
              }`}
              style={
                darkSurface
                  ? {
                      borderColor: "var(--border-color)",
                      backgroundColor: "var(--form-input-bg)",
                    }
                  : undefined
              }
            >
              <button
                type="button"
                onClick={() => setActivityView("conversions")}
                className={`px-2.5 py-1 transition-colors cursor-pointer ${
                  darkSurface
                    ? "rounded-none uppercase tracking-wider text-[11px]"
                    : `rounded-sm ${
                        activityView === "conversions"
                          ? "bg-background text-foreground shadow-xs font-medium"
                          : "text-muted-foreground"
                      }`
                }`}
                style={
                  darkSurface
                    ? activityView === "conversions"
                      ? {
                          backgroundColor: "var(--btn-primary-bg, #35b1a4)",
                          color: "var(--btn-primary-text, #FFFFFF)",
                          fontWeight: 700,
                        }
                      : { color: "var(--text-muted)" }
                    : undefined
                }
              >
                {labels?.tabConversions ?? "Conversiones"}
              </button>
              <button
                type="button"
                onClick={() => setActivityView("clicks")}
                className={`px-2.5 py-1 transition-colors cursor-pointer ${
                  darkSurface
                    ? "rounded-none uppercase tracking-wider text-[11px]"
                    : `rounded-sm ${
                        activityView === "clicks"
                          ? "bg-background text-foreground shadow-xs font-medium"
                          : "text-muted-foreground"
                      }`
                }`}
                style={
                  darkSurface
                    ? activityView === "clicks"
                      ? {
                          backgroundColor: "var(--btn-primary-bg, #35b1a4)",
                          color: "var(--btn-primary-text, #FFFFFF)",
                          fontWeight: 700,
                        }
                      : { color: "var(--text-muted)" }
                    : undefined
                }
              >
                {labels?.tabClicks ?? "Clicks"}
              </button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {series.length === 0 ? (
            <div
              className={`h-[260px] flex items-center justify-center text-sm ${
                darkSurface ? "" : "text-muted-foreground"
              }`}
              style={darkSurface ? { color: "var(--text-muted)" } : undefined}
            >
              {emptyText}
            </div>
          ) : activityView === "conversions" ? (
            <ChartContainer config={activityConfig} className="h-[260px] w-full">
              <BarChart
                data={series}
                margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid vertical={false} strokeDasharray="3 3" opacity={0.25} />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  minTickGap={18}
                />
                <YAxis
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={false}
                  width={36}
                />
                <ChartTooltip content={<ChartTooltipContent />} />
                <ChartLegend content={<ChartLegendContent />} />
                <Bar
                  dataKey="newSubCount"
                  stackId="conv"
                  fill="var(--color-newSubCount)"
                  radius={[0, 0, 0, 0]}
                />
                <Bar
                  dataKey="renewalCount"
                  stackId="conv"
                  fill="var(--color-renewalCount)"
                  radius={[0, 0, 0, 0]}
                />
                <Bar
                  dataKey="shopCount"
                  stackId="conv"
                  fill="var(--color-shopCount)"
                  radius={barRadius}
                />
              </BarChart>
            </ChartContainer>
          ) : (
            <ChartContainer config={activityConfig} className="h-[260px] w-full">
              <BarChart
                data={series}
                margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid vertical={false} strokeDasharray="3 3" opacity={0.25} />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  minTickGap={18}
                />
                <YAxis
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={false}
                  width={42}
                />
                <ChartTooltip content={<ChartTooltipContent />} />
                <ChartLegend content={<ChartLegendContent />} />
                <Bar
                  dataKey="clicks"
                  fill="var(--color-clicks)"
                  radius={barRadius}
                />
              </BarChart>
            </ChartContainer>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
