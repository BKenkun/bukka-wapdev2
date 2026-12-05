import * as React from "react"
import { Section, Text, Img } from "@react-email/components"
import { BaseEmail, EmailButton, EmailHeading, EmailText, EmailInfoBox } from "../base"

interface ProductAvailableProps {
  subscriberName?: string | null
  productName: string
  productSlug: string
  price?: string | number | null
  categoryName?: string | null
  performerNames?: string | null
  description?: string | null
  imageUrl?: string | null
  unsubscribeUrl?: string | null
  preferencesUrl?: string | null
}

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://bukkakery.com"

export function ProductAvailableTemplate({
  subscriberName,
  productName,
  productSlug,
  price,
  categoryName,
  performerNames,
  description,
  imageUrl,
  unsubscribeUrl,
  preferencesUrl,
}: ProductAvailableProps) {
  const productUrl = `${APP_URL}/shop/${productSlug}`
  const greeting = subscriberName?.trim() ? `Hi ${subscriberName.trim()},` : "Hi there,"
  const formattedPrice =
    price !== undefined && price !== null && price !== ""
      ? `${Number(price).toFixed(2)} €`
      : null

  return (
    <BaseEmail
      preview={`NEW DROP: ${productName} is now available in the BUKKAKERY Shop`}
      unsubscribeUrl={unsubscribeUrl}
      preferencesUrl={preferencesUrl}
    >
      <EmailHeading>New Release in the Shop!</EmailHeading>

      <EmailText>{greeting}</EmailText>

      <EmailText>
        A brand-new item just dropped in the BUKKAKERY Shop:{" "}
        <strong>{productName}</strong>
        {categoryName ? ` (${categoryName})` : ""}
        {performerNames ? ` featuring ${performerNames}` : ""}.
      </EmailText>

      {imageUrl && (
        <Section style={imageWrapper}>
          <Img
            src={imageUrl.startsWith("http") ? imageUrl : `${APP_URL}${imageUrl}`}
            alt={productName}
            width="420"
            style={previewImage}
          />
        </Section>
      )}

      {(formattedPrice || description) && (
        <EmailInfoBox variant="info">
          {formattedPrice && (
            <Text style={priceText}>
              Price: <strong>{formattedPrice}</strong>
            </Text>
          )}
          {description && (
            <Text style={infoText}>
              {description.length > 220 ? `${description.slice(0, 217)}...` : description}
            </Text>
          )}
        </EmailInfoBox>
      )}

      <div style={{ textAlign: "center", margin: "32px 0" }}>
        <EmailButton href={productUrl}>View in Shop</EmailButton>
      </div>

      <EmailText style={{ fontSize: "14px", color: "#6b7280" }}>
        Thank you for being part of BUKKAKERY.
      </EmailText>
    </BaseEmail>
  )
}

const imageWrapper = {
  textAlign: "center" as const,
  margin: "24px 0",
}

const previewImage = {
  margin: "0 auto",
  borderRadius: "4px",
  objectFit: "cover" as const,
  maxWidth: "100%",
}

const priceText = {
  color: "#111827",
  fontSize: "15px",
  lineHeight: "22px",
  margin: "0 0 6px 0",
}

const infoText = {
  color: "#374151",
  fontSize: "14px",
  lineHeight: "22px",
  margin: "0",
}
