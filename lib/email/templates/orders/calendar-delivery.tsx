import * as React from "react"
import { Section, Text } from "@react-email/components"
import { BaseEmail, EmailButton, EmailHeading, EmailText, EmailInfoBox } from "../base"

export interface CalendarDeliveryItem {
  title: string
  year: number
  orientationLabel: string
  themeLabel: string
  dedication?: string | null
  downloadUrl: string
}

interface CalendarDeliveryProps {
  customerName: string
  orderNumber: string
  items: CalendarDeliveryItem[]
}

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://bukkakery.com"

export function CalendarDeliveryTemplate({
  customerName,
  orderNumber,
  items,
}: CalendarDeliveryProps) {
  return (
    <BaseEmail preview={`Tu Calendario Digital en PDF está listo · Pedido #${orderNumber}`}>
      <EmailHeading>Tu Calendario Editorial está listo</EmailHeading>

      <EmailText>Hola {customerName},</EmailText>

      <EmailText>
        Hemos confirmado tu pago del pedido <strong>#{orderNumber}</strong>. Tu edición digital en
        PDF de alta resolución (14 páginas listas para pantalla o imprenta) ya está disponible para
        descargar.
      </EmailText>

      <EmailInfoBox variant="success">
        <EmailText style={{ margin: 0, fontSize: "14px" }}>
          Descarga directa e ilimitada desde los enlaces privados de abajo o en cualquier momento
          desde tu cuenta.
        </EmailText>
      </EmailInfoBox>

      {items.map((item, idx) => (
        <Section key={idx} style={cardBox}>
          <Text style={cardTitle}>
            {item.title} · {item.year}
          </Text>
          <Text style={cardMeta}>
            {item.orientationLabel} · {item.themeLabel} · 14 páginas PDF
          </Text>
          {item.dedication && (
            <Text style={cardDedication}>“{item.dedication}”</Text>
          )}
          <div style={{ marginTop: "16px" }}>
            <EmailButton href={item.downloadUrl}>Descargar PDF en alta resolución</EmailButton>
          </div>
        </Section>
      ))}

      <EmailText>
        Si compraste con tu cuenta, también encontrarás tus calendarios guardados de forma
        permanente en{" "}
        <a href={`${APP_URL}/my-account/payment-history`} style={{ color: "#FA4860" }}>
          Mi Cuenta → Historial y Descargas
        </a>
        .
      </EmailText>
    </BaseEmail>
  )
}

const cardBox = {
  backgroundColor: "#141416",
  borderRadius: "6px",
  padding: "24px",
  margin: "20px 0",
  border: "1px solid #27272A",
}

const cardTitle = {
  color: "#F5F3EF",
  fontSize: "18px",
  fontWeight: "700",
  margin: "0 0 6px",
}

const cardMeta = {
  color: "#A1A1AA",
  fontSize: "13px",
  margin: "0 0 8px",
}

const cardDedication = {
  color: "#FA4860",
  fontSize: "13px",
  fontStyle: "italic",
  margin: "0 0 8px",
}
