import crypto from "node:crypto"
import { prisma } from "@/lib/prisma"
import {
  filterEligibleEmails,
  normalizeEmail,
  sendEmail,
  MarketingCampaignTemplate,
} from "@/lib/email"
import {
  deleteEditorialPollForSource,
  getEditorialPollById,
  getEditorialPollBySource,
  signEmailPollVoteToken,
  upsertEditorialPollForSource,
  type EditorialPollInput,
  type EditorialPollRecord,
} from "@/lib/editorial-polls"
import type { Prisma } from "@prisma/client"

export type CampaignAudienceSegment =
  | "newsletter_subscribers"
  | "all_users"
  | "active_members"
  | "free_users"
  | "all_contacts"

export type CampaignStatus = "draft" | "sending" | "sent" | "partial"
export type CampaignPollMode = "none" | "linked" | "standalone"

export interface EmailCampaignRecord {
  id: string
  name: string
  status: CampaignStatus
  segment: CampaignAudienceSegment
  subject: string
  previewText: string
  eyebrow: string
  heroImageUrl: string
  heading: string
  bodyText: string
  highlightTitle: string
  highlightBody: string
  promoCode: string
  promoCodeNote: string
  pollMode: CampaignPollMode
  linkedPollId: string
  ctaLabel: string
  ctaUrl: string
  footnote: string
  stats: {
    totalRaw: number
    eligible: number
    excludedOptOut: number
    sent: number
    failed: number
  } | null
  createdAt: string
  updatedAt: string
  sentAt: string | null
  createdByEmail: string | null
}

const SETTINGS_KEY = "email_campaigns"
const APP_BASE_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://bukkakery.com").replace(/\/+$/, "")

export const CAMPAIGN_SEGMENTS: Array<{
  id: CampaignAudienceSegment
  label: string
  description: string
}> = [
  {
    id: "newsletter_subscribers",
    label: "Suscriptores Newsletter",
    description: "Contactos activos en la lista de newsletter.",
  },
  {
    id: "all_contacts",
    label: "Toda la audiencia (Newsletter + Usuarios)",
    description: "Unión sin duplicados de suscriptores activos y cuentas registradas.",
  },
  {
    id: "all_users",
    label: "Todos los usuarios registrados",
    description: "Todas las cuentas registradas en Bukkakery.",
  },
  {
    id: "active_members",
    label: "Miembros con suscripción activa",
    description: "Usuarios con plan de pago vigente.",
  },
  {
    id: "free_users",
    label: "Usuarios gratuitos / sin suscripción",
    description: "Cuentas registradas sin plan de pago activo (ideal para ofertas de lanzamiento).",
  },
]

export function sanitizeCampaignUrl(raw: string | null | undefined): string {
  const value = (raw || "").trim()
  if (!value) return ""
  if (value.startsWith("/") && !value.startsWith("//")) {
    return value
  }
  try {
    const parsed = new URL(value)
    if (parsed.protocol === "https:") {
      return parsed.toString()
    }
  } catch {
    return ""
  }
  return ""
}

export function resolveAbsoluteEmailUrl(raw: string | null | undefined): string {
  const safe = sanitizeCampaignUrl(raw)
  if (!safe) return ""
  if (safe.startsWith("/")) {
    return `${APP_BASE_URL}${safe}`
  }
  return safe
}

export function splitBodyParagraphs(bodyText: string): string[] {
  return bodyText
    .split(/\n{2,}|\r\n\r\n/)
    .map((block) => block.replace(/\s*\n\s*/g, " ").trim())
    .filter((block) => block.length > 0)
}

