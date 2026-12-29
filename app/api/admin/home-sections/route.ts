import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { auth } from "@/auth"
import {
  buildNewHomeSectionPayload,
  type VirtualHomeSectionType,
} from "@/lib/home-section-utils"

async function checkIsAdmin(userId: string | undefined): Promise<boolean> {
  if (!userId) return false
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { isAdmin: true },
  })
  return user?.isAdmin ?? false
}

// GET - Obtener todas las secciones (admin)
export async function GET() {
  try {
    const session = await auth()
    if (!session?.user?.id || !(await checkIsAdmin(session.user.id))) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 })
    }

    const sections = await prisma.homeSection.findMany({
      orderBy: { order: "asc" },
    })

    return NextResponse.json(sections)
  } catch (error) {
    console.error("Error fetching home sections:", error)
    return NextResponse.json(
      { error: "Error al obtener secciones" },
      { status: 500 }
    )
  }
}

const VALID_VIRTUAL_TYPES = new Set<VirtualHomeSectionType>([
  "HERO",
  "VIDEO_GRID",
  "PRODUCT_GRID",
  "ACTRESS_GRID",
  "CTA_BANNER",
  "COUNTDOWN",
  "CATEGORY_FEATURED",
])

// POST - Crear nueva sección (admin)
export async function POST(request: Request) {
  try {
    const session = await auth()
    if (!session?.user?.id || !(await checkIsAdmin(session.user.id))) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 })
    }

    const body = await request.json()
    const { type, title, enabled, order, config } = body

    if (typeof type !== "string" || !VALID_VIRTUAL_TYPES.has(type as VirtualHomeSectionType)) {
      return NextResponse.json(
        { error: "Tipo de sección no válido" },
        { status: 400 }
      )
    }

    const defaults = buildNewHomeSectionPayload(type as VirtualHomeSectionType)
    const mergedConfig =
      config && typeof config === "object" && !Array.isArray(config)
        ? { ...defaults.config, ...config }
        : defaults.config

    // Get the next order value if not provided
    let sectionOrder = order
    if (sectionOrder === undefined) {
      const lastSection = await prisma.homeSection.findFirst({
        orderBy: { order: "desc" },
      })
      sectionOrder = (lastSection?.order ?? 0) + 1
    }

    const section = await prisma.homeSection.create({
      data: {
        type: defaults.type,
        title: title !== undefined ? title : defaults.title,
        enabled: enabled ?? true,
        order: sectionOrder,
        config: mergedConfig,
      },
    })

    return NextResponse.json(section, { status: 201 })
  } catch (error) {
    console.error("Error creating home section:", error)
    return NextResponse.json(
      { error: "Error al crear sección" },
      { status: 500 }
    )
  }
}
