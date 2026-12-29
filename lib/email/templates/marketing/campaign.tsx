import { Img, Link, Section, Text } from "@react-email/components"
import * as React from "react"
import { BaseEmail, EmailButton, EmailHeading, EmailText } from "../base"
import type { AppLocale } from "@/lib/i18n/config"

export interface CampaignEmailPollBlock {
  question: string
  description?: string | null
  options: Array<{
    id: string
    label: string
    voteUrl: string
  }>
  accessNote?: string | null
}

export interface MarketingCampaignTemplateProps {
  previewText: string
  eyebrow?: string | null
  heroImageUrl?: string | null
  heading: string
  bodyParagraphs: string[]
  highlightTitle?: string | null
  highlightBody?: string | null
  promoCode?: string | null
  promoCodeNote?: string | null
  poll?: CampaignEmailPollBlock | null
  ctaLabel?: string | null
  ctaUrl?: string | null
  footnote?: string | null
  unsubscribeUrl?: string | null
  preferencesUrl?: string | null
  locale?: AppLocale
}

export function MarketingCampaignTemplate({
  previewText,
  eyebrow,
  heroImageUrl,
  heading,
  bodyParagraphs,
  highlightTitle,
  highlightBody,
  promoCode,
  promoCodeNote,
  poll,
  ctaLabel,
  ctaUrl,
  footnote,
  unsubscribeUrl,
  preferencesUrl,
  locale,
}: MarketingCampaignTemplateProps) {
  const cleanParagraphs = bodyParagraphs
    .map((p) => p.trim())
    .filter((p) => p.length > 0)

  const hasValidPoll =
    poll &&
    poll.question.trim().length > 0 &&
    Array.isArray(poll.options) &&
    poll.options.length >= 2

  return (
    <BaseEmail
      preview={previewText || heading}
      unsubscribeUrl={unsubscribeUrl}
      preferencesUrl={preferencesUrl}
      locale={locale}
    >
      {eyebrow && eyebrow.trim().length > 0 && (
        <Text style={eyebrowStyle}>{eyebrow.trim().toUpperCase()}</Text>
      )}

      {heroImageUrl && heroImageUrl.trim().length > 0 && (
        <Section style={heroWrapper}>
          <Img
            src={heroImageUrl.trim()}
            width="520"
            alt={heading}
            style={heroImage}
          />
        </Section>
      )}

      <EmailHeading style={{ marginBottom: "18px" }}>{heading}</EmailHeading>

      {cleanParagraphs.map((paragraph, index) => (
        <EmailText key={index}>{paragraph}</EmailText>
      ))}

      {(highlightTitle?.trim() || highlightBody?.trim()) && (
        <Section style={highlightBox}>
          {highlightTitle?.trim() && (
            <Text style={highlightTitleStyle}>{highlightTitle.trim()}</Text>
          )}
          {highlightBody?.trim() && (
            <Text style={highlightBodyStyle}>{highlightBody.trim()}</Text>
          )}
        </Section>
      )}

      {promoCode && promoCode.trim().length > 0 && (
        <Section style={promoBox}>
          <Text style={promoLabel}>CÓDIGO PROMOCIONAL</Text>
          <Text style={promoCodeText}>{promoCode.trim().toUpperCase()}</Text>
          {promoCodeNote && promoCodeNote.trim().length > 0 && (
            <Text style={promoNote}>{promoCodeNote.trim()}</Text>
          )}
        </Section>
      )}

      {hasValidPoll && poll && (
        <Section style={pollBox}>
          <Text style={pollKicker}>ENCUESTA · VOTA EN 1 CLIC</Text>
          <Text style={pollQuestion}>{poll.question.trim()}</Text>
          {poll.description && poll.description.trim().length > 0 && (
            <Text style={pollDescription}>{poll.description.trim()}</Text>
          )}
          <Section style={pollOptionsWrapper}>
            {poll.options.map((option) => (
              <Link key={option.id} href={option.voteUrl} style={pollOptionButton}>
                {option.label}
              </Link>
            ))}
          </Section>
          <Text style={pollFooterNote}>
            {poll.accessNote ||
              "Haz clic en tu opción favorita para registrar tu voto al instante y ver los resultados."}
          </Text>
        </Section>
      )}

      {ctaLabel?.trim() && ctaUrl?.trim() && (
        <Section style={ctaWrapper}>
          <EmailButton href={ctaUrl.trim()}>{ctaLabel.trim()}</EmailButton>
        </Section>
      )}

      {footnote && footnote.trim().length > 0 && (
        <Text style={footnoteStyle}>{footnote.trim()}</Text>
      )}
    </BaseEmail>
  )
}

