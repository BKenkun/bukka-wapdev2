import { Text } from "@react-email/components"
import * as React from "react"
import { BaseEmail, EmailButton, EmailHeading, EmailText, EmailInfoBox } from "../base"

interface CreatorPortalInviteTemplateProps {
  performerName: string
  activateUrl: string
  codes: string[]
}

export function CreatorPortalInviteTemplate({
  performerName,
  activateUrl,
  codes,
}: CreatorPortalInviteTemplateProps) {
  return (
    <BaseEmail preview={`Accede a tu Portal de Creadora en BUKKAKERY, ${performerName}`}>
      <EmailHeading>Hola {performerName}, tu Portal de Creadora está listo</EmailHeading>

      <EmailText>
        Hemos activado tu acceso privado al Portal de Creadoras de BUKKAKERY para que puedas
        consultar en tiempo real tus clics, suscripciones, compras en tienda, comisiones y
        solicitar tus pagos de forma independiente.
      </EmailText>

      {codes.length > 0 && (
        <EmailInfoBox variant="info">
          <Text style={{ margin: 0, fontSize: "14px", color: "#0f172a" }}>
            <strong>Tus códigos asignados:</strong> {codes.join(", ")}
          </Text>
        </EmailInfoBox>
      )}

      <EmailText>
        Pulsa en el siguiente botón para elegir tu contraseña personal y entrar por primera vez.
        Este enlace es válido durante 7 días.
      </EmailText>

      <div style={{ textAlign: "center", margin: "28px 0" }}>
        <EmailButton href={activateUrl}>Configurar contraseña y entrar</EmailButton>
      </div>

      <EmailText style={{ fontSize: "13px", color: "#6b7280" }}>
        Este acceso es exclusivo para tu panel de resultados y liquidaciones. Si necesitas ayuda,
        responde a este correo.
      </EmailText>
    </BaseEmail>
  )
}
