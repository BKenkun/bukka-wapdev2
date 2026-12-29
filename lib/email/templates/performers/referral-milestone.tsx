import { Section, Text } from "@react-email/components"
import * as React from "react"
import { BaseEmail, EmailButton, EmailHeading, EmailText } from "../base"
import type { AppLocale } from "@/lib/i18n/config"

export interface CreatorReferralMilestoneTemplateProps {
  creatorName: string
  milestoneBadge: string
  milestoneTitle: string
  milestoneDescription: string
  totalConfirmedSales: number
  totalConfirmedEarnings: number
  portalUrl: string
  ctaLabel?: string
  locale?: AppLocale
}

export function CreatorReferralMilestoneTemplate({
  creatorName,
  milestoneBadge,
  milestoneTitle,
  milestoneDescription,
  totalConfirmedSales,
  totalConfirmedEarnings,
  portalUrl,
  ctaLabel = "Abrir Portal de Creadoras",
  locale,
}: CreatorReferralMilestoneTemplateProps) {
  return (
    <BaseEmail
      preview={`Logro desbloqueado: ${milestoneTitle} · BUKKAKERY`}
      locale={locale}
    >
      <Text style={eyebrow}>{milestoneBadge.toUpperCase()}</Text>
      <EmailHeading style={{ marginBottom: "14px" }}>{milestoneTitle}</EmailHeading>
      <EmailText>
        Hola {creatorName}, {milestoneDescription}
      </EmailText>

      <Section style={statsCard}>
        <Text style={statLine}>
          <span style={statLabel}>Ventas referidas confirmadas:</span>{" "}
          <strong style={statValue}>{totalConfirmedSales}</strong>
        </Text>
        <Text style={{ ...statLine, marginBottom: 0 }}>
          <span style={statLabel}>Comisiones totales generadas:</span>{" "}
          <strong style={statAccent}>{totalConfirmedEarnings.toFixed(2)} €</strong>
        </Text>
      </Section>

      <Section style={ctaWrap}>
        <EmailButton href={portalUrl}>{ctaLabel}</EmailButton>
      </Section>

      <Text style={mutedNote}>
        Sigue compartiendo tu enlace de referido para desbloquear nuevos logros. Puedes
        gestionar estas notificaciones en tu Portal → Ajustes.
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

const statsCard = {
  backgroundColor: "#111111",
  borderLeft: "4px solid #FA4860",
  padding: "20px 24px",
  margin: "20px 0 24px",
}

const statLine = {
  color: "#e5e7eb",
  fontSize: "14px",
  lineHeight: "22px",
  margin: "0 0 8px",
}

const statLabel = {
  color: "#9ca3af",
}

const statValue = {
  color: "#ffffff",
}

const statAccent = {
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
