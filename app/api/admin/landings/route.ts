import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { requireAdminApi } from "@/lib/admin-api-guard"
import {
  createCampaignLanding,
  listCampaignLandings,
} from "@/lib/campaign-landings"
import { sanitizeCampaignUrl } from "@/lib/email-campaigns"

const landingSchema = z.object({
  slug: z.string().trim().min(1, "El slug es obligatorio").max(80),
  title: z.string().trim().min(1, "El título es obligatorio").max(120),
  status: z.enum(["draft", "published"]).default("draft"),
  eyebrow: z.string().trim().max(80).optional().default(""),
  headline: z.string().trim().min(1, "El titular principal es obligatorio").max(180),
  subheadline: z.string().trim().max(600).optional().default(""),
  heroImageUrl: z.string().trim().max(500).optional().default(""),
  expiresAt: z.string().trim().nullable().optional(),
  offerLabel: z.string().trim().max(120).optional().default(""),
  offerDescription: z.string().trim().max(400).optional().default(""),
  promoCode: z.string().trim().max(40).optional().default(""),
  ctaMode: z.enum(["subscriptions_promo", "product_checkout", "custom_url"]),
  ctaLabel: z.string().trim().min(1, "El texto del botón es obligatorio").max(70),
  targetPlanSlug: z.string().trim().max(80).optional().default(""),
  targetProductId: z.string().trim().max(80).optional().default(""),
  customCtaUrl: z.string().trim().max(500).optional().default(""),
  benefits: z
    .array(
      z.object({
        title: z.string().trim().max(120),
        description: z.string().trim().max(320),
      })
    )
    .max(8)
    .optional()
    .default([]),
  proofItems: z
    .array(
      z.object({
        metric: z.string().trim().max(40),
        label: z.string().trim().max(80),
      })
    )
    .max(4)
    .optional()
    .default([]),
  faqs: z
    .array(
      z.object({
        question: z.string().trim().max(180),
        answer: z.string().trim().max(600),
      })
    )
    .max(8)
    .optional()
    .default([]),
  showInCreatorPortal: z.boolean().optional().default(true),
})

export async function GET(req: NextRequest) {
  const guard = await requireAdminApi(req, "landings")
  if ("response" in guard) return guard.response

  try {
    const [landings, promoCodes, plans, products] = await Promise.all([
      listCampaignLandings(),
      prisma.promoCode.findMany({
        orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
        select: {
          id: true,
          code: true,
          discountType: true,
          discountValue: true,
          applicableTo: true,
          maxUses: true,
          usedCount: true,
          startDate: true,
          endDate: true,
          isActive: true,
        },
      }),
      prisma.subscriptionPlan.findMany({
        where: { isActive: true, isFree: false },
        orderBy: { level: "asc" },
        select: {
          id: true,
          name: true,
          slug: true,
          monthlyPrice: true,
        },
      }),
      prisma.product.findMany({
        where: { isActive: true },
        orderBy: { createdAt: "desc" },
        take: 100,
        select: {
          id: true,
          name: true,
          slug: true,
          price: true,
        },
      }),
    ])

    return NextResponse.json({
      landings,
      promoCodes: promoCodes.map((p) => ({
        ...p,
        discountValue: Number(p.discountValue),
      })),
      plans: plans.map((p) => ({
        ...p,
        monthlyPrice: Number(p.monthlyPrice),
      })),
      products: products.map((p) => ({
        ...p,
        price: Number(p.price),
      })),
    })
  } catch (error) {
    console.error("[AdminLandings] GET error:", error)
    return NextResponse.json(
      { error: "Error al cargar las landing pages" },
      { status: 500 }
    )
  }
}

export async function POST(req: NextRequest) {
  const guard = await requireAdminApi(req, "landings", { requireSameOrigin: true })
  if ("response" in guard) return guard.response

  try {
    const body = await req.json()
    const parsed = landingSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      )
    }

    if (parsed.data.heroImageUrl && !sanitizeCampaignUrl(parsed.data.heroImageUrl)) {
      return NextResponse.json(
        { error: "La URL de la imagen debe ser una ruta /... o empezar por https://" },
        { status: 400 }
      )
    }
    if (parsed.data.ctaMode === "custom_url") {
      if (!parsed.data.customCtaUrl || !sanitizeCampaignUrl(parsed.data.customCtaUrl)) {
        return NextResponse.json(
          { error: "Para el modo URL personalizada debes indicar una ruta /... o enlace https:// válido" },
          { status: 400 }
        )
      }
    }
    if (parsed.data.ctaMode === "product_checkout" && !parsed.data.targetProductId) {
      return NextResponse.json(
        { error: "Selecciona el producto de tienda para el checkout directo" },
        { status: 400 }
      )
    }

    const landing = await createCampaignLanding(parsed.data)
    return NextResponse.json({ landing }, { status: 201 })
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Error al crear la landing"
    return NextResponse.json({ error: msg }, { status: 400 })
  }
}
