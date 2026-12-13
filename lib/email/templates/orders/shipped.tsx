import * as React from "react"
import { Section, Text, Hr } from "@react-email/components"
import { BaseEmail, EmailButton, EmailHeading, EmailText, EmailInfoBox } from "../base"
import type { AppLocale } from "@/lib/i18n/config"
import { getEmailCopy } from "../../i18n"

interface OrderShippedProps {
  customerName: string
  orderNumber: string
  trackingNumber?: string
  carrier?: string
  estimatedDelivery?: string
  trackingUrl?: string
  locale?: AppLocale
}

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://bukkakery.com"

export function OrderShippedTemplate({
  customerName,
  orderNumber,
  trackingNumber,
  carrier,
  estimatedDelivery,
  trackingUrl,
  locale,
}: OrderShippedProps) {
  const copy = getEmailCopy(locale)
  const t = copy.orderShipped

  return (
    <BaseEmail preview={t.preview(orderNumber)} locale={locale}>
      <EmailHeading>{t.heading}</EmailHeading>

      <EmailText>{copy.greeting(customerName)}</EmailText>

      <EmailText>
        {t.bodyPrefix} <strong>#{orderNumber}</strong> {t.bodySuffix}
      </EmailText>

      <Section style={trackingBox}>
        <Text style={trackingTitle}>{t.trackingTitle}</Text>
        {carrier && <Text style={trackingDetail}>{t.carrier}: {carrier}</Text>}
        {trackingNumber && (
          <Text style={trackingNumber_style}>
            {t.trackingNumber}: <strong>{trackingNumber}</strong>
          </Text>
        )}
        {estimatedDelivery && (
          <Text style={trackingDetail}>
            {t.estimatedDelivery}: {estimatedDelivery}
          </Text>
        )}
      </Section>

      {trackingUrl && (
        <div style={{ textAlign: "center", margin: "24px 0" }}>
          <EmailButton href={trackingUrl}>{t.trackShipment}</EmailButton>
        </div>
      )}

      <Hr style={divider} />

      <EmailInfoBox variant="info">
        <EmailText style={{ margin: 0, fontSize: "14px" }}>
          {t.deliveryNotice}
        </EmailText>
      </EmailInfoBox>

      <EmailText>{t.questions}</EmailText>

      <div style={{ textAlign: "center", margin: "24px 0" }}>
        <a
          href={`${APP_URL}/mi-cuenta/pedidos`}
          style={{
            color: "#FA4860",
            textDecoration: "underline",
            fontSize: "14px",
          }}
        >
          {t.viewOrderDetails}
        </a>
      </div>
    </BaseEmail>
  )
}

// Styles
const trackingBox = {
  backgroundColor: "#f0f9ff",
  borderRadius: "8px",
  padding: "24px",
  margin: "24px 0",
}

const trackingTitle = {
  color: "#0369a1",
  fontSize: "16px",
  fontWeight: "700",
  margin: "0 0 16px",
}

const trackingDetail = {
  color: "#374151",
  fontSize: "14px",
  margin: "0 0 8px",
}

const trackingNumber_style = {
  color: "#374151",
  fontSize: "14px",
  margin: "0 0 8px",
}

const divider = {
  borderColor: "#e5e7eb",
  margin: "24px 0",
}
