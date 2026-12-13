import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import {
  calculateTenureProgress,
  canCustomizeCommunityBadge,
  COMMUNITY_ROLE_KEYS,
  resolveUserBadges,
  type CommunityRoleKey,
} from "@/lib/user-badges"
import { syncPreferencesFromUserSettings } from "@/lib/email/preferences"
import { LOCALE_COOKIE_NAME, SUPPORTED_LOCALES } from "@/lib/i18n/config"
import { getLocaleCookieOptions } from "@/lib/i18n/server"
import { z } from "zod"

// GET - Obtener perfil del usuario actual
export async function GET() {
  try {
    await ensureDbSchemaSynced()

    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        email: true,
        name: true,
        username: true,
        subscriptionPlanId: true,
        SubscriptionPlan: {
          select: {
            id: true,
            slug: true,
            name: true,
            level: true,
            isFree: true,
            maxVideoQuality: true,
            canComment: true,
            canAccessForum: true,
            canDownload: true,
            shopDiscount: true,
          },
        },
        subscriptionStart: true,
        subscriptionEnd: true,
        SubscriptionHistory: {
          select: {
            startDate: true,
            endDate: true,
            amount: true,
          },
          orderBy: { startDate: "asc" },
        },
        bio: true,
        forumSignature: true,
        relationshipStatus: true,
        communityRole: true,
        tenureBonusMonths: true,
        isVerified: true,
        isPerformer: true,
        isAdmin: true,
        isModerator: true,
        joinedAt: true,
        isFounder: true,
        Performer: {
          select: { slug: true },
        },
        // Preferencias de notificación e idioma
        notifyEmail: true,
        notifyNewContent: true,
        notifySubscription: true,
        notifyMarketing: true,
        locale: true,
        _count: {
          select: {
            favorites: true,
            Order: true,
            Comment: true,
            PhotoComment: true,
            ForumPost: true,
            ForumReply: true,
          },
        },
      },
    })

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 })
    }

    const now = new Date()
    const badgeInput = {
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
    }

    const badges = resolveUserBadges(badgeInput, now)
    const tenureProgress = calculateTenureProgress(badgeInput, now)
    const canCustomizeBadges = canCustomizeCommunityBadge(badgeInput, now)
    const totalComments =
      user._count.Comment +
      user._count.PhotoComment +
      user._count.ForumPost +
      user._count.ForumReply

    const { SubscriptionPlan, SubscriptionHistory: _history, Performer, ...rest } = user
    const transformedUser = {
      ...rest,
      performerSlug: Performer?.slug ?? null,
      subscriptionPlan: SubscriptionPlan,
      totalComments,
      badges,
      tenureProgress,
      canCustomizeBadges,
    }

    return NextResponse.json({ user: transformedUser })
  } catch (error) {
    console.error("Error fetching user:", error)
    return NextResponse.json(
      { error: "Error fetching user profile" },
      { status: 500 }
    )
  }
}

const communityRoleEnum = z.enum(
  COMMUNITY_ROLE_KEYS as unknown as [CommunityRoleKey, ...CommunityRoleKey[]]
)

const updateProfileSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  username: z.string().trim().min(3).max(30).regex(/^[a-zA-Z0-9_]+$/).optional(),
  bio: z.string().max(500).optional().nullable(),
  forumSignature: z.string().max(200).optional().nullable(),
  relationshipStatus: z.enum(["SINGLE", "MARRIED", "IN_RELATIONSHIP"]).optional().nullable(),
  communityRole: communityRoleEnum.optional().nullable(),
  // Preferencias de notificación
  notifyEmail: z.boolean().optional(),
  notifyNewContent: z.boolean().optional(),
  notifySubscription: z.boolean().optional(),
  notifyMarketing: z.boolean().optional(),
  locale: z.enum(SUPPORTED_LOCALES).optional(),
})