function normalizeCampaignRecord(raw: unknown): EmailCampaignRecord | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  if (typeof r.id !== "string" || !r.id) return null

  const validSegments: CampaignAudienceSegment[] = [
    "newsletter_subscribers",
    "all_users",
    "active_members",
    "free_users",
    "all_contacts",
  ]
  const segment = validSegments.includes(r.segment as CampaignAudienceSegment)
    ? (r.segment as CampaignAudienceSegment)
    : "newsletter_subscribers"

  const validStatuses: CampaignStatus[] = ["draft", "sending", "sent", "partial"]
  const status = validStatuses.includes(r.status as CampaignStatus)
    ? (r.status as CampaignStatus)
    : "draft"

  const statsObj =
    r.stats && typeof r.stats === "object"
      ? (r.stats as Record<string, unknown>)
      : null

  const validPollModes: CampaignPollMode[] = ["none", "linked", "standalone"]
  const pollMode: CampaignPollMode = validPollModes.includes(r.pollMode as CampaignPollMode)
    ? (r.pollMode as CampaignPollMode)
    : "none"

  return {
    id: r.id,
    name: typeof r.name === "string" ? r.name : "Campaña sin título",
    status,
    segment,
    subject: typeof r.subject === "string" ? r.subject : "",
    previewText: typeof r.previewText === "string" ? r.previewText : "",
    eyebrow: typeof r.eyebrow === "string" ? r.eyebrow : "",
    heroImageUrl: typeof r.heroImageUrl === "string" ? r.heroImageUrl : "",
    heading: typeof r.heading === "string" ? r.heading : "",
    bodyText: typeof r.bodyText === "string" ? r.bodyText : "",
    highlightTitle: typeof r.highlightTitle === "string" ? r.highlightTitle : "",
    highlightBody: typeof r.highlightBody === "string" ? r.highlightBody : "",
    promoCode: typeof r.promoCode === "string" ? r.promoCode : "",
    promoCodeNote: typeof r.promoCodeNote === "string" ? r.promoCodeNote : "",
    pollMode,
    linkedPollId: typeof r.linkedPollId === "string" ? r.linkedPollId : "",
    ctaLabel: typeof r.ctaLabel === "string" ? r.ctaLabel : "",
    ctaUrl: typeof r.ctaUrl === "string" ? r.ctaUrl : "",
    footnote: typeof r.footnote === "string" ? r.footnote : "",
    stats: statsObj
      ? {
          totalRaw: Number(statsObj.totalRaw ?? 0),
          eligible: Number(statsObj.eligible ?? 0),
          excludedOptOut: Number(statsObj.excludedOptOut ?? 0),
          sent: Number(statsObj.sent ?? 0),
          failed: Number(statsObj.failed ?? 0),
        }
      : null,
    createdAt: typeof r.createdAt === "string" ? r.createdAt : new Date().toISOString(),
    updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : new Date().toISOString(),
    sentAt: typeof r.sentAt === "string" ? r.sentAt : null,
    createdByEmail: typeof r.createdByEmail === "string" ? r.createdByEmail : null,
  }
}

export async function listEmailCampaigns(): Promise<EmailCampaignRecord[]> {
  const row = await prisma.siteSettings.findUnique({
    where: { key: SETTINGS_KEY },
    select: { value: true },
  })
  const rawList = Array.isArray(row?.value) ? row.value : []
  return rawList
    .map(normalizeCampaignRecord)
    .filter((c): c is EmailCampaignRecord => c !== null)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
}

async function saveEmailCampaigns(campaigns: EmailCampaignRecord[]): Promise<void> {
  await prisma.siteSettings.upsert({
    where: { key: SETTINGS_KEY },
    create: {
      key: SETTINGS_KEY,
      value: campaigns as unknown as Prisma.InputJsonValue,
    },
    update: {
      value: campaigns as unknown as Prisma.InputJsonValue,
    },
  })
}

export async function getEmailCampaignById(id: string): Promise<EmailCampaignRecord | null> {
  const all = await listEmailCampaigns()
  return all.find((c) => c.id === id) ?? null
}

export interface UpsertEmailCampaignInput {
  name: string
  segment: CampaignAudienceSegment
  subject: string
  previewText?: string
  eyebrow?: string
  heroImageUrl?: string
  heading: string
  bodyText: string
  highlightTitle?: string
  highlightBody?: string
  promoCode?: string
  promoCodeNote?: string
  pollMode?: CampaignPollMode
  linkedPollId?: string
  standalonePoll?: EditorialPollInput | null
  ctaLabel?: string
  ctaUrl?: string
  footnote?: string
}

