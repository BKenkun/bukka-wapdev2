import crypto from "node:crypto"
import { prisma } from "@/lib/prisma"
import type { EmailTemplate } from "./types"

export type EmailPreferenceCategory =
  | "videos"
  | "performers"
  | "products"
  | "casting"
  | "marketing"

export const EMAIL_PREFERENCE_CATEGORIES: EmailPreferenceCategory[] = [
  "videos",
  "performers",
  "products",
  "casting",
  "marketing",
]

export interface EmailPreferenceFlags {
  allowVideos: boolean
  allowPerformers: boolean
  allowProducts: boolean
  allowCasting: boolean
  allowMarketing: boolean
}

export interface EmailPreferenceState extends EmailPreferenceFlags {
  email: string
  maskedEmail: string
  allUnsubscribed: boolean
  unsubscribedAllAt: string | null
  updatedAt: string | null
}

export interface EmailUnsubscribeLinks {
  category: EmailPreferenceCategory
  token: string
  oneClickApiUrl: string
  quickUnsubscribeUrl: string
  preferencesUrl: string
  headers: Record<string, string>
}

const TOKEN_MAX_AGE_SECONDS = 60 * 60 * 24 * 180 // 180 days
let ephemeralFallbackSecret: string | null = null

function getSigningSecret(): string {
  const envSecret =
    process.env.EMAIL_UNSUBSCRIBE_SECRET?.trim() ||
    process.env.AUTH_SECRET?.trim() ||
    process.env.NEXTAUTH_SECRET?.trim()

  if (envSecret) return envSecret

  if (!ephemeralFallbackSecret) {
    ephemeralFallbackSecret = crypto.randomBytes(32).toString("hex")
  }
  return ephemeralFallbackSecret
}

function getAppBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || "https://bukkakery.com").replace(/\/+$/, "")
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

export function maskEmail(email: string): string {
  const normalized = normalizeEmail(email)
  const [local, domain] = normalized.split("@")
  if (!local || !domain) return "***"
  if (local.length <= 2) {
    return `${local[0] || "*"}***@${domain}`
  }
  return `${local[0]}${"*".repeat(Math.min(5, Math.max(2, local.length - 2)))}${local[local.length - 1]}@${domain}`
}

export function getCategoryForEmailTemplate(
  template: EmailTemplate
): EmailPreferenceCategory | null {
  switch (template) {
    case "video/available":
      return "videos"
    case "performer/available":
      return "performers"
    case "product/available":
      return "products"
    case "casting/campaign-opened":
    case "casting/campaign-closed":
      return "casting"
    case "marketing/campaign":
      return "marketing"
    default:
      return null
  }
}

export function categoryToFlagKey(
  category: EmailPreferenceCategory
): keyof EmailPreferenceFlags {
  switch (category) {
    case "videos":
      return "allowVideos"
    case "performers":
      return "allowPerformers"
    case "products":
      return "allowProducts"
    case "casting":
      return "allowCasting"
    case "marketing":
      return "allowMarketing"
  }
}

interface UnsubscribeTokenPayload {
  e: string
  c: EmailPreferenceCategory | "all"
  iat: number
}

function signPayload(encodedPayload: string): string {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(encodedPayload)
    .digest("base64url")
}

export function createUnsubscribeToken(
  email: string,
  category: EmailPreferenceCategory | "all" = "all"
): string {
  const payload: UnsubscribeTokenPayload = {
    e: normalizeEmail(email),
    c: category,
    iat: Math.floor(Date.now() / 1000),
  }
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url")
  const signature = signPayload(encoded)
  return `${encoded}.${signature}`
}

export function verifyUnsubscribeToken(
  token: string | null | undefined
): { email: string; category: EmailPreferenceCategory | "all" } | null {
  if (!token || typeof token !== "string") return null
  const parts = token.trim().split(".")
  if (parts.length !== 2) return null

  const [encoded, providedSig] = parts
  if (!encoded || !providedSig) return null

  const expectedSig = signPayload(encoded)
  const providedBuf = Buffer.from(providedSig, "utf8")
  const expectedBuf = Buffer.from(expectedSig, "utf8")
  if (providedBuf.length !== expectedBuf.length) return null
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as Partial<UnsubscribeTokenPayload>

    if (
      typeof parsed.e !== "string" ||
      !parsed.e.includes("@") ||
      typeof parsed.iat !== "number"
    ) {
      return null
    }

    const nowSec = Math.floor(Date.now() / 1000)
    if (nowSec - parsed.iat > TOKEN_MAX_AGE_SECONDS || parsed.iat > nowSec + 300) {
      return null
    }

    const validCategory =
      parsed.c === "all" ||
      EMAIL_PREFERENCE_CATEGORIES.includes(parsed.c as EmailPreferenceCategory)
        ? (parsed.c as EmailPreferenceCategory | "all")
        : "all"

    return {
      email: normalizeEmail(parsed.e),
      category: validCategory,
    }
  } catch {
    return null
  }
}

