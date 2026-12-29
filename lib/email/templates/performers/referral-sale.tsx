import { Section, Text } from "@react-email/components"
import * as React from "react"
import { BaseEmail, EmailButton, EmailHeading, EmailText } from "../base"
import type { AppLocale } from "@/lib/i18n/config"

export interface CreatorReferralSaleTemplateProps {
  creatorName: string
  referralCode: string
  conversionType: "SHOP_PURCHASE" | "SUBSCRIPTION"
  isRenewal?: boolean
  orderAmount: number
  commissionPercent: number
  commissionAmount: number
  totalConfirmedEarnings: number
  totalConfirmedSales: number
  portalUrl: string
  locale?: AppLocale
}

export function CreatorReferralSaleTemplate({
  creatorName,
  referralCode,
  conversionType,
  isRenewal = false,
  orderAmount,
  commissionPercent,
  commissionAmount,
  totalConfirmedEarnings,
  totalConfirmedSales,
  portalUrl,
  locale,
}: CreatorReferralSaleTemplateProps) {
  const typeLabel =
    conversionType === "SHOP_PURCHASE"
      ? "Pedido en tienda"
      : isRenewal
        ? "Renovación de suscripción"
        : "Nueva suscripción"

  return (
    <BaseEmail
      preview={`+${commissionAmount.toFixed(2)} € de comisión confirmada con tu código ${referralCode}`}
      locale={locale}
    >
      <Text style={eyebrow}>NUEVA COMISIÓN CONFIRMADA</Text>
      <EmailHeading style={{ marginBottom: "14px" }}>
        ¡Enhorabuena, {creatorName}! Has generado +{commissionAmount.toFixed(2)} €
      </EmailHeading>
      <EmailText>
        Un cliente ha completado una compra usando tu código de referido{" "}
        <strong>{referralCode}</strong>. Tu comisión ya aparece registrada en tu panel de
        creadoras.
      </EmailText>

      <Section style={summaryCard}>
        <Text style={summaryRow}>
          <span style={summaryLabel}>Concepto:</span>{" "}
          <strong style={summaryValue}>{typeLabel}</strong>
        </Text>
        <Text style={summaryRow}>
          <span style={summaryLabel}>Importe neto venta:</span>{" "}
          <strong style={summaryValue}>{orderAmount.toFixed(2)} €</strong>
        </Text>
        <Text style={summaryRow}>
          <span style={summaryLabel}>Tu comisión ({commissionPercent}%):</span>{" "}
          <strong style={summaryHighlight}>+{commissionAmount.toFixed(2)} €</strong>
        </Text>
        <Text style={{ ...summaryRow, marginBottom: 0, paddingTop: "10px", borderTop: "1px solid #262626" }}>
          <span style={summaryLabel}>Acumulado histórico:</span>{" "}
          <strong style={summaryValue}>
            {totalConfirmedEarnings.toFixed(2)} € ({totalConfirmedSales}{" "}
            {totalConfirmedSales === 1 ? "venta" : "ventas"})
          </strong>
        </Text>
      </Section>

      <Section style={ctaWrap}>
        <EmailButton href={portalUrl}>Ver mi panel de referidos</EmailButton>
      </Section>

      <Text style={mutedNote}>
        Puedes ajustar la frecuencia de estas alertas en cualquier momento desde el Portal
        de Creadoras → Ajustes.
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

const summaryCard = {
  backgroundColor: "#111111",
  borderLeft: "4px solid #FA4860",
  padding: "20px 24px",
  margin: "20px 0 24px",
}

const summaryRow = {
  color: "#e5e7eb",
  fontSize: "14px",
  lineHeight: "22px",
  margin: "0 0 8px",
}

const summaryLabel = {
  color: "#9ca3af",
}

const summaryValue = {
  color: "#ffffff",
}

const summaryHighlight = {
  color: "#FA4860",
  fontSize: "16px",
}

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
