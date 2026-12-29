import { Section, Text } from "@react-email/components"
import * as React from "react"
import { BaseEmail, EmailButton, EmailHeading, EmailText } from "../base"
import type { AppLocale } from "@/lib/i18n/config"

export interface CreatorMonthlySummaryTemplateProps {
  creatorName: string
  monthLabel: string
  clicks: number
  salesCount: number
  newSubscriptions: number
  renewals: number
  shopOrders: number
  monthlyCommission: number
  totalConfirmedEarnings: number
  portalUrl: string
  locale?: AppLocale
}

export function CreatorMonthlySummaryTemplate({
  creatorName,
  monthLabel,
  clicks,
  salesCount,
  newSubscriptions,
  renewals,
  shopOrders,
  monthlyCommission,
  totalConfirmedEarnings,
  portalUrl,
  locale,
}: CreatorMonthlySummaryTemplateProps) {
  return (
    <BaseEmail
      preview={`Resumen de ${monthLabel}: ${monthlyCommission.toFixed(2)} € en comisiones · BUKKAKERY`}
      locale={locale}
    >
      <Text style={eyebrow}>RESUMEN MENSUAL DE REFERIDOS</Text>
      <EmailHeading style={{ marginBottom: "14px" }}>
        Tu balance de {monthLabel}, {creatorName}
      </EmailHeading>
      <EmailText>
        Aquí tienes el resumen consolidado del rendimiento de tus enlaces y códigos de
        referido durante <strong>{monthLabel}</strong>.
      </EmailText>

      <Section style={summaryBox}>
        <Text style={row}>
          <span style={label}>Comisiones generadas en {monthLabel}:</span>{" "}
          <strong style={accent}>{monthlyCommission.toFixed(2)} €</strong>
        </Text>
        <Text style={row}>
          <span style={label}>Ventas confirmadas del mes:</span>{" "}
          <strong style={val}>{salesCount}</strong>{" "}
          <span style={sub}>
            ({newSubscriptions} altas · {renewals} renovaciones · {shopOrders} tienda)
          </span>
        </Text>
        <Text style={row}>
          <span style={label}>Clics registrados en tus enlaces:</span>{" "}
          <strong style={val}>{clicks}</strong>
        </Text>
        <Text style={{ ...row, marginBottom: 0, paddingTop: "10px", borderTop: "1px solid #262626" }}>
          <span style={label}>Total histórico acumulado:</span>{" "}
          <strong style={val}>{totalConfirmedEarnings.toFixed(2)} €</strong>
        </Text>
      </Section>

      <Section style={ctaWrap}>
        <EmailButton href={portalUrl}>Revisar métricas y solicitar cobro</EmailButton>
      </Section>

      <Text style={mutedNote}>
        Recibes este reporte porque activaste el resumen mensual en tu Portal de Creadoras
        → Ajustes.
      </Text>
    </BaseEmail>
  )
}

const eyebrow = {
  color: "#FA4860",
  fontSize: "11px",
  fontWeight: "700",
  letterSpacing: "2px",
  margin: "0 0 10px",
}

const summaryBox = {
  backgroundColor: "#111111",
  borderLeft: "4px solid #FA4860",
  padding: "20px 24px",
  margin: "20px 0 24px",
}

const row = {
  color: "#e5e7eb",
  fontSize: "14px",
  lineHeight: "22px",
  margin: "0 0 8px",
}

const label = { color: "#9ca3af" }
const val = { color: "#ffffff" }
const sub = { color: "#9ca3af", fontSize: "12px" }
const accent = { color: "#FA4860", fontSize: "17px" }

const ctaWrap = {
  textAlign: "center" as const,
  margin: "24px 0 18px",
}

const mutedNote = {
  color: "#6b7280",
  fontSize: "12px",
  lineHeight: "18px",
  margin: "0",
}