export async function createEmailCampaign(
  input: UpsertEmailCampaignInput,
  createdByEmail: string | null
): Promise<EmailCampaignRecord> {
  const all = await listEmailCampaigns()
  const now = new Date().toISOString()
  const pollMode: CampaignPollMode =
    input.pollMode === "linked" || input.pollMode === "standalone" ? input.pollMode : "none"
  const record: EmailCampaignRecord = {
    id: `cmp_${crypto.randomBytes(6).toString("hex")}`,
    name: input.name.trim(),
    status: "draft",
    segment: input.segment,
    subject: input.subject.trim(),
    previewText: (input.previewText || "").trim(),
    eyebrow: (input.eyebrow || "").trim(),
    heroImageUrl: sanitizeCampaignUrl(input.heroImageUrl),
    heading: input.heading.trim(),
    bodyText: input.bodyText.trim(),
    highlightTitle: (input.highlightTitle || "").trim(),
    highlightBody: (input.highlightBody || "").trim(),
    promoCode: (input.promoCode || "").trim().toUpperCase(),
    promoCodeNote: (input.promoCodeNote || "").trim(),
    pollMode,
    linkedPollId: pollMode === "linked" ? (input.linkedPollId || "").trim() : "",
    ctaLabel: (input.ctaLabel || "").trim(),
    ctaUrl: sanitizeCampaignUrl(input.ctaUrl),
    footnote: (input.footnote || "").trim(),
    stats: null,
    createdAt: now,
    updatedAt: now,
    sentAt: null,
    createdByEmail,
  }
  await saveEmailCampaigns([record, ...all])

  if (pollMode === "standalone" && input.standalonePoll) {
    await upsertEditorialPollForSource("campaign", record.id, input.standalonePoll)
  }

  return record
}

export async function updateEmailCampaign(
  id: string,
  input: Partial<UpsertEmailCampaignInput>
): Promise<EmailCampaignRecord | null> {
  const all = await listEmailCampaigns()
  const idx = all.findIndex((c) => c.id === id)
  if (idx === -1) return null

  const current = all[idx]
  if (current.status === "sending") {
    throw new Error("No se puede editar una campaña mientras se está enviando")
  }

  const nextPollMode: CampaignPollMode =
    input.pollMode !== undefined
      ? input.pollMode === "linked" || input.pollMode === "standalone"
        ? input.pollMode
        : "none"
      : current.pollMode

  const updated: EmailCampaignRecord = {
    ...current,
    ...(input.name !== undefined ? { name: input.name.trim() } : {}),
    ...(input.segment !== undefined ? { segment: input.segment } : {}),
    ...(input.subject !== undefined ? { subject: input.subject.trim() } : {}),
    ...(input.previewText !== undefined ? { previewText: input.previewText.trim() } : {}),
    ...(input.eyebrow !== undefined ? { eyebrow: input.eyebrow.trim() } : {}),
    ...(input.heroImageUrl !== undefined
      ? { heroImageUrl: sanitizeCampaignUrl(input.heroImageUrl) }
      : {}),
    ...(input.heading !== undefined ? { heading: input.heading.trim() } : {}),
    ...(input.bodyText !== undefined ? { bodyText: input.bodyText.trim() } : {}),
    ...(input.highlightTitle !== undefined ? { highlightTitle: input.highlightTitle.trim() } : {}),
    ...(input.highlightBody !== undefined ? { highlightBody: input.highlightBody.trim() } : {}),
    ...(input.promoCode !== undefined
      ? { promoCode: input.promoCode.trim().toUpperCase() }
      : {}),
    ...(input.promoCodeNote !== undefined ? { promoCodeNote: input.promoCodeNote.trim() } : {}),
    pollMode: nextPollMode,
    linkedPollId:
      nextPollMode === "linked"
        ? (input.linkedPollId !== undefined ? input.linkedPollId : current.linkedPollId).trim()
        : "",
    ...(input.ctaLabel !== undefined ? { ctaLabel: input.ctaLabel.trim() } : {}),
    ...(input.ctaUrl !== undefined ? { ctaUrl: sanitizeCampaignUrl(input.ctaUrl) } : {}),
    ...(input.footnote !== undefined ? { footnote: input.footnote.trim() } : {}),
    updatedAt: new Date().toISOString(),
  }

  all[idx] = updated
  await saveEmailCampaigns(all)

  if (nextPollMode === "standalone" && input.standalonePoll) {
    await upsertEditorialPollForSource("campaign", id, input.standalonePoll)
  } else if (nextPollMode !== "standalone" && input.pollMode !== undefined) {
    await deleteEditorialPollForSource("campaign", id).catch(() => undefined)
  }

  return updated
}

