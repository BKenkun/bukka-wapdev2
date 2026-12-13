import * as React from "react"
import { Section, Text } from "@react-email/components"
import { BaseEmail, EmailButton, EmailHeading, EmailText } from "../base"
import type { AppLocale } from "@/lib/i18n/config"
import { getEmailCopy } from "../../i18n"

interface WelcomeEmailProps {
  name: string
  locale?: AppLocale
}

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://bukkakery.com"

export function WelcomeEmailTemplate({ name, locale }: WelcomeEmailProps) {
  const copy = getEmailCopy(locale)
  const t = copy.welcome

  return (
    <BaseEmail preview={t.preview} locale={locale}>
      <EmailHeading>{t.heading}</EmailHeading>

      <EmailText>{copy.greeting(name)}</EmailText>

      <EmailText>{t.body}</EmailText>

      <Section style={featuresContainer}>
        <Text style={featureTitle}>{t.featuresTitle}</Text>
        {t.features.map((feature, idx) => (
          <Text key={idx} style={featureItem}>✓ {feature}</Text>
        ))}
      </Section>

      <div style={{ textAlign: "center", margin: "32px 0" }}>
        <EmailButton href={`${APP_URL}/videos`}>{t.browseVideos}</EmailButton>
      </div>

      <EmailText>{t.unlimitedText}</EmailText>

      <div style={{ textAlign: "center", margin: "24px 0" }}>
        <a
          href={`${APP_URL}/suscripciones`}
          style={{
            color: "#FA4860",
            textDecoration: "underline",
            fontSize: "16px",
          }}
        >
          {t.viewPlans}
        </a>
      </div>

      <EmailText>{t.questions}</EmailText>

      <EmailText>
        {copy.regards}
        <br />
        {copy.teamName}
      </EmailText>
    </BaseEmail>
  )
}

const featuresContainer = {
  backgroundColor: "#f9fafb",
  borderRadius: "8px",
  padding: "24px",
  margin: "24px 0",
}

const featureTitle = {
  color: "#111827",
  fontSize: "16px",
  fontWeight: "600",
  margin: "0 0 16px",
}

const featureItem = {
  color: "#374151",
  fontSize: "14px",
  margin: "0 0 8px",
  paddingLeft: "8px",
}
