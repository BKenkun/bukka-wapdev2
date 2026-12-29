import crypto from "node:crypto"
import { prisma } from "@/lib/prisma"
import type { Prisma } from "@prisma/client"

export type PollSourceType = "blog" | "campaign"
export type PollAccessMode = "public" | "authenticated"
export type PollVoteChannel = "web" | "email"

export interface EditorialPollOption {
  id: string
  label: string
}

export interface EditorialPollRecord {
  id: string
  sourceType: PollSourceType
  sourceId: string
  question: string
  description: string
  options: EditorialPollOption[]
  accessMode: PollAccessMode
  multipleChoice: boolean
  isActive: boolean
  closesAt: string | null
  createdAt: string
  updatedAt: string
}

export interface EditorialPollInput {
  question: string
  description?: string
  options: Array<{ id?: string; label: string }>
  accessMode?: PollAccessMode
  multipleChoice?: boolean
  isActive?: boolean
  closesAt?: string | null
}

interface StoredVoteEntry {
  optionIds: string[]
  channel: PollVoteChannel
  votedAt: string
}

type StoredVoteMap = Record<string, StoredVoteEntry>

export interface PollOptionStat {
  id: string
  label: string
  votes: number
  percentage: number
}

export interface PollPublicState {
  id: string
  sourceType: PollSourceType
  sourceId: string
  question: string
  description: string
  accessMode: PollAccessMode
  multipleChoice: boolean
  isActive: boolean
  isClosed: boolean
  closesAt: string | null
  totalVotes: number
  webVotes: number
  emailVotes: number
  options: PollOptionStat[]
  viewerVotedOptionIds: string[]
}

const POLLS_SETTINGS_KEY = "editorial_polls"
const POLL_VOTES_KEY_PREFIX = "editorial_poll_votes:"

function getPollSigningSecret(): string {
  return (
    process.env.EMAIL_UNSUBSCRIBE_SECRET ||
    process.env.AUTH_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    "bukkakery-poll-fallback-secret-change-me"
  )
}

function hmacHex(payload: string): string {
  return crypto
    .createHmac("sha256", getPollSigningSecret())
    .update(payload)
    .digest("hex")
    .slice(0, 32)
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

export function createSignedAnonVoterToken(): string {
  const rawId = crypto.randomBytes(12).toString("hex")
  const sig = hmacHex(`anon:${rawId}`).slice(0, 16)
  return `${rawId}.${sig}`
}

export function verifyAnonVoterToken(token: string | null | undefined): string | null {
  if (!token || typeof token !== "string") return null
  const parts = token.split(".")
  if (parts.length !== 2) return null
  const [rawId, sig] = parts
  if (!/^[a-f0-9]{24}$/.test(rawId) || !/^[a-f0-9]{16}$/.test(sig)) return null
  const expected = hmacHex(`anon:${rawId}`).slice(0, 16)
  if (!safeEqual(sig, expected)) return null
  return `anon:${rawId}`
}

export function hashEmailVoterKey(email: string): string {
  const normalized = email.trim().toLowerCase()
  const hash = crypto
    .createHmac("sha256", getPollSigningSecret())
    .update(`email-voter:${normalized}`)
    .digest("hex")
    .slice(0, 24)
  return `email:${hash}`
}

export function signEmailPollVoteToken(params: {
  pollId: string
  optionId: string
  email: string
}): string {
  const normalizedEmail = params.email.trim().toLowerCase()
  const payloadJson = JSON.stringify({
    p: params.pollId,
    o: params.optionId,
    e: normalizedEmail,
  })
  const encoded = Buffer.from(payloadJson, "utf8").toString("base64url")
  const sig = hmacHex(`email-vote:${encoded}`)
  return `${encoded}.${sig}`
}

export function verifyEmailPollVoteToken(
  token: string | null | undefined
): { pollId: string; optionId: string; email: string } | null {
  if (!token || typeof token !== "string") return null
  const parts = token.split(".")
  if (parts.length !== 2) return null
  const [encoded, sig] = parts
  if (!encoded || !sig) return null
  const expected = hmacHex(`email-vote:${encoded}`)
  if (!safeEqual(sig, expected)) return null
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as {
      p?: unknown
      o?: unknown
      e?: unknown
    }
    if (
      typeof parsed.p !== "string" ||
      typeof parsed.o !== "string" ||
      typeof parsed.e !== "string" ||
      !parsed.p ||
      !parsed.o ||
      !parsed.e.includes("@")
    ) {
      return null
    }
    return { pollId: parsed.p, optionId: parsed.o, email: parsed.e }
  } catch {
    return null
  }
}

