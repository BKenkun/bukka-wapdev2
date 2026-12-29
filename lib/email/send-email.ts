import React from "react"
import { render } from "@react-email/components"
import { resend, isResendConfigured, EMAIL_FROM, EMAIL_REPLY_TO } from "./resend"
import { isMailjetConfigured, sendViaMailjet } from "./mailjet"
import { prisma } from "@/lib/prisma"
import type { SendEmailOptions, EmailResult, EmailSettings } from "./types"
import { DEFAULT_EMAIL_SETTINGS } from "./types"
import {
  buildEmailPreferencesUrl,
  buildEmailUnsubscribeLinks,
  canReceiveEmail,
  getCategoryForEmailTemplate,
  isUserFacingEmailTemplate,
} from "./preferences"
import { runWithEmailFooterContext } from "./templates/base"
import { getLocalizedEmailSubject, resolveRecipientLocale } from "./i18n"
import { DEFAULT_LOCALE, type AppLocale } from "@/lib/i18n/config"

let warnedNoEmailProvider = false

// Get email settings from database
async function getEmailSettings(): Promise<EmailSettings> {
  try {
    const settings = await prisma.siteSettings.findUnique({
      where: { key: "email_settings" },
    })
    if (settings?.value) {
      const saved = settings.value as unknown as Partial<EmailSettings>
      return {
        ...DEFAULT_EMAIL_SETTINGS,
        ...saved,
        templates: {
          ...DEFAULT_EMAIL_SETTINGS.templates,
          ...(saved.templates || {}),
        },
      }
    }
  } catch (error) {
    console.error("Error fetching email settings:", error)
  }
  return DEFAULT_EMAIL_SETTINGS
}

// Check if template is enabled
async function isTemplateEnabled(template: string): Promise<boolean> {
  const settings = await getEmailSettings()
  return settings.templates[template]?.enabled ?? true
}

// Get template subject with variable replacement and automatic recipient localization
async function getTemplateSubject(
  template: string,
  variables: Record<string, string> = {},
  locale: AppLocale = DEFAULT_LOCALE
): Promise<string> {
  const settings = await getEmailSettings()
  const configuredSubject = settings.templates[template]?.subject
  const defaultSubject = DEFAULT_EMAIL_SETTINGS.templates[template]?.subject

  // If admin hasn't customized the subject away from the default, use the localized subject
  const isUsingDefaultSubject = !configuredSubject || configuredSubject === defaultSubject
  if (isUsingDefaultSubject && locale !== DEFAULT_LOCALE) {
    const localized = getLocalizedEmailSubject(template, locale, variables)
    if (localized) return localized
  }

  let subject = configuredSubject || template

  // Replace variables like {orderNumber}
  Object.entries(variables).forEach(([key, value]) => {
    subject = subject.replace(new RegExp(`\\{${key}\\}|#\\{${key}\\}`, "g"), value)
  })

  return subject
}

