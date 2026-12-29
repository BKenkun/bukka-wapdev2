import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { requireAdminApi } from "@/lib/admin-api-guard"
import {
  deleteCampaignLanding,
  getCampaignLandingById,
  updateCampaignLanding,
} from "@/lib/campaign-landings"
import { sanitizeCampaignUrl } from "@/lib/email-campaigns"

const patchLandingSchema = z.object({
  slug: z.string().trim().min(1).max(80).optional(),
  title: z.string().trim().min(1).max(120).optional(),
  status: z.enum(["draft", "published"]).optional(),
  eyebrow: z.string().trim().max(80).optional(),
  headline: z.string().trim().min(1).max(180).optional(),
  subheadline: z.string().trim().max(600).optional(),
  heroImageUrl: z.string().trim().max(500).optional(),
  expiresAt: z.string().trim().nullable().optional(),
  offerLabel: z.string().trim().max(120).optional(),
  offerDescription: z.string().trim().max(400).optional(),
  promoCode: z.string().trim().max(40).optional(),
  ctaMode: z.enum(["subscriptions_promo", "product_checkout", "custom_url"]).optional(),
  ctaLabel: z.string().trim().min(1).max(70).optional(),
  targetPlanSlug: z.string().trim().max(80).optional(),
  targetProductId: z.string().trim().max(80).optional(),
  customCtaUrl: z.string().trim().max(500).optional(),
  benefits: z
    .array(
      z.object({
        title: z.string().trim().max(120),
        description: z.string().trim().max(320),
      })
    )
    .max(8)
    .optional(),
  proofItems: z
    .array(
      z.object({
        metric: z.string().trim().max(40),
        label: z.string().trim().max(80),
      })
    )
    .max(4)
    .optional(),
  faqs: z
    .array(
      z.object({
        question: z.string().trim().max(180),
        answer: z.string().trim().max(600),
      })
    )
    .max(8)
    .optional(),
  showInCreatorPortal: z.boolean().optional(),
})

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireAdminApi(req, "landings")
  if ("response" in guard) return guard.response

  const { id } = await context.params
  const landing = await getCampaignLandingById(id)
  if (!landing) {
    return NextResponse.json({ error: "Landing no encontrada" }, { status: 404 })
  }
  return NextResponse.json({ landing })
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireAdminApi(req, "landings", { requireSameOrigin: true })
  if ("response" in guard) return guard.response

  const { id } = await context.params

  try {
    const body = await req.json()
    const parsed = patchLandingSchema.safeParse(body)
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
          { error: "Introduce una URL válida (/... o https://) para el modo personalizado" },
          { status: 400 }
        )
      }
    }
    if (parsed.data.ctaMode === "product_checkout" && !parsed.data.targetProductId) {
      return NextResponse.json(
        { error: "Selecciona el producto para el checkout directo" },
        { status: 400 }
      )
    }

    const updated = await updateCampaignLanding(id, parsed.data)
    if (!updated) {
      return NextResponse.json({ error: "Landing no encontrada" }, { status: 404 })
    }
    return NextResponse.json({ landing: updated })
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Error al actualizar la landing"
    return NextResponse.json({ error: msg }, { status: 400 })
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireAdminApi(req, "landings", { requireSameOrigin: true })
  if ("response" in guard) return guard.response

  const { id } = await context.params
  const deleted = await deleteCampaignLanding(id)
  if (!deleted) {
    return NextResponse.json({ error: "Landing no encontrada" }, { status: 404 })
  }
  return NextResponse.json({ ok: true })
}