export function isUserFacingEmailTemplate(template: EmailTemplate): boolean {
  if (template.startsWith("admin/")) return false
  if (template === "contact/notification") return false
  return true
}

export function buildEmailPreferencesUrl(email: string): string {
  const appUrl = getAppBaseUrl()
  const token = createUnsubscribeToken(email, "all")
  return `${appUrl}/unsubscribe?token=${encodeURIComponent(token)}`
}

export function buildEmailUnsubscribeLinks(
  email: string,
  category: EmailPreferenceCategory
): EmailUnsubscribeLinks {
  const appUrl = getAppBaseUrl()
  const token = createUnsubscribeToken(email, category)
  const encodedToken = encodeURIComponent(token)
  const oneClickApiUrl = `${appUrl}/api/email/unsubscribe?token=${encodedToken}`
  const quickUnsubscribeUrl = `${appUrl}/unsubscribe?token=${encodedToken}&action=quick`
  const preferencesUrl = `${appUrl}/unsubscribe?token=${encodedToken}`

  return {
    category,
    token,
    oneClickApiUrl,
    quickUnsubscribeUrl,
    preferencesUrl,
    headers: {
      "List-Unsubscribe": `<${oneClickApiUrl}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  }
}

function isMissingEmailPreferenceTableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false
  const err = error as { code?: string; message?: string }
  return (
    err.code === "P2021" ||
    (typeof err.message === "string" &&
      err.message.includes("EmailPreference") &&
      err.message.includes("does not exist"))
  )
}

function computeAllUnsubscribed(flags: EmailPreferenceFlags): boolean {
  return (
    !flags.allowVideos &&
    !flags.allowPerformers &&
    !flags.allowProducts &&
    !flags.allowCasting &&
    !flags.allowMarketing
  )
}

async function inferDefaultFlagsFromLegacyTables(
  email: string
): Promise<EmailPreferenceFlags> {
  const [user, subscriber] = await Promise.all([
    prisma.user.findUnique({
      where: { email },
      select: {
        notifyEmail: true,
        notifyNewContent: true,
        notifyMarketing: true,
      },
    }),
    prisma.newsletterSubscriber.findUnique({
      where: { email },
      select: { isActive: true },
    }),
  ])

  const newsletterExplicitlyInactive = subscriber !== null && !subscriber.isActive
  const userBlocksContent =
    user !== null && (!user.notifyEmail || !user.notifyNewContent)

  const allowReleases = !newsletterExplicitlyInactive && !userBlocksContent
  const allowCasting =
    !newsletterExplicitlyInactive && !(user !== null && !user.notifyEmail)
  const allowMarketing =
    !newsletterExplicitlyInactive &&
    (user !== null ? user.notifyEmail && user.notifyMarketing : true)

  return {
    allowVideos: allowReleases,
    allowPerformers: allowReleases,
    allowProducts: allowReleases,
    allowCasting,
    allowMarketing,
  }
}

export async function getEmailPreferences(email: string): Promise<EmailPreferenceState> {
  const normalized = normalizeEmail(email)

  let record: {
    allowVideos: boolean
    allowPerformers: boolean
    allowProducts: boolean
    allowCasting: boolean
    allowMarketing: boolean
    unsubscribedAllAt: Date | null
    updatedAt: Date
  } | null = null

  try {
    record = await prisma.emailPreference.findUnique({
      where: { email: normalized },
      select: {
        allowVideos: true,
        allowPerformers: true,
        allowProducts: true,
        allowCasting: true,
        allowMarketing: true,
        unsubscribedAllAt: true,
        updatedAt: true,
      },
    })
  } catch (error) {
    if (!isMissingEmailPreferenceTableError(error)) {
      throw error
    }
  }

  if (record) {
    const flags: EmailPreferenceFlags = {
      allowVideos: record.allowVideos,
      allowPerformers: record.allowPerformers,
      allowProducts: record.allowProducts,
      allowCasting: record.allowCasting,
      allowMarketing: record.allowMarketing,
    }
    return {
      email: normalized,
      maskedEmail: maskEmail(normalized),
      ...flags,
      allUnsubscribed: computeAllUnsubscribed(flags),
      unsubscribedAllAt: record.unsubscribedAllAt?.toISOString() ?? null,
      updatedAt: record.updatedAt.toISOString(),
    }
  }

  const inferred = await inferDefaultFlagsFromLegacyTables(normalized)
  return {
    email: normalized,
    maskedEmail: maskEmail(normalized),
    ...inferred,
    allUnsubscribed: computeAllUnsubscribed(inferred),
    unsubscribedAllAt: null,
    updatedAt: null,
  }
}

export async function canReceiveEmail(
  email: string,
  category: EmailPreferenceCategory
): Promise<boolean> {
  const prefs = await getEmailPreferences(email)
  return prefs[categoryToFlagKey(category)]
}

/**
 * Batch-filters a list of emails, returning the Set of normalized lowercase emails
 * allowed to receive messages in `category`.
 */
export async function filterEligibleEmails(
  emails: string[],
  category: EmailPreferenceCategory
): Promise<Set<string>> {
  const normalizedList = Array.from(
    new Set(emails.map(normalizeEmail).filter((e) => e.includes("@")))
  )
  if (normalizedList.length === 0) return new Set()

  const flagKey = categoryToFlagKey(category)
  const prefMap = new Map<string, boolean>()

  try {
    const existingPrefs = await prisma.emailPreference.findMany({
      where: { email: { in: normalizedList } },
      select: {
        email: true,
        allowVideos: true,
        allowPerformers: true,
        allowProducts: true,
        allowCasting: true,
        allowMarketing: true,
      },
    })
    for (const pref of existingPrefs) {
      prefMap.set(normalizeEmail(pref.email), pref[flagKey])
    }
  } catch (error) {
    if (!isMissingEmailPreferenceTableError(error)) {
      throw error
    }
  }

  const unresolved = normalizedList.filter((e) => !prefMap.has(e))
  if (unresolved.length > 0) {
    const [users, subscribers] = await Promise.all([
      prisma.user.findMany({
        where: { email: { in: unresolved } },
        select: {
          email: true,
          notifyEmail: true,
          notifyNewContent: true,
          notifyMarketing: true,
        },
      }),
      prisma.newsletterSubscriber.findMany({
        where: { email: { in: unresolved } },
        select: { email: true, isActive: true },
      }),
    ])

    const userByEmail = new Map(users.map((u) => [normalizeEmail(u.email), u]))
    const subByEmail = new Map(subscribers.map((s) => [normalizeEmail(s.email), s]))

    for (const email of unresolved) {
      const user = userByEmail.get(email)
      const sub = subByEmail.get(email)
      const subInactive = sub !== undefined && !sub.isActive

      let allowed = true
      if (subInactive) {
        allowed = false
      } else if (user) {
        if (!user.notifyEmail) {
          allowed = false
        } else if (
          category === "videos" ||
          category === "performers" ||
          category === "products"
        ) {
          allowed = user.notifyNewContent
        } else if (category === "marketing") {
          allowed = user.notifyMarketing
        } else if (category === "casting") {
          allowed = true
        }
      }
      prefMap.set(email, allowed)
    }
  }

  const eligible = new Set<string>()
  for (const email of normalizedList) {
    if (prefMap.get(email) !== false) {
      eligible.add(email)
    }
  }
  return eligible
}

export interface UpdateEmailPreferencesInput {
  allowVideos?: boolean
  allowPerformers?: boolean
  allowProducts?: boolean
  allowCasting?: boolean
  allowMarketing?: boolean
  unsubscribeAll?: boolean
  resubscribeAll?: boolean
  disableCategory?: EmailPreferenceCategory
}

export async function updateEmailPreferences(
  email: string,
  input: UpdateEmailPreferencesInput
): Promise<EmailPreferenceState> {
  const normalized = normalizeEmail(email)
  const current = await getEmailPreferences(normalized)

  let nextFlags: EmailPreferenceFlags = {
    allowVideos: current.allowVideos,
    allowPerformers: current.allowPerformers,
    allowProducts: current.allowProducts,
    allowCasting: current.allowCasting,
    allowMarketing: current.allowMarketing,
  }

  if (input.unsubscribeAll) {
    nextFlags = {
      allowVideos: false,
      allowPerformers: false,
      allowProducts: false,
      allowCasting: false,
      allowMarketing: false,
    }
  } else if (input.resubscribeAll) {
    nextFlags = {
      allowVideos: true,
      allowPerformers: true,
      allowProducts: true,
      allowCasting: true,
      allowMarketing: true,
    }
  } else {
    if (input.disableCategory) {
      nextFlags[categoryToFlagKey(input.disableCategory)] = false
    }
    if (typeof input.allowVideos === "boolean") nextFlags.allowVideos = input.allowVideos
    if (typeof input.allowPerformers === "boolean") nextFlags.allowPerformers = input.allowPerformers
    if (typeof input.allowProducts === "boolean") nextFlags.allowProducts = input.allowProducts
    if (typeof input.allowCasting === "boolean") nextFlags.allowCasting = input.allowCasting
    if (typeof input.allowMarketing === "boolean") nextFlags.allowMarketing = input.allowMarketing
  }

  const allUnsubscribed = computeAllUnsubscribed(nextFlags)
  const now = new Date()
  const unsubscribedAllAt = allUnsubscribed ? now : null

  let updatedAtIso = now.toISOString()

  try {
    const saved = await prisma.emailPreference.upsert({
      where: { email: normalized },
      create: {
        email: normalized,
        ...nextFlags,
        unsubscribedAllAt,
      },
      update: {
        ...nextFlags,
        unsubscribedAllAt,
      },
      select: { updatedAt: true },
    })
    updatedAtIso = saved.updatedAt.toISOString()
  } catch (error) {
    if (!isMissingEmailPreferenceTableError(error)) {
      throw error
    }
  }

  // Sync legacy NewsletterSubscriber record if present
  const anyChannelActive = !allUnsubscribed
  await prisma.newsletterSubscriber
    .updateMany({
      where: { email: { equals: normalized, mode: "insensitive" } },
      data: {
        isActive: anyChannelActive,
        unsubscribedAt: anyChannelActive ? null : now,
      },
    })
    .catch((err) => {
      console.error("[email-preferences] Failed syncing NewsletterSubscriber:", err)
    })

  // Sync User notification preferences if an account exists for this email
  const anyReleaseChannel =
    nextFlags.allowVideos || nextFlags.allowPerformers || nextFlags.allowProducts
  await prisma.user
    .updateMany({
      where: { email: { equals: normalized, mode: "insensitive" } },
      data: {
        notifyNewContent: anyReleaseChannel,
        notifyMarketing: nextFlags.allowMarketing,
      },
    })
    .catch((err) => {
      console.error("[email-preferences] Failed syncing User preferences:", err)
    })

  return {
    email: normalized,
    maskedEmail: maskEmail(normalized),
    ...nextFlags,
    allUnsubscribed,
    unsubscribedAllAt: unsubscribedAllAt?.toISOString() ?? null,
    updatedAt: updatedAtIso,
  }
}

export async function syncPreferencesFromUserSettings(
  email: string,
  settings: {
    notifyEmail?: boolean
    notifyNewContent?: boolean
    notifyMarketing?: boolean
  }
): Promise<void> {
  const normalized = normalizeEmail(email)
  if (!normalized.includes("@")) return

  const current = await getEmailPreferences(normalized)
  const nextFlags: EmailPreferenceFlags = {
    allowVideos: current.allowVideos,
    allowPerformers: current.allowPerformers,
    allowProducts: current.allowProducts,
    allowCasting: current.allowCasting,
    allowMarketing: current.allowMarketing,
  }

  if (settings.notifyEmail === false) {
    nextFlags.allowVideos = false
    nextFlags.allowPerformers = false
    nextFlags.allowProducts = false
    nextFlags.allowCasting = false
    nextFlags.allowMarketing = false
  } else {
    if (typeof settings.notifyNewContent === "boolean") {
      nextFlags.allowVideos = settings.notifyNewContent
      nextFlags.allowPerformers = settings.notifyNewContent
      nextFlags.allowProducts = settings.notifyNewContent
    }
    if (typeof settings.notifyMarketing === "boolean") {
      nextFlags.allowMarketing = settings.notifyMarketing
    }
  }

  const allUnsubscribed = computeAllUnsubscribed(nextFlags)
  const now = new Date()

  try {
    await prisma.emailPreference.upsert({
      where: { email: normalized },
      create: {
        email: normalized,
        ...nextFlags,
        unsubscribedAllAt: allUnsubscribed ? now : null,
      },
      update: {
        ...nextFlags,
        unsubscribedAllAt: allUnsubscribed ? now : null,
      },
    })
  } catch (error) {
    if (!isMissingEmailPreferenceTableError(error)) {
      console.error("[email-preferences] Failed syncing from user settings:", error)
    }
  }
}

export async function syncPreferencesFromNewsletterSubscribe(
  email: string,
  source?: string
): Promise<void> {
  const normalized = normalizeEmail(email)
  if (!normalized.includes("@")) return

  const isCastingOnly = source === "casting"

  try {
    await prisma.emailPreference.upsert({
      where: { email: normalized },
      create: {
        email: normalized,
        allowVideos: true,
        allowPerformers: true,
        allowProducts: true,
        allowCasting: true,
        allowMarketing: true,
        unsubscribedAllAt: null,
      },
      update: isCastingOnly
        ? {
            allowCasting: true,
            unsubscribedAllAt: null,
          }
        : {
            allowVideos: true,
            allowPerformers: true,
            allowProducts: true,
            allowCasting: true,
            allowMarketing: true,
            unsubscribedAllAt: null,
          },
    })
  } catch (error) {
    if (!isMissingEmailPreferenceTableError(error)) {
      console.error("[email-preferences] Failed syncing from newsletter subscribe:", error)
    }
  }
}