const eyebrowStyle = {
  color: "#FA4860",
  fontSize: "11px",
  fontWeight: "700",
  letterSpacing: "2px",
  margin: "0 0 12px",
  textTransform: "uppercase" as const,
}

const heroWrapper = {
  margin: "0 0 24px",
}

const heroImage = {
  width: "100%",
  maxWidth: "520px",
  height: "auto",
  display: "block",
  borderRadius: "2px",
}

const highlightBox = {
  backgroundColor: "#111111",
  borderLeft: "4px solid #FA4860",
  padding: "20px 24px",
  margin: "24px 0",
}

const highlightTitleStyle = {
  color: "#ffffff",
  fontSize: "15px",
  fontWeight: "700",
  letterSpacing: "0.3px",
  margin: "0 0 6px",
}

const highlightBodyStyle = {
  color: "#d1d5db",
  fontSize: "14px",
  lineHeight: "22px",
  margin: "0",
}

const promoBox = {
  backgroundColor: "#fff5f7",
  border: "1px dashed #FA4860",
  padding: "20px 24px",
  margin: "24px 0",
  textAlign: "center" as const,
}

const promoLabel = {
  color: "#9f1239",
  fontSize: "11px",
  fontWeight: "700",
  letterSpacing: "1.8px",
  margin: "0 0 8px",
}

const promoCodeText = {
  color: "#111827",
  fontSize: "26px",
  fontWeight: "800",
  letterSpacing: "4px",
  fontFamily: '"Courier New", Courier, monospace',
  margin: "0 0 6px",
}

const promoNote = {
  color: "#4b5563",
  fontSize: "13px",
  lineHeight: "18px",
  margin: "0",
}

const pollBox = {
  backgroundColor: "#fafafa",
  border: "1px solid #e5e7eb",
  padding: "24px",
  margin: "26px 0",
}

const pollKicker = {
  color: "#FA4860",
  fontSize: "11px",
  fontWeight: "700",
  letterSpacing: "1.8px",
  margin: "0 0 8px",
  textTransform: "uppercase" as const,
}

const pollQuestion = {
  color: "#111827",
  fontSize: "18px",
  fontWeight: "700",
  lineHeight: "25px",
  margin: "0 0 8px",
}

const pollDescription = {
  color: "#4b5563",
  fontSize: "14px",
  lineHeight: "20px",
  margin: "0 0 16px",
}

const pollOptionsWrapper = {
  margin: "14px 0 10px",
}

const pollOptionButton = {
  display: "block",
  backgroundColor: "#ffffff",
  border: "1px solid #111827",
  color: "#111827",
  fontSize: "14px",
  fontWeight: "600",
  lineHeight: "20px",
  padding: "12px 16px",
  margin: "0 0 10px",
  textDecoration: "none",
  textAlign: "left" as const,
}

const pollFooterNote = {
  color: "#6b7280",
  fontSize: "12px",
  lineHeight: "18px",
  margin: "6px 0 0",
}

const ctaWrapper = {
  textAlign: "center" as const,
  margin: "28px 0 16px",
}

const footnoteStyle = {
  color: "#6b7280",
  fontSize: "13px",
  lineHeight: "20px",
  margin: "20px 0 0",
  borderTop: "1px solid #e5e7eb",
  paddingTop: "16px",
}
