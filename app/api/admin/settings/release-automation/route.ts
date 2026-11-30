import { NextResponse } from "next/server"
import { z } from "zod"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { hasPermission, type AdminRole } from "@/lib/admin-permissions"
import {
  RELEASE_AUTOMATION_SETTINGS_KEY,
  getReleaseAutomationSettings,
} from "@/lib/release-broadcast"

const channelConfigSchema = z.object({
  enabled: z.boolean(),
  publishNews: z.boolean(),
  publishForum: z.boolean(),
  notifySubscribers: z.boolean(),
  notifyNewsletter: z.boolean(),
})

const releaseAutomationSchema = z.object({
  enabled: z.boolean(),
  newsCategoryId: z.string().nullable(),
  forumCategoryId: z.string().nullable(),
  authorUserId: z.string().nullable(),
  pinForumAnnouncement: z.boolean(),
  videos: channelConfigSchema,
  performers: channelConfigSchema,
  products: channelConfigSchema,
})

async function requireSettingsAdmin() {
  const session = await auth()
  if (!session?.user?.id || !session.user.isAdmin) {
    return null
  }
  const dbUser = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, isAdmin: true, adminRole: true },
  })
  if (!dbUser?.isAdmin) return null
  if (!hasPermission(dbUser.adminRole as AdminRole | null, "settings")) {
    return null
  }
  return dbUser
}

export async function GET() {
  try {
    const admin = await requireSettingsAdmin()
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const [settings, blogCategories, forumCategories, adminUsers] = await Promise.all([
      getReleaseAutomationSettings(),
      prisma.blogCategory.findMany({
        orderBy: [{ order: "asc" }, { name: "asc" }],
        select: { id: true, name: true, slug: true },
      }),
      prisma.forumCategory.findMany({
        orderBy: [{ order: "asc" }, { name: "asc" }],
        select: { id: true, name: true, slug: true },
      }),
      prisma.user.findMany({
        where: { isAdmin: true },
        orderBy: [{ isFounder: "desc" }, { createdAt: "asc" }],
        select: { id: true, name: true, username: true, email: true },
      }),
    ])

    return NextResponse.json({
      settings,
      blogCategories,
      forumCategories,
      adminUsers,
    })
  } catch (error) {
    console.error("Error fetching release automation settings:", error)
    return NextResponse.json(
      { error: "Error al cargar la configuración de difusión" },
      { status: 500 }
    )
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireSettingsAdmin()
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const rawBody = await request.json()
    const parsed = releaseAutomationSchema.safeParse(rawBody)

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Datos de configuración inválidos", details: parsed.error.flatten() },
        { status: 400 }
      )
    }

    await prisma.siteSettings.upsert({
      where: { key: RELEASE_AUTOMATION_SETTINGS_KEY },
      update: { value: parsed.data },
      create: { key: RELEASE_AUTOMATION_SETTINGS_KEY, value: parsed.data },
    })

    return NextResponse.json({ success: true, settings: parsed.data })
  } catch (error) {
    console.error("Error saving release automation settings:", error)
    return NextResponse.json(
      { error: "Error al guardar la configuración de difusión" },
      { status: 500 }
    )
  }
}
