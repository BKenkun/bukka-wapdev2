import { Prisma } from "@prisma/client"
import { resolveUserBadges, type CommunityAuthor } from "@/lib/user-badges"

/**
 * Canonical Prisma select for any user displayed as an author in
 * video comments, photo comments, forum threads, or forum replies.
 */
export const COMMUNITY_AUTHOR_SELECT = {
  id: true,
  name: true,
  username: true,
  isPerformer: true,
  isVerified: true,
  isFounder: true,
  isAdmin: true,
  isModerator: true,
  relationshipStatus: true,
  communityRole: true,
  subscriptionStart: true,
  subscriptionEnd: true,
  tenureBonusMonths: true,
  Performer: {
    select: {
      slug: true,
    },
  },
  SubscriptionPlan: {
    select: {
      slug: true,
      name: true,
      level: true,
      isFree: true,
    },
  },
  SubscriptionHistory: {
    select: {
      startDate: true,
      endDate: true,
      amount: true,
    },
    orderBy: {
      startDate: "asc" as const,
    },
  },
  _count: {
    select: {
      Comment: true,
      PhotoComment: true,
      ForumPost: true,
      ForumReply: true,
    },
  },
} satisfies Prisma.UserSelect

export type CommunityAuthorRecord = Prisma.UserGetPayload<{
  select: typeof COMMUNITY_AUTHOR_SELECT
}>

export function serializeCommunityAuthor(
  user: CommunityAuthorRecord,
  now: Date = new Date()
): CommunityAuthor {
  const totalComments =
    (user._count?.Comment ?? 0) +
    (user._count?.PhotoComment ?? 0) +
    (user._count?.ForumPost ?? 0) +
    (user._count?.ForumReply ?? 0)

  const badges = resolveUserBadges(
    {
      isPerformer: user.isPerformer,
      isAdmin: user.isAdmin,
      isModerator: user.isModerator,
      isFounder: user.isFounder,
      relationshipStatus: user.relationshipStatus,
      communityRole: user.communityRole,
      subscriptionStart: user.subscriptionStart,
      subscriptionEnd: user.subscriptionEnd,
      tenureBonusMonths: user.tenureBonusMonths,
      subscriptionPlan: user.SubscriptionPlan,
      subscriptionHistory: user.SubscriptionHistory,
    },
    now
  )

  return {
    id: user.id,
    name: user.username || user.name || "Member",
    username: user.username,
    isPerformer: Boolean(user.isPerformer),
    isFounder: Boolean(user.isFounder),
    isModerator: Boolean(user.isAdmin || user.isModerator),
    isVerified: Boolean(user.isVerified),
    performerSlug: user.Performer?.slug ?? null,
    totalComments,
    badges,
  }
}
