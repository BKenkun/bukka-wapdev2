/**
 * Bukkakery Community Badge System
 * Central source of truth for status badges, continuous-tenure badges (with 7-day grace period),
 * and serious Bukkake & Glory Hole community identity badges.
 */

export type PrimaryBadgeKind =
  | "VERIFIED_ACTRESS"
  | "MODERATOR"
  | "FOUNDER"
  | "DIAMOND_ICON"
  | "PLATINUM_VIP"
  | "GOLD_LOYAL"
  | "SILVER_CLUB"

export type RelationshipStatusKey = "SINGLE" | "IN_RELATIONSHIP" | "MARRIED"

export const RELATIONSHIP_STATUS_OPTIONS = [
  {
    key: "SINGLE" as const,
    label: "Single",
    shortLabel: "SINGLE",
    description: "Solo member exploring the community",
  },
  {
    key: "IN_RELATIONSHIP" as const,
    label: "In a Relationship",
    shortLabel: "TAKEN",
    description: "In a relationship or partnered",
  },
  {
    key: "MARRIED" as const,
    label: "Married",
    shortLabel: "MARRIED",
    description: "Married member",
  },
] as const

export const COMMUNITY_ROLE_OPTIONS = [
  {
    key: "BUKKAKE_LOVER" as const,
    label: "Bukkake Lover",
    badgeLabel: "BUKKAKE LOVER",
    description: "Dedicated fan of classic bukkake productions",
  },
  {
    key: "GOKKUN" as const,
    label: "Gokkun",
    badgeLabel: "GOKKUN",
    description: "Connoisseur of gokkun and swallowing scenes",
  },
  {
    key: "CUM_COCKTAIL" as const,
    label: "Cum Cocktail",
    badgeLabel: "CUM COCKTAIL",
    description: "Glass, pouring and cum cocktail specialist",
  },
  {
    key: "GLORYHOLE" as const,
    label: "Gloryhole",
    badgeLabel: "GLORYHOLE",
    description: "Anonymous glory hole enthusiast",
  },
  {
    key: "BEHIND_THE_WALL" as const,
    label: "Behind The Wall",
    badgeLabel: "BEHIND THE WALL",
    description: "Participant perspective behind the glory hole wall",
  },
  {
    key: "FACIAL" as const,
    label: "Facial",
    badgeLabel: "FACIAL",
    description: "Heavy facial and close-up finish devotee",
  },
  {
    key: "GLAZED" as const,
    label: "Glazed",
    badgeLabel: "GLAZED",
    description: "Full-coverage bukkake finishes",
  },
  {
    key: "GROUP_SESSION" as const,
    label: "Group Session",
    badgeLabel: "GROUP SESSION",
    description: "Circle and multi-partner bukkake scenes",
  },
  {
    key: "CENTER_STAGE" as const,
    label: "Center Stage",
    badgeLabel: "CENTER STAGE",
    description: "Receiver / center of the circle perspective",
  },
  {
    key: "DEEPTHROAT" as const,
    label: "Deepthroat",
    badgeLabel: "DEEPTHROAT",
    description: "Oral and throat-focused scenes",
  },
  {
    key: "VOYEUR" as const,
    label: "Voyeur",
    badgeLabel: "VOYEUR",
    description: "Watcher and behind-the-scenes observer",
  },
  {
    key: "COLLECTOR" as const,
    label: "Collector",
    badgeLabel: "COLLECTOR",
    description: "4K archive and full-catalog member",
  },
] as const

export type CommunityRoleKey = (typeof COMMUNITY_ROLE_OPTIONS)[number]["key"]

export const COMMUNITY_ROLE_KEYS: readonly CommunityRoleKey[] =
  COMMUNITY_ROLE_OPTIONS.map((r) => r.key)

export const RELATIONSHIP_STATUS_KEYS: readonly RelationshipStatusKey[] =
  RELATIONSHIP_STATUS_OPTIONS.map((s) => s.key)

export interface TenureTierDefinition {
  kind: "SILVER_CLUB" | "GOLD_LOYAL" | "PLATINUM_VIP" | "DIAMOND_ICON"
  label: string
  minMonths: number
  description: string
}

/**
 * Bukkakery loyalty tiers aligned with the site's membership DNA.
 * Ordered ascending by continuous active membership duration (7-day billing grace period).
 */
export const TENURE_TIERS: readonly TenureTierDefinition[] = [
  {
    kind: "SILVER_CLUB",
    label: "SILVER CLUB",
    minMonths: 3,
    description: "3+ months of continuous active membership",
  },
  {
    kind: "GOLD_LOYAL",
    label: "GOLD LOYAL",
    minMonths: 6,
    description: "6+ months of continuous active membership",
  },
  {
    kind: "PLATINUM_VIP",
    label: "PLATINUM VIP",
    minMonths: 12,
    description: "12+ months of continuous active membership",
  },
  {
    kind: "DIAMOND_ICON",
    label: "DIAMOND ICON",
    minMonths: 24,
    description: "24+ months of continuous active membership",
  },
] as const

