import * as React from "react"
import { BaseEmail, EmailButton, EmailHeading, EmailText, EmailInfoBox } from "../base"
import type { AppLocale } from "@/lib/i18n/config"
import { getEmailCopy } from "../../i18n"

interface ResetPasswordEmailProps {
  name: string
  resetUrl: string
  locale?: AppLocale
}

export function ResetPasswordEmailTemplate({ name, resetUrl, locale }: ResetPasswordEmailProps) {
  const copy = getEmailCopy(locale)
  const t = copy.resetPassword

  return (
    <BaseEmail preview={t.preview} locale={locale}>
      <EmailHeading>{t.heading}</EmailHeading>

      <EmailText>{copy.greeting(name)}</EmailText>

      <EmailText>{t.body}</EmailText>

      <div style={{ textAlign: "center", margin: "32px 0" }}>
        <EmailButton href={resetUrl}>{t.cta}</EmailButton>
      </div>

      <EmailInfoBox variant="warning">
        <EmailText style={{ margin: 0, fontSize: "14px" }}>
          {t.expiresWarning}
        </EmailText>
      </EmailInfoBox>

      <EmailText>{t.securityNotice}</EmailText>

      <EmailText style={{ color: "#6b7280", fontSize: "14px" }}>
        {t.fallback}
        <br />
        <span style={{ color: "#FA4860", wordBreak: "break-all" }}>
          {resetUrl}
        </span>
      </EmailText>
    </BaseEmail>
  )
}