export function isPollClosed(poll: EditorialPollRecord, nowMs = Date.now()): boolean {
  if (!poll.isActive) return true
  if (poll.closesAt) {
    const closeMs = new Date(poll.closesAt).getTime()
    if (!Number.isNaN(closeMs) && closeMs <= nowMs) {
      return true
    }
  }
  return false
}

function normalizePollRecord(raw: unknown): EditorialPollRecord | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  if (typeof r.id !== "string" || !r.id) return null
  if (r.sourceType !== "blog" && r.sourceType !== "campaign") return null
  if (typeof r.sourceId !== "string" || !r.sourceId) return null
  if (typeof r.question !== "string" || !r.question.trim()) return null

  const rawOptions = Array.isArray(r.options) ? r.options : []
  const options: EditorialPollOption[] = []
  for (const item of rawOptions) {
    if (!item || typeof item !== "object") continue
    const o = item as Record<string, unknown>
    if (typeof o.id !== "string" || !o.id) continue
    if (typeof o.label !== "string" || !o.label.trim()) continue
    options.push({ id: o.id, label: o.label.trim().slice(0, 100) })
  }
  if (options.length < 2) return null

  const accessMode: PollAccessMode =
    r.accessMode === "authenticated" ? "authenticated" : "public"

  let closesAt: string | null = null
  if (typeof r.closesAt === "string" && r.closesAt.trim()) {
    const ms = new Date(r.closesAt).getTime()
    if (!Number.isNaN(ms)) closesAt = new Date(ms).toISOString()
  }

  return {
    id: r.id,
    sourceType: r.sourceType,
    sourceId: r.sourceId,
    question: r.question.trim().slice(0, 200),
    description: typeof r.description === "string" ? r.description.trim().slice(0, 300) : "",
    options: options.slice(0, 6),
    accessMode,
    multipleChoice: r.multipleChoice === true,
    isActive: r.isActive !== false,
    closesAt,
    createdAt: typeof r.createdAt === "string" ? r.createdAt : new Date().toISOString(),
    updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : new Date().toISOString(),
  }
}

export async function listEditorialPolls(): Promise<EditorialPollRecord[]> {
  const row = await prisma.siteSettings.findUnique({
    where: { key: POLLS_SETTINGS_KEY },
    select: { value: true },
  })
  const rawList = Array.isArray(row?.value) ? row.value : []
  return rawList
    .map(normalizePollRecord)
    .filter((p): p is EditorialPollRecord => p !== null)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
}

async function saveEditorialPolls(polls: EditorialPollRecord[]): Promise<void> {
  await prisma.siteSettings.upsert({
    where: { key: POLLS_SETTINGS_KEY },
    create: {
      key: POLLS_SETTINGS_KEY,
      value: polls as unknown as Prisma.InputJsonValue,
    },
    update: {
      value: polls as unknown as Prisma.InputJsonValue,
    },
  })
}

export async function getEditorialPollById(id: string): Promise<EditorialPollRecord | null> {
  const all = await listEditorialPolls()
  return all.find((p) => p.id === id) ?? null
}

export async function getEditorialPollBySource(
  sourceType: PollSourceType,
  sourceId: string
): Promise<EditorialPollRecord | null> {
  const all = await listEditorialPolls()
  return all.find((p) => p.sourceType === sourceType && p.sourceId === sourceId) ?? null
}

function sanitizePollOptions(
  inputOptions: Array<{ id?: string; label: string }>
): EditorialPollOption[] {
  const cleaned: EditorialPollOption[] = []
  const usedIds = new Set<string>()
  for (const item of inputOptions) {
    const label = (item?.label || "").trim().slice(0, 100)
    if (!label) continue
    let id =
      typeof item.id === "string" && /^[a-zA-Z0-9_-]{3,40}$/.test(item.id)
        ? item.id
        : `opt_${crypto.randomBytes(4).toString("hex")}`
    while (usedIds.has(id)) {
      id = `opt_${crypto.randomBytes(4).toString("hex")}`
    }
    usedIds.add(id)
    cleaned.push({ id, label })
    if (cleaned.length >= 6) break
  }
  return cleaned
}

