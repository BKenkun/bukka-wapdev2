import * as React from "react"
import { BaseEmail, EmailButton, EmailHeading, EmailText } from "../base"

interface ManagePreferencesLinkProps {
  preferencesUrl: string
  logoUrl?: string | null
  primaryColor?: string
}

export function ManagePreferencesLinkTemplate({
  preferencesUrl,
  logoUrl,
  primaryColor = "#FA4860",
}: ManagePreferencesLinkProps) {
  return (
    <BaseEmail
      preview="Access your BUKKAKERY email preferences"
      logoUrl={logoUrl}
      primaryColor={primaryColor}
    >
      <EmailHeading>Manage Your Email Preferences</EmailHeading>

      <EmailText>
        Use the secure link below to choose which BUKKAKERY notifications you want to receive, or unsubscribe completely at any time.
      </EmailText>

      <div style={{ textAlign: "center", margin: "32px 0" }}>
        <EmailButton href={preferencesUrl} primaryColor={primaryColor}>
          Open Email Preferences
        </EmailButton>
      </div>

      <EmailText style={{ fontSize: "14px", color: "#6b7280" }}>
        If you did not request this link, you can safely ignore this email — your current settings have not changed.
      </EmailText>
    </BaseEmail>
  )
}
