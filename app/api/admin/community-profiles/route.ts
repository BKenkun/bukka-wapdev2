import { NextRequest, NextResponse } from "next/server"
import { randomBytes } from "crypto"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { hasPermission, type AdminRole } from "@/lib/admin-permissions"
import { VIRTUAL_PROFILE_LOCKED_PASSWORD } from "@/lib/editorial-profiles"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import { COMMUNITY_ROLE_KEYS, RELATIONSHIP_STATUS_KEYS } from "@/lib/user-badges"
import { z } from "zod"

function canManageCommunityProfiles(role: AdminRole | null | undefined) {
  return hasPermission(role, "forum") || hasPermission(role, "users")
}

const createProfileSchema = z.object({
  name: z.string().trim().min(2, "El nombre debe tener al menos 2 caracteres").max(60),
  username: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_.-]{2,32}$/, "Usuario: solo letras, números, . _ - (2-32)")
    .nullable()
    .optional(),
  bio: z.string().trim().max(400).nullable().optional(),
  subscriptionPlanId: z.string().min(1).nullable().optional(),
  isFounder: z.boolean().optional().default(false),
  isVerified: z.boolean().optional().default(false),
  relationshipStatus: z
    .enum(RELATIONSHIP_STATUS_KEYS as [string, ...string[]])
    .nullable()
    .optional(),
  communityRole: z
    .enum(COMMUNITY_ROLE_KEYS as [string, ...string[]])
    .nullable()
    .optional(),
  tenureBonusMonths: z.number().int().min(0).max(60).optional().default(0),
})

export async function GET() {
  const session = await auth()
  const role = session?.user?.adminRole as AdminRole | null
  if (!session?.user?.id || !canManageCommunityProfiles(role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  await ensureDbSchemaSynced()

  const [profiles, plans, performers] = await Promise.all([
    prisma.user.findMany({
      where: {
        isVirtualProfile: true,
        isPerformer: false,
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        username: true,
        bio: true,
        isVerified: true,
        isFounder: true,
        relationshipStatus: true,
        communityRole: true,
        tenureBonusMonths: true,
        subscriptionPlanId: true,
        SubscriptionPlan: { select: { id: true, name: true, slug: true } },
        createdAt: true,
        _count: {
          select: {
            Comment: true,
            PhotoComment: true,
            ForumPost: true,
            ForumReply: true,
          },
        },
      },
    }),
    prisma.subscriptionPlan.findMany({
      orderBy: { level: "asc" },
      select: { id: true, name: true, slug: true, level: true },
    }),
    prisma.performer.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        slug: true,
        profileImage: true,
        verified: true,
        _count: { select: { PerformerPhoto: true } },
      },
    }),
  ])

  return NextResponse.json({
    profiles: profiles.map((p) => ({
      ...p,
      createdAt: p.createdAt.toISOString(),
    })),
    plans,
    performers,
  })
}

export async function POST(req: NextRequest) {
  const session = await auth()
  const role = session?.user?.adminRole as AdminRole | null
  if (!session?.user?.id || !canManageCommunityProfiles(role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 })
  }

  const parsed = createProfileSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Datos inválidos" },
      { status: 400 }
    )
  }

  const cleanUsername = parsed.data.username?.trim() || null
  if (cleanUsername) {
    const clash = await prisma.user.findFirst({
      where: { username: { equals: cleanUsername, mode: "insensitive" } },
      select: { id: true },
    })
    if (clash) {
      return NextResponse.json(
        { error: "Ese @usuario ya está en uso" },
        { status: 400 }
      )
    }
  }

  const slugBase = parsed.data.name
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 20) || "fan"
  const email = `community+${slugBase}-${randomBytes(4).toString("hex")}@internal.bukkakery.local`

  await ensureDbSchemaSynced()

  const created = await prisma.user.create({
    data: {
      email,
      password: VIRTUAL_PROFILE_LOCKED_PASSWORD,
      name: parsed.data.name,
      username: cleanUsername,
      bio: parsed.data.bio || null,
      subscriptionPlanId: parsed.data.subscriptionPlanId || null,
      isFounder: parsed.data.isFounder,
      isVerified: parsed.data.isVerified,
      relationshipStatus: (parsed.data.relationshipStatus ?? null) as
        | "SINGLE"
        | "IN_RELATIONSHIP"
        | "MARRIED"
        | null,
      communityRole: parsed.data.communityRole ?? null,
      tenureBonusMonths: parsed.data.tenureBonusMonths ?? 0,
      isVirtualProfile: true,
      isPerformer: false,
      isAdmin: false,
    },
    select: {
      id: true,
      name: true,
      username: true,
      bio: true,
      isVerified: true,
      isFounder: true,
      relationshipStatus: true,
      communityRole: true,
      tenureBonusMonths: true,
      subscriptionPlanId: true,
      SubscriptionPlan: { select: { id: true, name: true, slug: true } },
      createdAt: true,
    },
  })

  return NextResponse.json(
    {
      profile: {
        ...created,
        createdAt: created.createdAt.toISOString(),
        _count: { Comment: 0, PhotoComment: 0, ForumPost: 0, ForumReply: 0 },
      },
    },
    { status: 201 }
  )
}
