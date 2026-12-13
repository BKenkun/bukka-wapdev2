import * as React from "react"
import { BaseEmail, EmailButton, EmailHeading, EmailText } from "../base"
import type { AppLocale } from "@/lib/i18n/config"
import { getEmailCopy } from "../../i18n"

interface VerifyEmailProps {
  name: string
  verificationUrl: string
  locale?: AppLocale
}

export function VerifyEmailTemplate({ name, verificationUrl, locale }: VerifyEmailProps) {
  const copy = getEmailCopy(locale)
  const t = copy.verifyEmail

  return (
    <BaseEmail preview={t.preview} locale={locale}>
      <EmailHeading>{t.heading}</EmailHeading>

      <EmailText>{copy.greeting(name)}</EmailText>

      <EmailText>{t.body}</EmailText>

      <div style={{ textAlign: "center", margin: "32px 0" }}>
        <EmailButton href={verificationUrl}>{t.cta}</EmailButton>
      </div>

      <EmailText>{t.expires}</EmailText>

      <EmailText style={{ color: "#6b7280", fontSize: "14px" }}>
        {t.fallback}
        <br />
        <span style={{ color: "#FA4860", wordBreak: "break-all" }}>
          {verificationUrl}
        </span>
      </EmailText>
    </BaseEmail>
  )
}