export function validatePollInput(input: EditorialPollInput): {
  ok: true
  question: string
  description: string
  options: EditorialPollOption[]
  accessMode: PollAccessMode
  multipleChoice: boolean
  isActive: boolean
  closesAt: string | null
} | { ok: false; error: string } {
  const question = (input.question || "").trim()
  if (question.length < 3 || question.length > 200) {
    return { ok: false, error: "La pregunta de la encuesta debe tener entre 3 y 200 caracteres" }
  }
  const options = sanitizePollOptions(Array.isArray(input.options) ? input.options : [])
  if (options.length < 2 || options.length > 6) {
    return { ok: false, error: "La encuesta debe tener entre 2 y 6 opciones válidas" }
  }
  let closesAt: string | null = null
  if (input.closesAt && input.closesAt.trim()) {
    const ms = new Date(input.closesAt).getTime()
    if (Number.isNaN(ms)) {
      return { ok: false, error: "Fecha de cierre de la encuesta inválida" }
    }
    closesAt = new Date(ms).toISOString()
  }

  return {
    ok: true,
    question,
    description: (input.description || "").trim().slice(0, 300),
    options,
    accessMode: input.accessMode === "authenticated" ? "authenticated" : "public",
    multipleChoice: input.multipleChoice === true,
    isActive: input.isActive !== false,
    closesAt,
  }
}

export async function upsertEditorialPollForSource(
  sourceType: PollSourceType,
  sourceId: string,
  input: EditorialPollInput
): Promise<EditorialPollRecord> {
  const validated = validatePollInput(input)
  if (!validated.ok) {
    throw new Error(validated.error)
  }

  const all = await listEditorialPolls()
  const idx = all.findIndex((p) => p.sourceType === sourceType && p.sourceId === sourceId)
  const now = new Date().toISOString()

  if (idx >= 0) {
    const existing = all[idx]
    const updated: EditorialPollRecord = {
      ...existing,
      question: validated.question,
      description: validated.description,
      options: validated.options,
      accessMode: validated.accessMode,
      multipleChoice: validated.multipleChoice,
      isActive: validated.isActive,
      closesAt: validated.closesAt,
      updatedAt: now,
    }
    all[idx] = updated
    await saveEditorialPolls(all)
    return updated
  }

  const created: EditorialPollRecord = {
    id: `poll_${crypto.randomBytes(6).toString("hex")}`,
    sourceType,
    sourceId,
    question: validated.question,
    description: validated.description,
    options: validated.options,
    accessMode: validated.accessMode,
    multipleChoice: validated.multipleChoice,
    isActive: validated.isActive,
    closesAt: validated.closesAt,
    createdAt: now,
    updatedAt: now,
  }
  await saveEditorialPolls([created, ...all])
  return created
}

export async function deleteEditorialPollForSource(
  sourceType: PollSourceType,
  sourceId: string
): Promise<boolean> {
  const all = await listEditorialPolls()
  const target = all.find((p) => p.sourceType === sourceType && p.sourceId === sourceId)
  if (!target) return false
  await saveEditorialPolls(all.filter((p) => p.id !== target.id))
  await prisma.siteSettings
    .deleteMany({ where: { key: `${POLL_VOTES_KEY_PREFIX}${target.id}` } })
    .catch(() => undefined)
  return true
}

async function readVoteMap(pollId: string): Promise<StoredVoteMap> {
  const row = await prisma.siteSettings.findUnique({
    where: { key: `${POLL_VOTES_KEY_PREFIX}${pollId}` },
    select: { value: true },
  })
  if (!row?.value || typeof row.value !== "object" || Array.isArray(row.value)) {
    return {}
  }
  const raw = row.value as Record<string, unknown>
  const map: StoredVoteMap = {}
  for (const [k, v] of Object.entries(raw)) {
    if (!v || typeof v !== "object") continue
    const entry = v as Record<string, unknown>
    const optionIds = Array.isArray(entry.optionIds)
      ? entry.optionIds.filter((id): id is string => typeof id === "string" && id.length > 0)
      : []
    if (optionIds.length === 0) continue
    map[k] = {
      optionIds,
      channel: entry.channel === "email" ? "email" : "web",
      votedAt: typeof entry.votedAt === "string" ? entry.votedAt : new Date().toISOString(),
    }
  }
  return map
}

async function saveVoteMap(pollId: string, map: StoredVoteMap): Promise<void> {
  const key = `${POLL_VOTES_KEY_PREFIX}${pollId}`
  await prisma.siteSettings.upsert({
    where: { key },
    create: {
      key,
      value: map as unknown as Prisma.InputJsonValue,
    },
    update: {
      value: map as unknown as Prisma.InputJsonValue,
    },
  })
}

