import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import {
  deletePlanBillingConfig,
  getPlanBillingConfig,
  setPlanBillingConfig,
} from "@/lib/subscription-billing"
import { z } from "zod"

const planSchema = z.object({
  slug: z.string().min(1).regex(/^[a-z0-9-]+$/, "Solo letras minúsculas, números y guiones").optional(),
  name: z.string().min(1).optional(),
  description: z.string().optional().nullable(),
  level: z.number().int().min(0).optional(),
  icon: z.string().optional().nullable(),
  monthlyPrice: z.number().min(0).optional(),
  quarterlyPrice: z.number().min(0).optional().nullable(),
  yearlyPrice: z.number().min(0).optional().nullable(),
  billingInterval: z.enum(["monthly", "quarterly", "yearly"]).optional(),
  features: z.any().optional(),
  maxVideoQuality: z.string().optional(),
  canComment: z.boolean().optional(),
  canAccessForum: z.boolean().optional(),
  canDownload: z.boolean().optional(),
  canAccessLimitedEdition: z.boolean().optional(),
  canAccessExclusive: z.boolean().optional(),
  shopDiscount: z.number().int().min(0).max(100).optional(),
  includesVIPPack: z.boolean().optional(),
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
  isFree: z.boolean().optional(),
})

async function verifyAdminSession() {
  const session = await auth()
  if (!session?.user?.id) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 })
  }
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { isAdmin: true },
  })
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 })
  }
  return null
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = await verifyAdminSession()
    if (authError) return authError

    const { id } = await params

    const [plan, billing] = await Promise.all([
      prisma.subscriptionPlan.findUnique({
        where: { id },
      }),
      getPlanBillingConfig(id),
    ])

    if (!plan) {
      return NextResponse.json({ error: "Plan no encontrado" }, { status: 404 })
    }

    return NextResponse.json({
      plan: {
        ...plan,
        billingInterval: billing.billingInterval,
        quarterlyPrice: billing.quarterlyPrice,
      },
    })
  } catch (error) {
    console.error("Error fetching subscription plan:", error)
    return NextResponse.json({ error: "Error al obtener plan" }, { status: 500 })
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = await verifyAdminSession()
    if (authError) return authError

    const { id } = await params
    const body = await request.json()
    const parsed = planSchema.parse(body)
    const { billingInterval, quarterlyPrice, ...prismaData } = parsed

    // Check if plan exists
    const existingPlan = await prisma.subscriptionPlan.findUnique({
      where: { id },
    })

    if (!existingPlan) {
      return NextResponse.json({ error: "Plan no encontrado" }, { status: 404 })
    }

    // If changing slug, check it doesn't conflict
    if (prismaData.slug && prismaData.slug !== existingPlan.slug) {
      const slugExists = await prisma.subscriptionPlan.findUnique({
        where: { slug: prismaData.slug },
      })
      if (slugExists) {
        return NextResponse.json({ error: "Este slug ya existe" }, { status: 400 })
      }
    }

    // If setting as default, remove default from others
    if (prismaData.isDefault) {
      await prisma.subscriptionPlan.updateMany({
        where: { isDefault: true, id: { not: id } },
        data: { isDefault: false },
      })
    }

    if (billingInterval && billingInterval !== "monthly") {
      prismaData.yearlyPrice = null
    }

    const plan = await prisma.subscriptionPlan.update({
      where: { id },
      data: prismaData,
    })

    const billing =
      billingInterval !== undefined || quarterlyPrice !== undefined
        ? await setPlanBillingConfig(id, {
            billingInterval,
            quarterlyPrice,
          })
        : await getPlanBillingConfig(id)

    return NextResponse.json({
      plan: {
        ...plan,
        billingInterval: billing.billingInterval,
        quarterlyPrice: billing.quarterlyPrice,
      },
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 })
    }
    console.error("Error updating subscription plan:", error)
    return NextResponse.json({ error: "Error al actualizar plan" }, { status: 500 })
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = await verifyAdminSession()
    if (authError) return authError

    const { id } = await params

    // Check if plan exists
    const plan = await prisma.subscriptionPlan.findUnique({
      where: { id },
    })

    if (!plan) {
      return NextResponse.json({ error: "Plan no encontrado" }, { status: 404 })
    }

    // Check if there are users with this plan
    const usersWithPlan = await prisma.user.count({
      where: { subscriptionPlanId: id },
    })

    if (usersWithPlan > 0) {
      return NextResponse.json(
        { error: `No se puede eliminar: hay ${usersWithPlan} usuarios con este plan` },
        { status: 400 }
      )
    }

    // Check if any videos require this plan
    const videosWithPlan = await prisma.video.count({
      where: { minTierPlanId: id },
    })

    if (videosWithPlan > 0) {
      return NextResponse.json(
        { error: `No se puede eliminar: hay ${videosWithPlan} videos que requieren este plan` },
        { status: 400 }
      )
    }

    await prisma.subscriptionPlan.delete({
      where: { id },
    })

    await deletePlanBillingConfig(id)

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Error deleting subscription plan:", error)
    return NextResponse.json({ error: "Error al eliminar plan" }, { status: 500 })
  }
}