export async function duplicateEmailCampaign(
  id: string,
  createdByEmail: string | null
): Promise<EmailCampaignRecord | null> {
  const existing = await getEmailCampaignById(id)
  if (!existing) return null

  let standalonePollInput: EditorialPollInput | null = null
  if (existing.pollMode === "standalone") {
    const existingPoll = await getEditorialPollBySource("campaign", existing.id)
    if (existingPoll) {
      standalonePollInput = {
        question: existingPoll.question,
        description: existingPoll.description,
        options: existingPoll.options.map((o) => ({ label: o.label })),
        accessMode: existingPoll.accessMode,
        multipleChoice: existingPoll.multipleChoice,
        isActive: existingPoll.isActive,
        closesAt: existingPoll.closesAt,
      }
    }
  }

  return createEmailCampaign(
    {
      name: `${existing.name} (copia)`,
      segment: existing.segment,
      subject: existing.subject,
      previewText: existing.previewText,
      eyebrow: existing.eyebrow,
      heroImageUrl: existing.heroImageUrl,
      heading: existing.heading,
      bodyText: existing.bodyText,
      highlightTitle: existing.highlightTitle,
      highlightBody: existing.highlightBody,
      promoCode: existing.promoCode,
      promoCodeNote: existing.promoCodeNote,
      pollMode: existing.pollMode,
      linkedPollId: existing.linkedPollId,
      standalonePoll: standalonePollInput,
      ctaLabel: existing.ctaLabel,
      ctaUrl: existing.ctaUrl,
      footnote: existing.footnote,
    },
    createdByEmail
  )
}

export async function deleteEmailCampaign(id: string): Promise<boolean> {
  const all = await listEmailCampaigns()
  const target = all.find((c) => c.id === id)
  if (!target) return false
  if (target.status === "sending") {
    throw new Error("No se puede eliminar una campaña en envío")
  }
  await saveEmailCampaigns(all.filter((c) => c.id !== id))
  await deleteEditorialPollForSource("campaign", id).catch(() => undefined)
  return true
}

export interface AudienceResolution {
  segment: CampaignAudienceSegment
  totalRaw: number
  eligibleCount: number
  excludedOptOutCount: number
  recipients: string[]
}

export async function resolveCampaignAudience(
  segment: CampaignAudienceSegment
): Promise<AudienceResolution> {
  const now = new Date()
  const rawSet = new Set<string>()

  const addEmails = (items: Array<{ email: string | null | undefined }>) => {
    for (const item of items) {
      if (!item.email) continue
      const norm = normalizeEmail(item.email)
      if (norm.includes("@")) rawSet.add(norm)
    }
  }

  if (segment === "newsletter_subscribers" || segment === "all_contacts") {
    const subs = await prisma.newsletterSubscriber.findMany({
      where: { isActive: true },
      select: { email: true },
    })
    addEmails(subs)
  }

  if (segment === "all_users" || segment === "all_contacts") {
    const users = await prisma.user.findMany({
      select: { email: true },
    })
    addEmails(users)
  }

  if (segment === "active_members") {
    const members = await prisma.user.findMany({
      where: {
        subscriptionEnd: { gt: now },
        SubscriptionPlan: { isFree: false },
      },
      select: { email: true },
    })
    addEmails(members)
  }

  if (segment === "free_users") {
    const freeUsers = await prisma.user.findMany({
      where: {
        OR: [
          { subscriptionPlanId: null },
          { subscriptionEnd: null },
          { subscriptionEnd: { lte: now } },
          { SubscriptionPlan: { isFree: true } },
        ],
      },
      select: { email: true },
    })
    addEmails(freeUsers)
  }

  const rawEmails = Array.from(rawSet)
  const eligibleSet = await filterEligibleEmails(rawEmails, "marketing")
  const recipients = Array.from(eligibleSet)

  return {
    segment,
    totalRaw: rawEmails.length,
    eligibleCount: recipients.length,
    excludedOptOutCount: Math.max(0, rawEmails.length - recipients.length),
    recipients,
  }
}

export async function resolvePollForCampaign(
  campaign: EmailCampaignRecord
): Promise<EditorialPollRecord | null> {
  if (campaign.pollMode === "linked" && campaign.linkedPollId) {
    return getEditorialPollById(campaign.linkedPollId)
  }
  if (campaign.pollMode === "standalone") {
    return getEditorialPollBySource("campaign", campaign.id)
  }
  return null
}

