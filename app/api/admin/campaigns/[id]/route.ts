import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { requireAdminApi } from "@/lib/admin-api-guard"
import {
  deleteEmailCampaign,
  duplicateEmailCampaign,
  getEmailCampaignById,
  sanitizeCampaignUrl,
  unlockStuckCampaign,
  updateEmailCampaign,
} from "@/lib/email-campaigns"
import { validatePollInput } from "@/lib/editorial-polls"

const standalonePollSchema = z.object({
  question: z.string().trim().min(3).max(200),
  description: z.string().trim().max(300).optional().default(""),
  options: z
    .array(
      z.object({
        id: z.string().optional(),
        label: z.string().trim().min(1).max(100),
      })
    )
    .min(2)
    .max(6),
  accessMode: z.enum(["public", "authenticated"]).optional().default("public"),
  multipleChoice: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
  closesAt: z.string().nullable().optional().default(null),
})

const patchCampaignSchema = z.object({
  action: z.enum(["update", "duplicate", "unlock"]).optional().default("update"),
  name: z.string().trim().min(1).max(120).optional(),
  segment: z
    .enum([
      "newsletter_subscribers",
      "all_users",
      "active_members",
      "free_users",
      "all_contacts",
    ])
    .optional(),
  subject: z.string().trim().min(1).max(160).optional(),
  previewText: z.string().trim().max(220).optional(),
  eyebrow: z.string().trim().max(60).optional(),
  heroImageUrl: z.string().trim().max(500).optional(),
  heading: z.string().trim().min(1).max(160).optional(),
  bodyText: z.string().trim().min(1).max(8000).optional(),
  highlightTitle: z.string().trim().max(120).optional(),
  highlightBody: z.string().trim().max(600).optional(),
  promoCode: z.string().trim().max(40).optional(),
  promoCodeNote: z.string().trim().max(200).optional(),
  pollMode: z.enum(["none", "linked", "standalone"]).optional(),
  linkedPollId: z.string().trim().max(80).optional(),
  standalonePoll: standalonePollSchema.nullable().optional(),
  ctaLabel: z.string().trim().max(60).optional(),
  ctaUrl: z.string().trim().max(500).optional(),
  footnote: z.string().trim().max(500).optional(),
})

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireAdminApi(req, "campaigns")
  if ("response" in guard) return guard.response

  const { id } = await context.params
  const campaign = await getEmailCampaignById(id)
  if (!campaign) {
    return NextResponse.json({ error: "Campaña no encontrada" }, { status: 404 })
  }
  return NextResponse.json({ campaign })
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireAdminApi(req, "campaigns", { requireSameOrigin: true })
  if ("response" in guard) return guard.response

  const { id } = await context.params

  try {
    const body = await req.json()
    const parsed = patchCampaignSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      )
    }

    if (parsed.data.action === "duplicate") {
      const duplicated = await duplicateEmailCampaign(id, guard.admin.email)
      if (!duplicated) {
        return NextResponse.json({ error: "Campaña no encontrada" }, { status: 404 })
      }
      return NextResponse.json({ campaign: duplicated }, { status: 201 })
    }

    if (parsed.data.action === "unlock") {
      const unlocked = await unlockStuckCampaign(id)
      if (!unlocked) {
        return NextResponse.json({ error: "Campaña no encontrada" }, { status: 404 })
      }
      return NextResponse.json({ campaign: unlocked })
    }

    if (parsed.data.ctaUrl && !sanitizeCampaignUrl(parsed.data.ctaUrl)) {
      return NextResponse.json(
        { error: "La URL del botón debe ser una ruta interna (/...) o empezar por https://" },
        { status: 400 }
      )
    }
    if (parsed.data.heroImageUrl && !sanitizeCampaignUrl(parsed.data.heroImageUrl)) {
      return NextResponse.json(
        { error: "La URL de la imagen debe ser una ruta interna (/...) o empezar por https://" },
        { status: 400 }
      )
    }

    if (parsed.data.pollMode === "linked" && !parsed.data.linkedPollId) {
      return NextResponse.json(
        { error: "Selecciona una encuesta de /news para vincular" },
        { status: 400 }
      )
    }
    if (parsed.data.pollMode === "standalone" && parsed.data.standalonePoll) {
      const check = validatePollInput(parsed.data.standalonePoll)
      if (!check.ok) {
        return NextResponse.json({ error: check.error }, { status: 400 })
      }
    }

    const { action: _action, ...fields } = parsed.data
    const updated = await updateEmailCampaign(id, fields)
    if (!updated) {
      return NextResponse.json({ error: "Campaña no encontrada" }, { status: 404 })
    }

    return NextResponse.json({ campaign: updated })
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Error al actualizar la campaña"
    return NextResponse.json({ error: msg }, { status: 400 })
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireAdminApi(req, "campaigns", { requireSameOrigin: true })
  if ("response" in guard) return guard.response

  const { id } = await context.params

  try {
    const deleted = await deleteEmailCampaign(id)
    if (!deleted) {
      return NextResponse.json({ error: "Campaña no encontrada" }, { status: 404 })
    }
    return NextResponse.json({ ok: true })
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Error al eliminar la campaña"
    return NextResponse.json({ error: msg }, { status: 400 })
  }
}
