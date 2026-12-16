import * as React from "react"
import { BaseEmail, EmailHeading, EmailText, EmailInfoBox } from "../base"
import type { AppLocale } from "@/lib/i18n/config"
import { getEmailCopy, getEmailLocaleTag } from "../../i18n"

interface PasswordChangedEmailProps {
  name: string
  changedAt: Date
  locale?: AppLocale
}

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://bukkakery.com").replace(/\/+$/, "")

export function PasswordChangedEmailTemplate({ name, changedAt, locale }: PasswordChangedEmailProps) {
  const copy = getEmailCopy(locale)
  const t = copy.passwordChanged
  const formattedDate = new Intl.DateTimeFormat(getEmailLocaleTag(locale), {
    dateStyle: "long",
    timeStyle: "short",
  }).format(changedAt)

  return (
    <BaseEmail preview={t.preview} locale={locale}>
      <EmailHeading>{t.heading}</EmailHeading>

      <EmailText>{copy.greeting(name)}</EmailText>

      <EmailText>
        {t.confirmedPrefix} <strong>{formattedDate}</strong>.
      </EmailText>

      <EmailInfoBox variant="success">
        <EmailText style={{ margin: 0, fontSize: "14px" }}>
          {t.secureBox}
        </EmailText>
      </EmailInfoBox>

      <EmailText>{t.notMeNotice}</EmailText>

      <div style={{ textAlign: "center", margin: "24px 0" }}>
        <a
          href={`${APP_URL}/forgot-password`}
          style={{
            color: "#FA4860",
            textDecoration: "underline",
            fontSize: "14px",
          }}
        >
          {t.resetLink}
        </a>
      </div>

      <EmailText>{t.tipsTitle}</EmailText>

      <ul style={{ color: "#374151", fontSize: "14px", lineHeight: "24px" }}>
        {t.tips.map((tip, idx) => (
          <li key={idx}>{tip}</li>
        ))}
      </ul>

      <EmailText>
        {copy.regards}
        <br />
        {copy.teamName}
      </EmailText>
    </BaseEmail>
  )
}