export const TENURE_GRACE_PERIOD_DAYS = 7
const DAY_MS = 24 * 60 * 60 * 1000
const AVG_MONTH_MS = 30.4375 * DAY_MS

export interface SubscriptionPeriodInput {
  startDate: Date | string
  endDate?: Date | string | null
  amount?: number | string | { toNumber(): number } | null
}

export interface TenureProgress {
  activeMonths: number
  currentTier: TenureTierDefinition | null
  nextTier: TenureTierDefinition | null
  monthsRemaining: number
  progressPercent: number
}

export interface ResolvedPrimaryBadge {
  kind: PrimaryBadgeKind
  label: string
  tooltip: string
}

export interface ResolvedCustomBadge {
  label: string
  tooltip: string
  statusKey: RelationshipStatusKey | null
  roleKey: CommunityRoleKey | null
}

export interface ResolvedUserBadges {
  primary: ResolvedPrimaryBadge | null
  custom: ResolvedCustomBadge | null
}

export interface BadgeResolverInput {
  isPerformer?: boolean | null
  isAdmin?: boolean | null
  isModerator?: boolean | null
  isFounder?: boolean | null
  relationshipStatus?: string | null
  communityRole?: string | null
  subscriptionStart?: Date | string | null
  subscriptionEnd?: Date | string | null
  tenureBonusMonths?: number | null
  subscriptionPlan?: {
    slug?: string | null
    name?: string | null
    level?: number | null
    isFree?: boolean | null
  } | null
  subscriptionHistory?: SubscriptionPeriodInput[] | null
}

export interface CommunityAuthor {
  id: string
  name: string
  username?: string | null
  isPerformer: boolean
  isFounder: boolean
  isModerator: boolean
  isVerified: boolean
  performerSlug: string | null
  totalComments: number
  badges: ResolvedUserBadges
}

function toTimestamp(value: Date | string | null | undefined): number | null {
  if (!value) return null
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime()
  return Number.isNaN(ms) ? null : ms
}

function toNumericAmount(
  amount: number | string | { toNumber(): number } | null | undefined
): number {
  if (amount == null) return 0
  if (typeof amount === "number") return amount
  if (typeof amount === "string") return Number(amount) || 0
  if (typeof amount === "object" && "toNumber" in amount) {
    return amount.toNumber()
  }
  return 0
}

export function isValidCommunityRole(value: unknown): value is CommunityRoleKey {
  return (
    typeof value === "string" &&
    (COMMUNITY_ROLE_KEYS as readonly string[]).includes(value)
  )
}

export function isValidRelationshipStatus(
  value: unknown
): value is RelationshipStatusKey {
  return (
    typeof value === "string" &&
    (RELATIONSHIP_STATUS_KEYS as readonly string[]).includes(value)
  )
}

export function hasActivePaidSubscription(
  user: Pick<
    BadgeResolverInput,
    "subscriptionPlan" | "subscriptionEnd"
  >,
  now: Date = new Date()
): boolean {
  const plan = user.subscriptionPlan
  if (!plan) return false
  if (plan.isFree) return false
  if (typeof plan.level === "number" && plan.level < 2) return false
  const endMs = toTimestamp(user.subscriptionEnd)
  if (endMs !== null && endMs <= now.getTime()) return false
  return true
}

/**
 * Active paid subscribers (plus verified actresses, moderators, and admins)
 * can configure or change their custom community identity badge.
 * Expired members keep their previously saved badge visible until they renew.
 */
export function canCustomizeCommunityBadge(
  user: Pick<
    BadgeResolverInput,
    "isAdmin" | "isModerator" | "isPerformer" | "subscriptionPlan" | "subscriptionEnd"
  >,
  now: Date = new Date()
): boolean {
  if (user.isAdmin || user.isModerator || user.isPerformer) return true
  return hasActivePaidSubscription(user, now)
}

/**
 * Calculates continuous paid membership duration in months, honoring a 7-day grace window
 * for billing hiccups (expired card, insufficient funds, etc.).
 */
