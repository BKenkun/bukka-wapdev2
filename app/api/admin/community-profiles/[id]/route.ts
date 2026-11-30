import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { hasPermission, type AdminRole } from "@/lib/admin-permissions"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import { COMMUNITY_ROLE_KEYS, RELATIONSHIP_STATUS_KEYS } from "@/lib/user-badges"
import { z } from "zod"

function canManageCommunityProfiles(role: AdminRole | null | undefined) {
  return hasPermission(role, "forum") || hasPermission(role, "users")
}

const patchProfileSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  username: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_.-]{2,32}$/, "Usuario: solo letras, números, . _ - (2-32)")
    .nullable()
    .optional(),
  bio: z.string().trim().max(400).nullable().optional(),
  subscriptionPlanId: z.string().min(1).nullable().optional(),
  isFounder: z.boolean().optional(),
  isVerified: z.boolean().optional(),
  relationshipStatus: z
    .enum(RELATIONSHIP_STATUS_KEYS as [string, ...string[]])
    .nullable()
    .optional(),
  communityRole: z
    .enum(COMMUNITY_ROLE_KEYS as [string, ...string[]])
    .nullable()
    .optional(),
  tenureBonusMonths: z.number().int().min(0).max(60).optional(),
})

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  const role = session?.user?.adminRole as AdminRole | null
  if (!session?.user?.id || !canManageCommunityProfiles(role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { id } = await ctx.params
  const existing = await prisma.user.findFirst({
    where: { id, isVirtualProfile: true, isPerformer: false },
    select: { id: true },
  })
  if (!existing) {
    return NextResponse.json({ error: "Perfil no encontrado" }, { status: 404 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 })
  }

  const parsed = patchProfileSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Datos inválidos" },
      { status: 400 }
    )
  }

  if (parsed.data.username) {
    const clash = await prisma.user.findFirst({
      where: {
        username: { equals: parsed.data.username, mode: "insensitive" },
        NOT: { id },
      },
      select: { id: true },
    })
    if (clash) {
      return NextResponse.json(
        { error: "Ese @usuario ya está en uso" },
        { status: 400 }
      )
    }
  }

  await ensureDbSchemaSynced()

  const updated = await prisma.user.update({
    where: { id },
    data: {
      ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
      ...(parsed.data.username !== undefined
        ? { username: parsed.data.username || null }
        : {}),
      ...(parsed.data.bio !== undefined ? { bio: parsed.data.bio || null } : {}),
      ...(parsed.data.subscriptionPlanId !== undefined
        ? { subscriptionPlanId: parsed.data.subscriptionPlanId || null }
        : {}),
      ...(parsed.data.isFounder !== undefined
        ? { isFounder: parsed.data.isFounder }
        : {}),
      ...(parsed.data.isVerified !== undefined
        ? { isVerified: parsed.data.isVerified }
        : {}),
      ...(parsed.data.relationshipStatus !== undefined
        ? {
            relationshipStatus: (parsed.data.relationshipStatus ?? null) as
              | "SINGLE"
              | "IN_RELATIONSHIP"
              | "MARRIED"
              | null,
          }
        : {}),
      ...(parsed.data.communityRole !== undefined
        ? { communityRole: parsed.data.communityRole ?? null }
        : {}),
      ...(parsed.data.tenureBonusMonths !== undefined
        ? { tenureBonusMonths: parsed.data.tenureBonusMonths }
        : {}),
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
    },
  })

  return NextResponse.json({ profile: updated })
}

export async function DELETE(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  const role = session?.user?.adminRole as AdminRole | null
  if (!session?.user?.id || !canManageCommunityProfiles(role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { id } = await ctx.params
  const existing = await prisma.user.findFirst({
    where: { id, isVirtualProfile: true, isPerformer: false },
    select: { id: true },
  })
  if (!existing) {
    return NextResponse.json({ error: "Perfil no encontrado" }, { status: 404 })
  }

  await prisma.user.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}
