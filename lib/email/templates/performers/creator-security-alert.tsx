import { Text } from "@react-email/components"
import * as React from "react"
import { BaseEmail, EmailButton, EmailHeading, EmailText, EmailInfoBox } from "../base"

export type CreatorSecurityAlertMode =
  | "verify-new-email"
  | "email-change-requested"
  | "email-change-completed"
  | "password-changed"

interface CreatorSecurityAlertTemplateProps {
  creatorName: string
  mode: CreatorSecurityAlertMode
  isPartner?: boolean
  oldEmail?: string
  newEmail?: string
  confirmUrl?: string
  loginUrl?: string
  occurredAt?: string
}

export function CreatorSecurityAlertTemplate({
  creatorName,
  mode,
  isPartner = false,
  oldEmail,
  newEmail,
  confirmUrl,
  loginUrl,
  occurredAt,
}: CreatorSecurityAlertTemplateProps) {
  const portalLabel = isPartner ? "Portal de Afiliados" : "Portal de Creadoras"
  const timestamp =
    occurredAt ||
    new Date().toLocaleString("es-ES", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Europe/Madrid",
    })

  if (mode === "verify-new-email" && confirmUrl) {
    return (
      <BaseEmail preview={`Confirma tu nuevo correo para el ${portalLabel} de BUKKAKERY`}>
        <EmailHeading>Hola {creatorName}, confirma tu nuevo correo</EmailHeading>

        <EmailText>
          Has solicitado cambiar el correo de acceso a tu {portalLabel} de BUKKAKERY
          {oldEmail ? ` (antes ${oldEmail})` : ""} a esta nueva dirección:{" "}
          <strong>{newEmail}</strong>.
        </EmailText>

        <EmailText>
          Pulsa el botón de abajo para confirmar el cambio. Hasta que no lo confirmes, tu
          correo actual seguirá activo sin modificaciones.
        </EmailText>

        <div style={{ textAlign: "center", margin: "28px 0" }}>
          <EmailButton href={confirmUrl}>Confirmar nuevo correo</EmailButton>
        </div>

        <EmailInfoBox variant="warning">
          <Text style={{ margin: 0, fontSize: "13px", color: "#0f172a" }}>
            Este enlace es de un solo uso y caduca en <strong>1 hora</strong>. Si no
            solicitaste este cambio, ignora este mensaje.
          </Text>
        </EmailInfoBox>
      </BaseEmail>
    )
  }

  if (mode === "email-change-requested") {
    return (
      <BaseEmail preview={`Aviso de seguridad: solicitud de cambio de correo en tu ${portalLabel}`}>
        <EmailHeading>Hola {creatorName}, se ha solicitado un cambio de correo</EmailHeading>

        <EmailText>
          Te avisamos de que se ha iniciado una solicitud para cambiar el correo de acceso
          de tu {portalLabel} de BUKKAKERY ({timestamp}).
        </EmailText>

        <EmailInfoBox variant="info">
          <Text style={{ margin: 0, fontSize: "13px", color: "#0f172a" }}>
            <strong>Correo actual:</strong> {oldEmail}
            <br />
            <strong>Nuevo correo solicitado:</strong> {newEmail}
          </Text>
        </EmailInfoBox>

        <EmailText>
          El cambio no se aplicará hasta que se confirme mediante el enlace enviado al
          nuevo correo.
        </EmailText>

        <EmailInfoBox variant="warning">
          <Text style={{ margin: 0, fontSize: "13px", color: "#0f172a" }}>
            <strong>¿No fuiste tú?</strong> Entra inmediatamente en tu portal, cancela la
            solicitud en Ajustes, cambia tu contraseña y responde a este correo para
            avisarnos.
          </Text>
        </EmailInfoBox>

        {loginUrl && (
          <div style={{ textAlign: "center", margin: "24px 0" }}>
            <EmailButton href={loginUrl}>Ir al {portalLabel}</EmailButton>
          </div>
        )}
      </BaseEmail>
    )
  }

  if (mode === "email-change-completed") {
    return (
      <BaseEmail preview={`Tu correo del ${portalLabel} de BUKKAKERY ha sido cambiado`}>
        <EmailHeading>Hola {creatorName}, tu correo de acceso ha cambiado</EmailHeading>

        <EmailText>
          Te confirmamos que el correo de acceso a tu {portalLabel} de BUKKAKERY ha sido
          actualizado correctamente ({timestamp}).
        </EmailText>

        <EmailInfoBox variant="info">
          <Text style={{ margin: 0, fontSize: "13px", color: "#0f172a" }}>
            <strong>Correo anterior:</strong> {oldEmail}
            <br />
            <strong>Nuevo correo activo:</strong> {newEmail}
          </Text>
        </EmailInfoBox>

        <EmailText>
          A partir de ahora deberás iniciar sesión con tu nuevo correo y recibirás allí
          todas las notificaciones de tu cuenta y liquidaciones.
        </EmailText>

        <EmailInfoBox variant="warning">
          <Text style={{ margin: 0, fontSize: "13px", color: "#0f172a" }}>
            <strong>¿No reconoces este cambio?</strong> Contacta inmediatamente con el
            equipo de administración respondiendo a este correo para bloquear y recuperar
            tu cuenta.
          </Text>
        </EmailInfoBox>
      </BaseEmail>
    )
  }

  // mode === "password-changed"
  return (
    <BaseEmail preview={`Aviso de seguridad: contraseña actualizada en tu ${portalLabel}`}>
      <EmailHeading>Hola {creatorName}, tu contraseña ha sido cambiada</EmailHeading>

      <EmailText>
        Te avisamos de que la contraseña de acceso a tu {portalLabel} de BUKKAKERY fue
        modificada correctamente ({timestamp}).
      </EmailText>

      <EmailInfoBox variant="warning">
        <Text style={{ margin: 0, fontSize: "13px", color: "#0f172a" }}>
          <strong>¿No realizaste este cambio?</strong> Restablece tu contraseña de
          inmediato desde la pantalla de inicio de sesión o responde a este correo para
          que protejamos tu cuenta cuanto antes.
        </Text>
      </EmailInfoBox>

      {loginUrl && (
        <div style={{ textAlign: "center", margin: "24px 0" }}>
          <EmailButton href={loginUrl}>Acceder al {portalLabel}</EmailButton>
        </div>
      )}
    </BaseEmail>
  )
}