export async function sendEmail({
  to,
  subject,
  template,
  react,
  html,
  headers,
  skipPreferenceCheck,
  locale,
  metadata,
}: SendEmailOptions): Promise<EmailResult> {
  try {
    // Check if template is enabled
    const enabled = await isTemplateEnabled(template)
    if (!enabled) {
      console.log(`Email template ${template} is disabled, skipping...`)
      return { success: true, data: { id: "skipped" } }
    }

    // Resolve recipient's preferred language from explicit override or User.locale
    const effectiveLocale = await resolveRecipientLocale(to, locale)
    const enrichedMetadata = {
      ...(metadata || {}),
      locale: effectiveLocale,
    }

    // Defense-in-depth preference check + automatic RFC 8058 unsubscribe headers & footer links
    const preferenceCategory = getCategoryForEmailTemplate(template)
    const isTestEmail = Boolean(metadata && metadata.isTest === true)
    let mergedHeaders: Record<string, string> | undefined = headers ? { ...headers } : undefined
    let preparedReact = react
    const injectedProps: Record<string, unknown> = {}

    if (preferenceCategory) {
      if (!skipPreferenceCheck && !isTestEmail) {
        const allowed = await canReceiveEmail(to, preferenceCategory).catch(() => true)
        if (!allowed) {
          await prisma.emailLog
            .create({
              data: {
                to,
                subject,
                template,
                status: "skipped",
                error: `Unsubscribed from ${preferenceCategory}`,
                metadata: enrichedMetadata as object,
              },
            })
            .catch(() => undefined)
          return { success: true, data: { id: "skipped" } }
        }
      }

      const links = buildEmailUnsubscribeLinks(to, preferenceCategory)
      mergedHeaders = {
        ...links.headers,
        ...(mergedHeaders || {}),
      }

      injectedProps.unsubscribeUrl = links.quickUnsubscribeUrl
      injectedProps.preferencesUrl = links.preferencesUrl
    } else if (isUserFacingEmailTemplate(template) && to.includes("@")) {
      // Transactional user emails remain deliverable even if optional alerts are disabled,
      // while still giving users a 1-click footer link to manage their email preferences.
      injectedProps.preferencesUrl = buildEmailPreferencesUrl(to)
    }

    let footerContext: {
      locale: AppLocale
      unsubscribeUrl: string | null
      preferencesUrl: string | null
    } = {
      locale: effectiveLocale,
      unsubscribeUrl:
        typeof injectedProps.unsubscribeUrl === "string"
          ? injectedProps.unsubscribeUrl
          : null,
      preferencesUrl:
        typeof injectedProps.preferencesUrl === "string"
          ? injectedProps.preferencesUrl
          : null,
    }

    if (preparedReact && React.isValidElement(preparedReact)) {
      const existingProps = preparedReact.props as Record<string, unknown>
      const clonePatch: Record<string, unknown> = {}

      if (!existingProps.locale) {
        clonePatch.locale = effectiveLocale
      }
      if (injectedProps.unsubscribeUrl && !existingProps.unsubscribeUrl) {
        clonePatch.unsubscribeUrl = injectedProps.unsubscribeUrl
      }
      if (injectedProps.preferencesUrl && !existingProps.preferencesUrl) {
        clonePatch.preferencesUrl = injectedProps.preferencesUrl
      }

      if (Object.keys(clonePatch).length > 0) {
        preparedReact = React.cloneElement(
          preparedReact as React.ReactElement<Record<string, unknown>>,
          clonePatch
        )
      }

      footerContext = {
        locale: effectiveLocale,
        unsubscribeUrl:
          typeof existingProps.unsubscribeUrl === "string"
            ? existingProps.unsubscribeUrl
            : footerContext.unsubscribeUrl,
        preferencesUrl:
          typeof existingProps.preferencesUrl === "string"
            ? existingProps.preferencesUrl
            : footerContext.preferencesUrl,
      }
    }

    // Get settings for from address
    const settings = await getEmailSettings()
    const from = `${settings.fromName} <${settings.fromEmail}>`
    const replyTo = settings.replyTo || EMAIL_REPLY_TO

    let messageId: string | undefined
    let sendError: { message: string } | undefined

    const hasMailjet = isMailjetConfigured()
    const hasResend = isResendConfigured()

    if (!hasMailjet && !hasResend) {
      if (!warnedNoEmailProvider) {
        warnedNoEmailProvider = true
        console.warn("[Email] Neither Mailjet nor Resend is configured. Skipping email delivery.")
      }
        await prisma.emailLog
        .create({
          data: {
            to,
            subject,
            template,
            status: "skipped",
            error: "No email provider configured",
            metadata: enrichedMetadata as object,
          },
        })
        .catch(() => undefined)
      return { success: false, error: new Error("Email provider not configured") }
    }

    if (hasMailjet) {
      // Proveedor: Mailjet (prioritario si hay claves configuradas)
      const htmlBody =
        html ??
        (preparedReact
          ? await runWithEmailFooterContext(footerContext, () =>
              render(preparedReact as React.ReactElement)
            )
          : undefined)
      if (!htmlBody) {
        return { success: false, error: new Error("No email content provided") }
      }
      const result = await sendViaMailjet({
        fromEmail: settings.fromEmail,
        fromName: settings.fromName,
        to,
        replyTo,
        subject,
        html: htmlBody,
        headers: mergedHeaders,
      })
      messageId = result.id ?? undefined
      sendError = result.error ? { message: result.error } : undefined
    } else {
      // Proveedor: Resend (fallback)
      const renderedHtml =
        html ??
        (preparedReact
          ? await runWithEmailFooterContext(footerContext, () =>
              render(preparedReact as React.ReactElement)
            )
          : undefined)
      const { data, error } = await resend.emails.send({
        from: from || EMAIL_FROM,
        to,
        replyTo,
        subject,
        ...(mergedHeaders && Object.keys(mergedHeaders).length > 0 ? { headers: mergedHeaders } : {}),
        ...(renderedHtml ? { html: renderedHtml } : { react: preparedReact }),
      })
      messageId = data?.id
      sendError = error ? { message: error.message } : undefined
    }

    // Log the email
    await prisma.emailLog.create({
      data: {
        to,
        subject,
        template,
        status: sendError ? "failed" : "sent",
        resendId: messageId,
        error: sendError?.message,
        metadata: enrichedMetadata as object,
      },
    })

    if (sendError) {
      console.error("Email provider error:", sendError.message)
      return { success: false, error: sendError }
    }

    return { success: true, data: { id: messageId ?? "unknown" } }
  } catch (err) {
    console.error("Email send error:", err)

    // Log failed attempt
    try {
      await prisma.emailLog.create({
        data: {
          to,
          subject,
          template,
          status: "failed",
          error: err instanceof Error ? err.message : "Unknown error",
          metadata: metadata as object,
        },
      })
    } catch {
      // Ignore logging errors
    }

    return { success: false, error: err }
  }
}

// Helper to send email with auto subject from settings (localized by recipient's User.locale)
export async function sendTemplateEmail({
  to,
  template,
  react,
  headers,
  skipPreferenceCheck,
  locale,
  subjectVariables = {},
  metadata,
}: Omit<SendEmailOptions, "subject"> & {
  subjectVariables?: Record<string, string>
}): Promise<EmailResult> {
  const effectiveLocale = await resolveRecipientLocale(to, locale)
  const subject = await getTemplateSubject(template, subjectVariables, effectiveLocale)
  return sendEmail({
    to,
    subject,
    template,
    react,
    headers,
    skipPreferenceCheck,
    locale: effectiveLocale,
    metadata,
  })
}

export { getEmailSettings, isTemplateEnabled, getTemplateSubject }