export function buildCampaignReactElement(
  campaign: EmailCampaignRecord,
  options?: {
    recipientEmail?: string | null
    poll?: EditorialPollRecord | null
  }
) {
  const poll = options?.poll ?? null
  const recipientEmail = options?.recipientEmail ? normalizeEmail(options.recipientEmail) : null

  const pollBlock =
    poll && poll.options.length >= 2
      ? {
          question: poll.question,
          description: poll.description || null,
          accessNote:
            poll.accessMode === "authenticated"
              ? "Exclusiva para usuarios registrados de Bukkakery. Haz clic en tu opción para votar."
              : "Haz clic en tu opción favorita para registrar tu voto al instante y ver los resultados.",
          options: poll.options.map((opt) => {
            const voteUrl = recipientEmail
              ? `${APP_BASE_URL}/api/polls/${poll.id}/email-vote?o=${encodeURIComponent(opt.id)}&t=${encodeURIComponent(
                  signEmailPollVoteToken({
                    pollId: poll.id,
                    optionId: opt.id,
                    email: recipientEmail,
                  })
                )}`
              : `${APP_BASE_URL}/encuesta/${poll.id}`
            return {
              id: opt.id,
              label: opt.label,
              voteUrl,
            }
          }),
        }
      : null

  return MarketingCampaignTemplate({
    previewText: campaign.previewText || campaign.subject,
    eyebrow: campaign.eyebrow || null,
    heroImageUrl: resolveAbsoluteEmailUrl(campaign.heroImageUrl) || null,
    heading: campaign.heading,
    bodyParagraphs: splitBodyParagraphs(campaign.bodyText),
    highlightTitle: campaign.highlightTitle || null,
    highlightBody: campaign.highlightBody || null,
    promoCode: campaign.promoCode || null,
    promoCodeNote: campaign.promoCodeNote || null,
    poll: pollBlock,
    ctaLabel: campaign.ctaLabel || null,
    ctaUrl: resolveAbsoluteEmailUrl(campaign.ctaUrl) || null,
    footnote: campaign.footnote || null,
  })
}

