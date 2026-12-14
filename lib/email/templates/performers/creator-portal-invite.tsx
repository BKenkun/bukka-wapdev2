import { Text } from "@react-email/components"
import * as React from "react"
import { BaseEmail, EmailButton, EmailHeading, EmailText, EmailInfoBox } from "../base"

interface CreatorPortalInviteTemplateProps {
  performerName: string
  activateUrl: string
  codes: string[]
  mode?: "invite" | "reset"
  isPartner?: boolean
}

export function CreatorPortalInviteTemplate({
  performerName,
  activateUrl,
  codes,
  mode = "invite",
  isPartner = false,
}: CreatorPortalInviteTemplateProps) {
  const portalLabel = isPartner ? "Portal de Afiliados" : "Portal de Creadoras"

  if (mode === "reset") {
    return (
      <BaseEmail preview={`Restablece tu contraseña del ${portalLabel} de BUKKAKERY`}>
        <EmailHeading>Hola {performerName}, restablece tu contraseña</EmailHeading>

        <EmailText>
          Hemos recibido una solicitud para restablecer la contraseña de tu acceso al{" "}
          {portalLabel} de BUKKAKERY. Pulsa el botón de abajo para elegir una nueva
          contraseña y entrar en tu dashboard.
        </EmailText>

        <div style={{ textAlign: "center", margin: "28px 0" }}>
          <EmailButton href={activateUrl}>Elegir nueva contraseña</EmailButton>
        </div>

        <EmailInfoBox variant="warning">
          <Text style={{ margin: 0, fontSize: "13px", color: "#0f172a" }}>
            Este enlace es de un solo uso y caduca en <strong>1 hora</strong>. Si no
            solicitaste este cambio, puedes ignorar este correo con seguridad.
          </Text>
        </EmailInfoBox>
      </BaseEmail>
    )
  }

  return (
    <BaseEmail preview={`Accede a tu ${portalLabel} en BUKKAKERY, ${performerName}`}>
      <EmailHeading>
        Hola {performerName}, tu {portalLabel} está listo
      </EmailHeading>

      <EmailText>
        Hemos activado tu acceso privado al {portalLabel} de BUKKAKERY para que puedas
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
        Este enlace es de un solo uso y válido durante 7 días.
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
