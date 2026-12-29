import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { requireAdminApi } from "@/lib/admin-api-guard"
import {
  CAMPAIGN_SEGMENTS,
  createEmailCampaign,
  listEmailCampaigns,
  sanitizeCampaignUrl,
} from "@/lib/email-campaigns"
import {
  getEditorialPollBySource,
  getPollPublicState,
  listNewsPollsForAdmin,
  validatePollInput,
  type PollPublicState,
} from "@/lib/editorial-polls"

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

const campaignInputSchema = z.object({
  name: z.string().trim().min(1, "El nombre interno es obligatorio").max(120),
  segment: z.enum([
    "newsletter_subscribers",
    "all_users",
    "active_members",
    "free_users",
    "all_contacts",
  ]),
  subject: z.string().trim().min(1, "El asunto es obligatorio").max(160),
  previewText: z.string().trim().max(220).optional().default(""),
  eyebrow: z.string().trim().max(60).optional().default(""),
  heroImageUrl: z.string().trim().max(500).optional().default(""),
  heading: z.string().trim().min(1, "El titular es obligatorio").max(160),
  bodyText: z.string().trim().min(1, "El cuerpo del mensaje es obligatorio").max(8000),
  highlightTitle: z.string().trim().max(120).optional().default(""),
  highlightBody: z.string().trim().max(600).optional().default(""),
  promoCode: z.string().trim().max(40).optional().default(""),
  promoCodeNote: z.string().trim().max(200).optional().default(""),
  pollMode: z.enum(["none", "linked", "standalone"]).optional().default("none"),
  linkedPollId: z.string().trim().max(80).optional().default(""),
  standalonePoll: standalonePollSchema.nullable().optional(),
  ctaLabel: z.string().trim().max(60).optional().default(""),
  ctaUrl: z.string().trim().max(500).optional().default(""),
  footnote: z.string().trim().max(500).optional().default(""),
})

export async function GET(req: NextRequest) {
  const guard = await requireAdminApi(req, "campaigns")
  if ("response" in guard) return guard.response

  try {
    const [campaigns, promoCodes, landingsRow, newsPolls] = await Promise.all([
      listEmailCampaigns(),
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
      prisma.siteSettings.findUnique({
        where: { key: "campaign_landings" },
        select: { value: true },
      }),
      listNewsPollsForAdmin(),
    ])

    const campaignPolls: Record<string, PollPublicState> = {}
    await Promise.all(
      campaigns
        .filter((c) => c.pollMode === "standalone")
        .map(async (c) => {
          const poll = await getEditorialPollBySource("campaign", c.id)
          if (poll) {
            campaignPolls[c.id] = await getPollPublicState(poll)
          }
        })
    )

    const rawLandings = Array.isArray(landingsRow?.value) ? landingsRow.value : []
    const publishedLandings = rawLandings
      .filter(
        (l): l is { slug: string; title: string; status: string } =>
          Boolean(
            l &&
              typeof l === "object" &&
              typeof (l as { slug?: unknown }).slug === "string" &&
              (l as { status?: unknown }).status === "published"
          )
      )
      .map((l) => ({
        slug: l.slug,
        title: typeof l.title === "string" ? l.title : l.slug,
        url: `/oferta/${l.slug}`,
      }))

    return NextResponse.json({
      campaigns,
      segments: CAMPAIGN_SEGMENTS,
      promoCodes: promoCodes.map((p) => ({
        ...p,
        discountValue: Number(p.discountValue),
      })),
      publishedLandings,
      newsPolls,
      campaignPolls,
      adminEmail: guard.admin.email,
    })
  } catch (error) {
    console.error("[AdminCampaigns] GET error:", error)
    return NextResponse.json(
      { error: "Error al cargar las campañas" },
      { status: 500 }
    )
  }
}

export async function POST(req: NextRequest) {
  const guard = await requireAdminApi(req, "campaigns", { requireSameOrigin: true })
  if ("response" in guard) return guard.response

  try {
    const body = await req.json()
    const parsed = campaignInputSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Datos inválidos" },
        { status: 400 }
      )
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
    if (parsed.data.pollMode === "standalone") {
      if (!parsed.data.standalonePoll) {
        return NextResponse.json(
          { error: "Completa la pregunta y opciones de la encuesta" },
          { status: 400 }
        )
      }
      const check = validatePollInput(parsed.data.standalonePoll)
      if (!check.ok) {
        return NextResponse.json({ error: check.error }, { status: 400 })
      }
    }

    const campaign = await createEmailCampaign(parsed.data, guard.admin.email)
    return NextResponse.json({ campaign }, { status: 201 })
  } catch (error) {
    console.error("[AdminCampaigns] POST error:", error)
    return NextResponse.json(
      { error: "Error al crear la campaña" },
      { status: 500 }
    )
  }
}