export async function sendCampaignTestEmail(
  campaign: EmailCampaignRecord,
  testEmail: string
) {
  const normalized = normalizeEmail(testEmail)
  const poll = await resolvePollForCampaign(campaign)
  return sendEmail({
    to: normalized,
    subject: `[PRUEBA] ${campaign.subject}`,
    template: "marketing/campaign",
    skipPreferenceCheck: true,
    react: buildCampaignReactElement(campaign, {
      recipientEmail: normalized,
      poll,
    }),
    metadata: {
      isTest: true,
      campaignId: campaign.id,
      campaignName: campaign.name,
    },
  })
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export const STALE_SENDING_TIMEOUT_MS = 15 * 60 * 1000

export function isCampaignStuckSending(campaign: EmailCampaignRecord, nowMs = Date.now()): boolean {
  if (campaign.status !== "sending") return false
  const updatedMs = new Date(campaign.updatedAt).getTime()
  if (Number.isNaN(updatedMs)) return true
  return nowMs - updatedMs >= STALE_SENDING_TIMEOUT_MS
}

async function getAlreadyDeliveredEmailsForCampaign(campaignId: string): Promise<Set<string>> {
  const delivered = new Set<string>()
  try {
    const logs = await prisma.emailLog.findMany({
      where: {
        template: "marketing/campaign",
        status: "SENT",
      },
      select: {
        to: true,
        metadata: true,
      },
      orderBy: { createdAt: "desc" },
      take: 10000,
    })

    for (const row of logs) {
      const meta = row.metadata as Record<string, unknown> | null
      if (!meta || meta.campaignId !== campaignId || meta.isTest === true) continue
      const norm = normalizeEmail(row.to)
      if (norm) delivered.add(norm)
    }
  } catch (err) {
    console.warn("[EmailCampaigns] Could not inspect EmailLog for deduplication:", err)
  }
  return delivered
}

export async function unlockStuckCampaign(
  campaignId: string
): Promise<EmailCampaignRecord | null> {
  const all = await listEmailCampaigns()
  const idx = all.findIndex((c) => c.id === campaignId)
  if (idx === -1) return null

  const campaign = all[idx]
  if (campaign.status !== "sending") {
    return campaign
  }
  if (!isCampaignStuckSending(campaign)) {
    throw new Error(
      "Esta campaña se inició hace menos de 15 minutos y podría seguir enviándose."
    )
  }

  const delivered = await getAlreadyDeliveredEmailsForCampaign(campaignId)
  const nextStatus: CampaignStatus = delivered.size > 0 ? "partial" : "draft"
  const updated: EmailCampaignRecord = {
    ...campaign,
    status: nextStatus,
    stats:
      delivered.size > 0
        ? {
            totalRaw: campaign.stats?.totalRaw ?? delivered.size,
            eligible: campaign.stats?.eligible ?? delivered.size,
            excludedOptOut: campaign.stats?.excludedOptOut ?? 0,
            sent: Math.max(campaign.stats?.sent ?? 0, delivered.size),
            failed: campaign.stats?.failed ?? 0,
          }
        : campaign.stats,
    updatedAt: new Date().toISOString(),
  }

  all[idx] = updated
  await saveEmailCampaigns(all)
  return updated
}

export async function executeCampaignSend(
  campaignId: string,
  options?: { retryFailedOnly?: boolean }
): Promise<EmailCampaignRecord> {
  const retryFailedOnly = options?.retryFailedOnly === true
  const all = await listEmailCampaigns()
  const idx = all.findIndex((c) => c.id === campaignId)
  if (idx === -1) {
    throw new Error("Campaña no encontrada")
  }

  const campaign = all[idx]
  if (campaign.status === "sending" && !isCampaignStuckSending(campaign)) {
    throw new Error("Esta campaña ya se está enviando")
  }
  if (campaign.status === "sent") {
    throw new Error("Esta campaña ya fue enviada. Duplícala si quieres volver a enviarla.")
  }
  if (retryFailedOnly && campaign.status !== "partial" && !isCampaignStuckSending(campaign)) {
    throw new Error("Solo se pueden reintentar fallidos en campañas con envío parcial o interrumpido.")
  }
  if (!campaign.subject.trim() || !campaign.heading.trim() || !campaign.bodyText.trim()) {
    throw new Error("Completa el asunto, titular y mensaje antes de enviar.")
  }

  const previousStatus: CampaignStatus =
    campaign.status === "sending" ? "partial" : campaign.status

  // Lock status to prevent concurrent double sends
  all[idx] = {
    ...campaign,
    status: "sending",
    updatedAt: new Date().toISOString(),
  }
  await saveEmailCampaigns(all)

  try {
    const [audience, attachedPoll] = await Promise.all([
      resolveCampaignAudience(campaign.segment),
      resolvePollForCampaign(campaign),
    ])
    const alreadyDelivered =
      retryFailedOnly || previousStatus === "partial"
        ? await getAlreadyDeliveredEmailsForCampaign(campaignId)
        : new Set<string>()

    const targetRecipients = audience.recipients.filter(
      (email) => !alreadyDelivered.has(normalizeEmail(email))
    )

    let newlySent = 0
    let failed = 0
    const batchSize = 10

    for (let i = 0; i < targetRecipients.length; i += batchSize) {
      const batch = targetRecipients.slice(i, i + batchSize)
      const results = await Promise.allSettled(
        batch.map((recipient) =>
          sendEmail({
            to: recipient,
            subject: campaign.subject,
            template: "marketing/campaign",
            react: buildCampaignReactElement(campaign, {
              recipientEmail: recipient,
              poll: attachedPoll,
            }),
            metadata: {
              campaignId: campaign.id,
              campaignName: campaign.name,
              segment: campaign.segment,
              ...(retryFailedOnly ? { isRetry: true } : {}),
            },
          })
        )
      )

      for (const res of results) {
        if (res.status === "fulfilled" && res.value.success) {
          newlySent++
        } else {
          failed++
        }
      }

      if (i + batchSize < targetRecipients.length) {
        await sleep(150)
      }
    }

    const totalSent = alreadyDelivered.size + newlySent
    const refreshed = await listEmailCampaigns()
    const targetIdx = refreshed.findIndex((c) => c.id === campaignId)
    const nowIso = new Date().toISOString()
    const finalStatus: CampaignStatus =
      failed > 0 && audience.eligibleCount > 0 ? "partial" : "sent"

    const finished: EmailCampaignRecord = {
      ...(targetIdx >= 0 ? refreshed[targetIdx] : campaign),
      status: finalStatus,
      stats: {
        totalRaw: audience.totalRaw,
        eligible: audience.eligibleCount,
        excludedOptOut: audience.excludedOptOutCount,
        sent: totalSent,
        failed,
      },
      sentAt: nowIso,
      updatedAt: nowIso,
    }

    if (targetIdx >= 0) {
      refreshed[targetIdx] = finished
      await saveEmailCampaigns(refreshed)
    }

    return finished
  } catch (err) {
    // Release lock back to prior safe status on unexpected error
    const refreshed = await listEmailCampaigns()
    const targetIdx = refreshed.findIndex((c) => c.id === campaignId)
    if (targetIdx >= 0 && refreshed[targetIdx].status === "sending") {
      refreshed[targetIdx] = {
        ...refreshed[targetIdx],
        status: previousStatus,
        updatedAt: new Date().toISOString(),
      }
      await saveEmailCampaigns(refreshed)
    }
    throw err
  }
}