export function buildPollPublicState(
  poll: EditorialPollRecord,
  voteMap: StoredVoteMap,
  viewerKeys: string[] = []
): PollPublicState {
  const validOptionIds = new Set(poll.options.map((o) => o.id))
  const optionCounts = new Map<string, number>()
  for (const o of poll.options) {
    optionCounts.set(o.id, 0)
  }

  let totalVoters = 0
  let totalOptionSelections = 0
  let webVotes = 0
  let emailVotes = 0

  for (const entry of Object.values(voteMap)) {
    const validSelected = entry.optionIds.filter((id) => validOptionIds.has(id))
    if (validSelected.length === 0) continue
    totalVoters++
    if (entry.channel === "email") emailVotes++
    else webVotes++
    for (const id of validSelected) {
      optionCounts.set(id, (optionCounts.get(id) ?? 0) + 1)
      totalOptionSelections++
    }
  }

  const denom = poll.multipleChoice ? Math.max(1, totalVoters) : Math.max(1, totalOptionSelections)

  let viewerVotedOptionIds: string[] = []
  for (const key of viewerKeys) {
    const match = voteMap[key]
    if (match && match.optionIds.length > 0) {
      viewerVotedOptionIds = match.optionIds.filter((id) => validOptionIds.has(id))
      if (viewerVotedOptionIds.length > 0) break
    }
  }

  return {
    id: poll.id,
    sourceType: poll.sourceType,
    sourceId: poll.sourceId,
    question: poll.question,
    description: poll.description,
    accessMode: poll.accessMode,
    multipleChoice: poll.multipleChoice,
    isActive: poll.isActive,
    isClosed: isPollClosed(poll),
    closesAt: poll.closesAt,
    totalVotes: totalVoters,
    webVotes,
    emailVotes,
    options: poll.options.map((o) => {
      const votes = optionCounts.get(o.id) ?? 0
      const percentage = totalVoters > 0 ? Math.round((votes / denom) * 100) : 0
      return {
        id: o.id,
        label: o.label,
        votes,
        percentage: Math.min(100, Math.max(0, percentage)),
      }
    }),
    viewerVotedOptionIds,
  }
}

export async function getPollPublicState(
  poll: EditorialPollRecord,
  viewerKeys: string[] = []
): Promise<PollPublicState> {
  const voteMap = await readVoteMap(poll.id)
  return buildPollPublicState(poll, voteMap, viewerKeys)
}

export async function getPollPublicStateById(
  pollId: string,
  viewerKeys: string[] = []
): Promise<PollPublicState | null> {
  const poll = await getEditorialPollById(pollId)
  if (!poll) return null
  return getPollPublicState(poll, viewerKeys)
}

export async function recordPollVote(params: {
  poll: EditorialPollRecord
  voterKey: string
  optionIds: string[]
  channel: PollVoteChannel
}): Promise<PollPublicState> {
  if (isPollClosed(params.poll)) {
    throw new Error("POLL_CLOSED")
  }

  const validOptionIds = new Set(params.poll.options.map((o) => o.id))
  const uniqueRequested = Array.from(
    new Set(params.optionIds.filter((id) => validOptionIds.has(id)))
  )
  if (uniqueRequested.length === 0) {
    throw new Error("INVALID_OPTION")
  }
  const finalOptionIds = params.poll.multipleChoice
    ? uniqueRequested
    : [uniqueRequested[0]]

  const voteMap = await readVoteMap(params.poll.id)
  voteMap[params.voterKey] = {
    optionIds: finalOptionIds,
    channel: params.channel,
    votedAt: new Date().toISOString(),
  }
  await saveVoteMap(params.poll.id, voteMap)

  return buildPollPublicState(params.poll, voteMap, [params.voterKey])
}

export async function listNewsPollsForAdmin(): Promise<
  Array<{
    poll: EditorialPollRecord
    postId: string
    postTitle: string
    postSlug: string
    postStatus: string
    totalVotes: number
  }>
> {
  const all = await listEditorialPolls()
  const blogPolls = all.filter((p) => p.sourceType === "blog")
  if (blogPolls.length === 0) return []

  const postIds = blogPolls.map((p) => p.sourceId)
  const posts = await prisma.blogPost.findMany({
    where: { id: { in: postIds } },
    select: { id: true, title: true, slug: true, status: true },
  })
  const postMap = new Map(posts.map((p) => [p.id, p]))

  const results = await Promise.all(
    blogPolls.map(async (poll) => {
      const post = postMap.get(poll.sourceId)
      if (!post) return null
      const state = await getPollPublicState(poll)
      return {
        poll,
        postId: post.id,
        postTitle: post.title,
        postSlug: post.slug,
        postStatus: post.status,
        totalVotes: state.totalVotes,
      }
    })
  )

  return results.filter(
    (item): item is NonNullable<typeof item> => item !== null
  )
}
