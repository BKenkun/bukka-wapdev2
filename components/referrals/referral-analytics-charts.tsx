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

const revenueConfig = {
  revenue: {
    label: "Ingresos atribuidos",
    color: "#38bdf8",
  },
  commission: {
    label: "Comisión",
    color: "#10b981",
  },
} satisfies ChartConfig

const activityConfig = {
  clicks: {
    label: "Clicks (?ref=)",
    color: "#818cf8",
  },
  newSubCount: {
    label: "Nuevas subs",
    color: "#22d3ee",
  },
  renewalCount: {
    label: "Renovaciones",
    color: "#10b981",
  },
  shopCount: {
    label: "Tienda",
    color: "#f59e0b",
  },
} satisfies ChartConfig

interface ReferralAnalyticsChartsProps {
  series: SeriesPoint[]
  rangeLabel?: string
  darkSurface?: boolean
}

export function ReferralAnalyticsCharts({
  series,
  rangeLabel,
  darkSurface = false,
}: ReferralAnalyticsChartsProps) {
  const [activityView, setActivityView] = React.useState<"conversions" | "clicks">(
    "conversions"
  )

  const cardClass = darkSurface
    ? "bg-[#111114] border-zinc-800/80 text-zinc-100"
    : ""

  const subTextClass = darkSurface ? "text-zinc-400" : "text-muted-foreground"

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <Card className={cardClass}>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base font-semibold">
                Ingresos y comisiones
              </CardTitle>
              {rangeLabel && (
                <p className={`text-xs mt-0.5 ${subTextClass}`}>{rangeLabel}</p>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {series.length === 0 ? (
            <div
              className={`h-[260px] flex items-center justify-center text-sm ${subTextClass}`}
            >
              Sin actividad registrada en este periodo
            </div>
          ) : (
            <ChartContainer config={revenueConfig} className="h-[260px] w-full">
              <AreaChart
                data={series}
                margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="fillRevenue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#38bdf8" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="fillCommission" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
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
                            {name === "revenue" ? "Ingresos" : "Comisión"}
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

      <Card className={cardClass}>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base font-semibold">
                {activityView === "conversions"
                  ? "Desglose de conversiones"
                  : "Tráfico por enlace (?ref=)"}
              </CardTitle>
              <p className={`text-xs mt-0.5 ${subTextClass}`}>
                {activityView === "conversions"
                  ? "Nuevas suscripciones, renovaciones y tienda"
                  : "Clicks únicos por sesión atribuidos"}
              </p>
            </div>
            <div
              className={`inline-flex rounded-md border p-0.5 text-xs ${
                darkSurface
                  ? "border-zinc-800 bg-zinc-900/70"
                  : "border-border bg-muted/50"
              }`}
            >
              <button
                type="button"
                onClick={() => setActivityView("conversions")}
                className={`px-2.5 py-1 rounded-sm transition-colors ${
                  activityView === "conversions"
                    ? darkSurface
                      ? "bg-zinc-800 text-white font-medium"
                      : "bg-background text-foreground shadow-xs font-medium"
                    : subTextClass
                }`}
              >
                Conversiones
              </button>
              <button
                type="button"
                onClick={() => setActivityView("clicks")}
                className={`px-2.5 py-1 rounded-sm transition-colors ${
                  activityView === "clicks"
                    ? darkSurface
                      ? "bg-zinc-800 text-white font-medium"
                      : "bg-background text-foreground shadow-xs font-medium"
                    : subTextClass
                }`}
              >
                Clicks
              </button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {series.length === 0 ? (
            <div
              className={`h-[260px] flex items-center justify-center text-sm ${subTextClass}`}
            >
              Sin actividad registrada en este periodo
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
                  radius={[4, 4, 0, 0]}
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
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ChartContainer>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