export function calculateTenureProgress(
  input: Pick<
    BadgeResolverInput,
    | "subscriptionStart"
    | "subscriptionEnd"
    | "subscriptionPlan"
    | "subscriptionHistory"
    | "tenureBonusMonths"
  >,
  now: Date = new Date()
): TenureProgress {
  const nowMs = now.getTime()
  const graceMs = TENURE_GRACE_PERIOD_DAYS * DAY_MS
  const intervals: Array<{ start: number; end: number }> = []

  if (Array.isArray(input.subscriptionHistory)) {
    for (const item of input.subscriptionHistory) {
      const amount = toNumericAmount(item.amount)
      if (amount <= 0) continue
      const start = toTimestamp(item.startDate)
      if (start === null || start > nowMs) continue
      const rawEnd = toTimestamp(item.endDate)
      const end = rawEnd !== null ? Math.min(rawEnd, nowMs) : nowMs
      if (end > start) {
        intervals.push({ start, end })
      }
    }
  }

  const isPaidPlan =
    input.subscriptionPlan &&
    !input.subscriptionPlan.isFree &&
    (input.subscriptionPlan.level == null || input.subscriptionPlan.level >= 2)

  if (isPaidPlan) {
    const start = toTimestamp(input.subscriptionStart)
    const rawEnd = toTimestamp(input.subscriptionEnd)
    if (start !== null && start <= nowMs) {
      const end = rawEnd !== null ? Math.min(rawEnd, nowMs) : nowMs
      if (end > start) {
        intervals.push({ start, end })
      }
    }
  }

  let streakMonths = 0

  if (intervals.length > 0) {
    intervals.sort((a, b) => a.start - b.start)

    // Merge overlapping or <= 7-day-gap intervals into continuous streaks
    const merged: Array<{ start: number; end: number }> = []
    for (const current of intervals) {
      const last = merged[merged.length - 1]
      if (!last) {
        merged.push({ ...current })
      } else if (current.start <= last.end + graceMs) {
        last.end = Math.max(last.end, current.end)
      } else {
        merged.push({ ...current })
      }
    }

    const latestStreak = merged[merged.length - 1]
    // Streak stays active as long as the user is currently active or inside the 7-day grace period
    if (latestStreak && nowMs - latestStreak.end <= graceMs) {
      const spanMs = Math.max(0, latestStreak.end - latestStreak.start)
      streakMonths = Math.floor(spanMs / AVG_MONTH_MS)
    }
  }

  const bonusMonths = Math.max(0, Number(input.tenureBonusMonths || 0))
  const activeMonths = streakMonths + bonusMonths

  let currentTier: TenureTierDefinition | null = null
  let nextTier: TenureTierDefinition | null = TENURE_TIERS[0]

  for (let i = 0; i < TENURE_TIERS.length; i++) {
    const tier = TENURE_TIERS[i]
    if (activeMonths >= tier.minMonths) {
      currentTier = tier
      nextTier = TENURE_TIERS[i + 1] ?? null
    } else {
      nextTier = tier
      break
    }
  }

  if (!nextTier) {
    return {
      activeMonths,
      currentTier,
      nextTier: null,
      monthsRemaining: 0,
      progressPercent: 100,
    }
  }

  const floorMonths = currentTier ? currentTier.minMonths : 0
  const range = Math.max(1, nextTier.minMonths - floorMonths)
  const progressPercent = Math.min(
    100,
    Math.max(0, Math.round(((activeMonths - floorMonths) / range) * 100))
  )

  return {
    activeMonths,
    currentTier,
    nextTier,
    monthsRemaining: Math.max(0, nextTier.minMonths - activeMonths),
    progressPercent,
  }
}

export function resolveUserBadges(
  input: BadgeResolverInput,
  now: Date = new Date()
): ResolvedUserBadges {
  let primary: ResolvedPrimaryBadge | null = null

  if (input.isPerformer) {
    primary = {
      kind: "VERIFIED_ACTRESS",
      label: "VERIFIED ACTRESS",
      tooltip: "Official verified Bukkakery actress",
    }
  } else if (input.isAdmin || input.isModerator) {
    primary = {
      kind: "MODERATOR",
      label: "MODERATOR",
      tooltip: "Official Bukkakery community team",
    }
  } else if (input.isFounder) {
    primary = {
      kind: "FOUNDER",
      label: "FOUNDER",
      tooltip: "Founding Bukkakery community member",
    }
  } else {
    const tenure = calculateTenureProgress(input, now)
    if (tenure.currentTier) {
      primary = {
        kind: tenure.currentTier.kind,
        label: tenure.currentTier.label,
        tooltip: `${tenure.currentTier.label} — ${tenure.currentTier.description} (7-day billing grace period)`,
      }
    }
  }

  // Slot 2: Custom Community Identity Badge (Relationship Status icon + Bukkakery Role label)
  const statusKey = isValidRelationshipStatus(input.relationshipStatus)
    ? input.relationshipStatus
    : null
  const roleKey = isValidCommunityRole(input.communityRole)
    ? input.communityRole
    : null

  let custom: ResolvedCustomBadge | null = null

  if (roleKey || statusKey) {
    const roleMeta = roleKey
      ? COMMUNITY_ROLE_OPTIONS.find((r) => r.key === roleKey) ?? null
      : null
    const statusMeta = statusKey
      ? RELATIONSHIP_STATUS_OPTIONS.find((s) => s.key === statusKey) ?? null
      : null

    const label = roleMeta
      ? roleMeta.badgeLabel
      : statusMeta
      ? statusMeta.shortLabel
      : ""

    const tooltipParts: string[] = []
    if (statusMeta) tooltipParts.push(`Status: ${statusMeta.label}`)
    if (roleMeta) tooltipParts.push(`${roleMeta.label} — ${roleMeta.description}`)

    if (label) {
      custom = {
        label,
        tooltip: tooltipParts.join(" · "),
        statusKey,
        roleKey,
      }
    }
  }

  return { primary, custom }
}
