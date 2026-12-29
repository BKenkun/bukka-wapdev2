import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import {
  generatePortalInviteToken,
  hashPortalToken,
  type PortalAccountType,
} from "@/lib/creator-auth"

export const CREATOR_PENDING_EMAIL_CHANGES_KEY = "creator_pending_email_changes"
export const EMAIL_CHANGE_TOKEN_TTL_MS = 60 * 60 * 1000 // 1 hora

export interface PendingCreatorEmailChange {
  tokenHash: string
  accountType: PortalAccountType
  accountId: string
  oldEmail: string
  newEmail: string
  createdAt: string
  expiresAt: string
}

function accountKey(accountType: PortalAccountType, accountId: string): string {
  return `${accountType}:${accountId}`
}

async function readPendingMap(): Promise<Record<string, PendingCreatorEmailChange>> {
  const row = await prisma.siteSettings.findUnique({
    where: { key: CREATOR_PENDING_EMAIL_CHANGES_KEY },
    select: { value: true },
  })
  if (!row?.value || typeof row.value !== "object") {
    return {}
  }

  const nowMs = Date.now()
  const raw = row.value as Record<string, unknown>
  const clean: Record<string, PendingCreatorEmailChange> = {}
  for (const [k, v] of Object.entries(raw)) {
    if (!v || typeof v !== "object") continue
    const item = v as Partial<PendingCreatorEmailChange>
    if (
      typeof item.tokenHash === "string" &&
      (item.accountType === "performer" || item.accountType === "partner") &&
      typeof item.accountId === "string" &&
      typeof item.oldEmail === "string" &&
      typeof item.newEmail === "string" &&
      typeof item.expiresAt === "string"
    ) {
      const expMs = new Date(item.expiresAt).getTime()
      if (Number.isFinite(expMs) && expMs > nowMs) {
        clean[k] = {
          tokenHash: item.tokenHash,
          accountType: item.accountType,
          accountId: item.accountId,
          oldEmail: item.oldEmail,
          newEmail: item.newEmail,
          createdAt: typeof item.createdAt === "string" ? item.createdAt : new Date().toISOString(),
          expiresAt: item.expiresAt,
        }
      }
    }
  }
  return clean
}

async function writePendingMap(
  map: Record<string, PendingCreatorEmailChange>
): Promise<void> {
  await prisma.siteSettings.upsert({
    where: { key: CREATOR_PENDING_EMAIL_CHANGES_KEY },
    create: {
      key: CREATOR_PENDING_EMAIL_CHANGES_KEY,
      value: map as unknown as object,
    },
    update: {
      value: map as unknown as object,
    },
  })
}

/**
 * Checks whether an email address is already assigned to another performer or partner portal account.
 */
export async function isPortalEmailTaken(params: {
  email: string
  excludeAccountType?: PortalAccountType
  excludeAccountId?: string
}): Promise<boolean> {
  await ensureDbSchemaSynced()
  const normalized = params.email.trim().toLowerCase()

  const [performerConflict, partnerConflict] = await Promise.all([
    prisma.performer.findFirst({
      where: {
        portalEmail: { equals: normalized, mode: "insensitive" },
        ...(params.excludeAccountType === "performer" && params.excludeAccountId
          ? { id: { not: params.excludeAccountId } }
          : {}),
      },
      select: { id: true },
    }),
    prisma.affiliateAccount.findFirst({
      where: {
        portalEmail: { equals: normalized, mode: "insensitive" },
        ...(params.excludeAccountType === "partner" && params.excludeAccountId
          ? { id: { not: params.excludeAccountId } }
          : {}),
      },
      select: { id: true },
    }),
  ])

  return Boolean(performerConflict || partnerConflict)
}

export async function getPendingEmailChangeForAccount(
  accountType: PortalAccountType,
  accountId: string
): Promise<{ newEmail: string; expiresAt: string } | null> {
  const map = await readPendingMap()
  const entry = map[accountKey(accountType, accountId)]
  if (!entry) return null
  return { newEmail: entry.newEmail, expiresAt: entry.expiresAt }
}

export async function createPendingEmailChange(params: {
  accountType: PortalAccountType
  accountId: string
  oldEmail: string
  newEmail: string
}): Promise<{ rawToken: string; expiresAt: Date }> {
  const { rawToken, tokenHash } = generatePortalInviteToken()
  const now = new Date()
  const expiresAt = new Date(now.getTime() + EMAIL_CHANGE_TOKEN_TTL_MS)

  const map = await readPendingMap()
  const key = accountKey(params.accountType, params.accountId)
  map[key] = {
    tokenHash,
    accountType: params.accountType,
    accountId: params.accountId,
    oldEmail: params.oldEmail.trim().toLowerCase(),
    newEmail: params.newEmail.trim().toLowerCase(),
    createdAt: now.toISOString(),
    expiresAt: expiresAt.toISOString(),
  }
  await writePendingMap(map)

  return { rawToken, expiresAt }
}

export async function cancelPendingEmailChange(
  accountType: PortalAccountType,
  accountId: string
): Promise<boolean> {
  const map = await readPendingMap()
  const key = accountKey(accountType, accountId)
  if (!(key in map)) return false
  delete map[key]
  await writePendingMap(map)
  return true
}

export async function findPendingEmailChangeByToken(
  rawToken: string
): Promise<PendingCreatorEmailChange | null> {
  const trimmed = rawToken.trim()
  if (trimmed.length < 16) return null
  const tokenHash = hashPortalToken(trimmed)
  const map = await readPendingMap()
  for (const entry of Object.values(map)) {
    if (entry.tokenHash === tokenHash) {
      return entry
    }
  }
  return null
}

export async function consumePendingEmailChangeByToken(
  rawToken: string
): Promise<PendingCreatorEmailChange | null> {
  const trimmed = rawToken.trim()
  if (trimmed.length < 16) return null
  const tokenHash = hashPortalToken(trimmed)
  const map = await readPendingMap()
  for (const [key, entry] of Object.entries(map)) {
    if (entry.tokenHash === tokenHash) {
      delete map[key]
      await writePendingMap(map)
      return entry
    }
  }
  return null
}