// PATCH - Actualizar perfil del usuario
export async function PATCH(request: NextRequest) {
  try {
    await ensureDbSchemaSynced()

    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = await request.json()
    const validatedData = updateProfileSchema.safeParse(body)

    if (!validatedData.success) {
      return NextResponse.json(
        { error: "Invalid data", details: validatedData.error.errors },
        { status: 400 }
      )
    }

    const data = validatedData.data

    // Enforce server-side active paid subscription eligibility when updating custom community badges
    const isUpdatingBadges =
      data.relationshipStatus !== undefined || data.communityRole !== undefined

    if (isUpdatingBadges) {
      const currentUser = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: {
          isAdmin: true,
          isModerator: true,
          isPerformer: true,
          subscriptionEnd: true,
          SubscriptionPlan: {
            select: {
              slug: true,
              name: true,
              level: true,
              isFree: true,
            },
          },
        },
      })

      if (!currentUser) {
        return NextResponse.json({ error: "User not found" }, { status: 404 })
      }

      const eligible = canCustomizeCommunityBadge({
        isAdmin: currentUser.isAdmin,
        isModerator: currentUser.isModerator,
        isPerformer: currentUser.isPerformer,
        subscriptionEnd: currentUser.subscriptionEnd,
        subscriptionPlan: currentUser.SubscriptionPlan,
      })

      if (!eligible) {
        return NextResponse.json(
          {
            error:
              "An active paid membership is required to set or change custom community badges.",
          },
          { status: 403 }
        )
      }
    }

    // Check if username is taken (if updating username)
    if (data.username) {
      const existingUser = await prisma.user.findFirst({
        where: {
          username: data.username,
          NOT: { id: session.user.id },
        },
      })

      if (existingUser) {
        return NextResponse.json(
          { error: "Username already taken" },
          { status: 409 }
        )
      }
    }

    const updatedUser = await prisma.user.update({
      where: { id: session.user.id },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.username !== undefined && { username: data.username }),
        ...(data.bio !== undefined && { bio: data.bio }),
        ...(data.forumSignature !== undefined && { forumSignature: data.forumSignature }),
        ...(data.relationshipStatus !== undefined && { relationshipStatus: data.relationshipStatus }),
        ...(data.communityRole !== undefined && { communityRole: data.communityRole }),
        ...(data.notifyEmail !== undefined && { notifyEmail: data.notifyEmail }),
        ...(data.notifyNewContent !== undefined && { notifyNewContent: data.notifyNewContent }),
        ...(data.notifySubscription !== undefined && { notifySubscription: data.notifySubscription }),
        ...(data.notifyMarketing !== undefined && { notifyMarketing: data.notifyMarketing }),
        ...(data.locale !== undefined && { locale: data.locale }),
      },
      select: {
        id: true,
        email: true,
        name: true,
        username: true,
        bio: true,
        forumSignature: true,
        relationshipStatus: true,
        communityRole: true,
        isPerformer: true,
        isAdmin: true,
        isModerator: true,
        isFounder: true,
        subscriptionStart: true,
        subscriptionEnd: true,
        tenureBonusMonths: true,
        SubscriptionPlan: {
          select: { slug: true, name: true, level: true, isFree: true },
        },
        SubscriptionHistory: {
          select: { startDate: true, endDate: true, amount: true },
          orderBy: { startDate: "asc" },
        },
        notifyEmail: true,
        notifyNewContent: true,
        notifySubscription: true,
        notifyMarketing: true,
        locale: true,
      },
    })

    if (
      data.notifyEmail !== undefined ||
      data.notifyNewContent !== undefined ||
      data.notifyMarketing !== undefined
    ) {
      await syncPreferencesFromUserSettings(updatedUser.email, {
        notifyEmail: data.notifyEmail,
        notifyNewContent: data.notifyNewContent,
        notifyMarketing: data.notifyMarketing,
      })
    }

    const badges = resolveUserBadges({
      isPerformer: updatedUser.isPerformer,
      isAdmin: updatedUser.isAdmin,
      isModerator: updatedUser.isModerator,
      isFounder: updatedUser.isFounder,
      relationshipStatus: updatedUser.relationshipStatus,
      communityRole: updatedUser.communityRole,
      subscriptionStart: updatedUser.subscriptionStart,
      subscriptionEnd: updatedUser.subscriptionEnd,
      tenureBonusMonths: updatedUser.tenureBonusMonths,
      subscriptionPlan: updatedUser.SubscriptionPlan,
      subscriptionHistory: updatedUser.SubscriptionHistory,
    })

    const { SubscriptionPlan: _sp, SubscriptionHistory: _sh, ...safeUser } = updatedUser

    const response = NextResponse.json({
      user: {
        ...safeUser,
        badges,
      },
    })

    if (data.locale !== undefined) {
      const cookieOptions = await getLocaleCookieOptions()
      response.cookies.set(LOCALE_COOKIE_NAME, data.locale, cookieOptions)
    }

    return response
  } catch (error) {
    console.error("Error updating user:", error)
    return NextResponse.json(
      { error: "Error updating profile" },
      { status: 500 }
    )
  }
}
