import { Text } from "@react-email/components"
import * as React from "react"
import { BaseEmail, EmailButton, EmailHeading, EmailText, EmailInfoBox } from "../base"

interface CreatorPayoutUpdateTemplateProps {
  performerName: string
  amount: number
  status: "APPROVED" | "PAID" | "REJECTED"
  portalUrl: string
  reference?: string | null
  rejectionReason?: string | null
}

export function CreatorPayoutUpdateTemplate({
  performerName,
  amount,
  status,
  portalUrl,
  reference,
  rejectionReason,
}: CreatorPayoutUpdateTemplateProps) {
  const formatted = `${amount.toFixed(2)} €`

  const title =
    status === "APPROVED"
      ? `Tu solicitud de pago de ${formatted} ha sido confirmada`
      : status === "PAID"
        ? `Pago enviado: ${formatted}`
        : `Solicitud de pago rechazada (${formatted})`

  const variant =
    status === "PAID" ? "success" : status === "APPROVED" ? "info" : "error"

  return (
    <BaseEmail preview={title}>
      <EmailHeading>{title}</EmailHeading>

      <EmailText>Hola {performerName},</EmailText>

      <EmailInfoBox variant={variant}>
        {status === "APPROVED" && (
          <Text style={{ margin: 0, fontSize: "14px", color: "#0f172a" }}>
            Hemos revisado y confirmado tu solicitud de pago por{" "}
            <strong>{formatted}</strong>. Recibirás la transferencia en un plazo máximo de{" "}
            <strong>5 a 7 días</strong>.
          </Text>
        )}
        {status === "PAID" && (
          <Text style={{ margin: 0, fontSize: "14px", color: "#0f172a" }}>
            Hemos completado el pago de <strong>{formatted}</strong>.
            {reference ? ` Referencia: ${reference}.` : ""}
          </Text>
        )}
        {status === "REJECTED" && (
          <Text style={{ margin: 0, fontSize: "14px", color: "#0f172a" }}>
            Tu solicitud por <strong>{formatted}</strong> ha sido devuelta a tu saldo
            disponible.{rejectionReason ? ` Motivo: ${rejectionReason}` : ""}
          </Text>
        )}
      </EmailInfoBox>

      <div style={{ textAlign: "center", margin: "28px 0" }}>
        <EmailButton href={portalUrl}>Ir a mi Portal de Creadora</EmailButton>
      </div>
    </BaseEmail>
  )
}
