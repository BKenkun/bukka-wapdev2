"use client"

import Link from "next/link"
import {
  Award,
  BadgeCheck,
  Crown,
  Droplets,
  Eye,
  Flame,
  Gem,
  Heart,
  Layers,
  Medal,
  MessageSquare,
  ShieldCheck,
  Star,
  Target,
  User,
  Users,
  Wine,
} from "lucide-react"
import type {
  CommunityAuthor,
  CommunityRoleKey,
  PrimaryBadgeKind,
  RelationshipStatusKey,
  ResolvedCustomBadge,
  ResolvedPrimaryBadge,
  ResolvedUserBadges,
} from "@/lib/user-badges"

function PrimaryBadgeIcon({
  kind,
  className,
}: {
  kind: PrimaryBadgeKind
  className: string
}) {
  switch (kind) {
    case "VERIFIED_ACTRESS":
      return <BadgeCheck className={className} />
    case "MODERATOR":
      return <ShieldCheck className={className} />
    case "FOUNDER":
      return <Crown className={className} />
    case "DIAMOND_ICON":
      return <Gem className={className} />
    case "PLATINUM_VIP":
      return <Award className={className} />
    case "GOLD_LOYAL":
      return <Medal className={className} />
    case "SILVER_CLUB":
      return <Star className={className} />
  }
}

function CustomBadgeIcon({
  statusKey,
  roleKey,
  className,
}: {
  statusKey: RelationshipStatusKey | null
  roleKey: CommunityRoleKey | null
  className: string
}) {
  // Relationship status icon takes precedence when set (mirrors the ring/status symbol in community badges)
  if (statusKey === "MARRIED") return <Gem className={className} />
  if (statusKey === "IN_RELATIONSHIP") return <Heart className={className} />
  if (statusKey === "SINGLE") return <User className={className} />

  // Thematic Bukkake / Glory Hole role icon when no relationship status is chosen
  switch (roleKey) {
    case "CUM_COCKTAIL":
    case "GOKKUN":
      return <Wine className={className} />
    case "GLAZED":
    case "FACIAL":
    case "BUKKAKE_LOVER":
      return <Droplets className={className} />
    case "BEHIND_THE_WALL":
    case "GLORYHOLE":
      return <Target className={className} />
    case "GROUP_SESSION":
      return <Users className={className} />
    case "CENTER_STAGE":
    case "DEEPTHROAT":
      return <Flame className={className} />
    case "VOYEUR":
      return <Eye className={className} />
    case "COLLECTOR":
      return <Layers className={className} />
    default:
      return null
  }
}

function getPrimaryBadgeStyles(kind: PrimaryBadgeKind): React.CSSProperties {
  switch (kind) {
    case "VERIFIED_ACTRESS":
      return {
        backgroundColor: "#FA4860",
        color: "#FFFFFF",
        border: "1px solid #FA4860",
      }
    case "FOUNDER":
      return {
        backgroundColor: "#7C3AED",
        color: "#FFFFFF",
        border: "1px solid #7C3AED",
      }
    case "MODERATOR":
      return {
        backgroundColor: "#0891B2",
        color: "#FFFFFF",
        border: "1px solid #0891B2",
      }
    case "DIAMOND_ICON":
      return {
        backgroundColor: "#0F172A",
        color: "#67E8F9",
        border: "1px solid #06B6D4",
      }
    case "PLATINUM_VIP":
      return {
        backgroundColor: "#334155",
        color: "#F8FAFC",
        border: "1px solid #64748B",
      }
    case "GOLD_LOYAL":
      return {
        backgroundColor: "#B45309",
        color: "#FFFFFF",
        border: "1px solid #D97706",
      }
    case "SILVER_CLUB":
      return {
        backgroundColor: "#52525B",
        color: "#FFFFFF",
        border: "1px solid #71717A",
      }
  }
}

export function PrimaryBadgeTag({
  badge,
  size = "sm",
  href,
}: {
  badge: ResolvedPrimaryBadge
  size?: "xs" | "sm" | "md"
  href?: string | null
}) {
  const sizeClass =
    size === "xs"
      ? "px-1.5 py-[2px] text-[9px] gap-1"
      : size === "md"
      ? "px-2.5 py-1 text-[11px] gap-1.5"
      : "px-2 py-[3px] text-[10px] gap-1"

  const iconClass =
    size === "xs" ? "w-2.5 h-2.5" : size === "md" ? "w-3.5 h-3.5" : "w-3 h-3"

  const content = (
    <span
      title={badge.tooltip}
      aria-label={badge.tooltip}
      className={`inline-flex items-center font-montserrat font-bold uppercase tracking-[0.09em] leading-none whitespace-nowrap shrink-0 rounded-[2px] select-none transition-opacity ${
        href ? "hover:opacity-85" : ""
      } ${sizeClass}`}
      style={getPrimaryBadgeStyles(badge.kind)}
    >
      <PrimaryBadgeIcon kind={badge.kind} className={iconClass} />
      <span>{badge.label}</span>
    </span>
  )

  if (href) {
    return (
      <Link href={href} className="inline-flex">
        {content}
      </Link>
    )
  }

  return content
}

export function CustomRoleBadgeTag({
  badge,
  size = "sm",
  darkSurface = false,
  href,
}: {
  badge: ResolvedCustomBadge
  size?: "xs" | "sm" | "md"
  darkSurface?: boolean
  href?: string | null
}) {
  const sizeClass =
    size === "xs"
      ? "px-1.5 py-[2px] text-[9px] gap-1"
      : size === "md"
      ? "px-2.5 py-1 text-[11px] gap-1.5"
      : "px-2 py-[3px] text-[10px] gap-1"

  const iconClass =
    size === "xs" ? "w-2.5 h-2.5" : size === "md" ? "w-3.5 h-3.5" : "w-3 h-3"

  const badgeStyle: React.CSSProperties = darkSurface
    ? {
        backgroundColor: "#3F3F46",
        color: "#FAFAFA",
        border: "1px solid #52525B",
      }
    : {
        backgroundColor: "color-mix(in srgb, var(--text-primary) 12%, var(--surface-bg))",
        color: "var(--text-primary)",
        border: "1px solid color-mix(in srgb, var(--text-primary) 22%, var(--border-color))",
      }

  const content = (
    <span
      title={badge.tooltip}
      aria-label={badge.tooltip}
      className={`inline-flex items-center font-montserrat font-bold uppercase tracking-[0.08em] leading-none whitespace-nowrap shrink-0 rounded-[2px] select-none transition-opacity ${
        href ? "hover:opacity-80" : ""
      } ${sizeClass}`}
      style={badgeStyle}
    >
      <CustomBadgeIcon
        statusKey={badge.statusKey}
        roleKey={badge.roleKey}
        className={`${iconClass} opacity-85`}
      />
      <span>{badge.label}</span>
    </span>
  )

  if (href) {
    return (
      <Link href={href} className="inline-flex">
        {content}
      </Link>
    )
  }

  return content
}

export function UserBadgeStrip({
  badges,
  size = "sm",
  darkSurface = false,
  interactive = true,
  performerSlug = null,
  showLeadingDot = false,
}: {
  badges: ResolvedUserBadges
  size?: "xs" | "sm" | "md"
  darkSurface?: boolean
  interactive?: boolean
  performerSlug?: string | null
  showLeadingDot?: boolean
}) {
  if (!badges.primary && !badges.custom) return null

  const dotColor = darkSurface ? "#71717A" : "var(--text-muted)"

  const primaryHref = interactive
    ? badges.primary?.kind === "VERIFIED_ACTRESS" && performerSlug
      ? `/performers/${performerSlug}`
      : "/my-account/settings#badges"
    : null

  const customHref = interactive ? "/my-account/settings#badges" : null

  return (
    <>
      {badges.primary && (
        <>
          {showLeadingDot && (
            <span aria-hidden="true" style={{ color: dotColor }}>
              ·
            </span>
          )}
          <PrimaryBadgeTag
            badge={badges.primary}
            size={size}
            href={primaryHref}
          />
        </>
      )}
      {badges.custom && (
        <>
          {(showLeadingDot || badges.primary) && (
            <span aria-hidden="true" style={{ color: dotColor }}>
              ·
            </span>
          )}
          <CustomRoleBadgeTag
            badge={badges.custom}
            size={size}
            darkSurface={darkSurface}
            href={customHref}
          />
        </>
      )}
    </>
  )
}

/**
 * Exact 2-line architectural author header without profile avatars:
 * Line 1: username · [PRIMARY BADGE] · [CUSTOM ROLE BADGE]
 * Line 2: 💬 14 · timestamp
 */
export function CommunityAuthorHeader({
  author,
  timestamp,
  size = "sm",
  darkSurface = false,
  interactive = true,
  profileHref,
}: {
  author: Pick<
    CommunityAuthor,
    | "id"
    | "name"
    | "isPerformer"
    | "isFounder"
    | "performerSlug"
    | "totalComments"
    | "badges"
  >
  timestamp?: string
  size?: "xs" | "sm" | "md"
  darkSurface?: boolean
  interactive?: boolean
  profileHref?: string | null
}) {
  const isActress = author.isPerformer || author.badges.primary?.kind === "VERIFIED_ACTRESS"
  const isFounder = author.isFounder || author.badges.primary?.kind === "FOUNDER"

  const resolvedProfileHref =
    profileHref !== undefined
      ? profileHref
      : isActress && author.performerSlug
      ? `/performers/${author.performerSlug}`
      : null

  const nameColor = isActress
    ? "var(--brand-color, #FA4860)"
    : isFounder
    ? darkSurface
      ? "#E9D5FF"
      : "var(--text-primary)"
    : darkSurface
    ? "#FFFFFF"
    : "var(--text-primary)"

  const mutedColor = darkSurface ? "#A1A1AA" : "var(--text-muted)"

  const nameSizeClass =
    size === "xs"
      ? "text-[12px]"
      : size === "md"
      ? "text-[15px]"
      : "text-[14px]"

  return (
    <div className="flex flex-col gap-1 min-w-0">
      {/* Line 1: username · [PRIMARY BADGE] · [CUSTOM BADGE] */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 min-w-0">
        {interactive && resolvedProfileHref ? (
          <Link
            href={resolvedProfileHref}
            className={`font-montserrat font-bold leading-snug hover:underline truncate ${nameSizeClass}`}
            style={{ color: nameColor }}
          >
            {author.name}
          </Link>
        ) : (
          <span
            className={`font-montserrat font-bold leading-snug truncate ${nameSizeClass}`}
            style={{ color: nameColor }}
          >
            {author.name}
          </span>
        )}

        <UserBadgeStrip
          badges={author.badges}
          size={size}
          darkSurface={darkSurface}
          interactive={interactive}
          performerSlug={author.performerSlug}
          showLeadingDot={true}
        />
      </div>

      {/* Line 2: 💬 totalComments · timestamp */}
      <div
        className="flex items-center gap-2 font-montserrat text-[12px] leading-none tabular-nums"
        style={{ color: mutedColor }}
      >
        <span
          className="inline-flex items-center gap-1"
          title={`${author.totalComments} total community comments`}
        >
          <MessageSquare className="w-3.5 h-3.5 shrink-0" />
          <span>{author.totalComments}</span>
        </span>
        {timestamp && (
          <>
            <span aria-hidden="true">·</span>
            <span>{timestamp}</span>
          </>
        )}
      </div>
    </div>
  )
}

/**
 * Returns subtle editorial surface framing for Verified Actress & Founder comments
 * so they stand out cleanly without avatars or thick left accent bars.
 */
export function getHighlightedCommentSurfaceStyle(
  author: Pick<CommunityAuthor, "isPerformer" | "isFounder" | "badges">,
  darkSurface = false
): React.CSSProperties | undefined {
  const primaryKind = author.badges.primary?.kind
  if (author.isPerformer || primaryKind === "VERIFIED_ACTRESS") {
    return darkSurface
      ? {
          backgroundColor: "rgba(250, 72, 96, 0.08)",
          border: "1px solid rgba(250, 72, 96, 0.35)",
        }
      : {
          backgroundColor: "color-mix(in srgb, var(--brand-color, #FA4860) 5%, var(--surface-bg))",
          border: "1px solid color-mix(in srgb, var(--brand-color, #FA4860) 32%, var(--border-color))",
        }
  }
  if (author.isFounder || primaryKind === "FOUNDER") {
    return darkSurface
      ? {
          backgroundColor: "rgba(124, 58, 237, 0.09)",
          border: "1px solid rgba(124, 58, 237, 0.35)",
        }
      : {
          backgroundColor: "color-mix(in srgb, #7C3AED 5%, var(--surface-bg))",
          border: "1px solid color-mix(in srgb, #7C3AED 30%, var(--border-color))",
        }
  }
  return undefined
}
