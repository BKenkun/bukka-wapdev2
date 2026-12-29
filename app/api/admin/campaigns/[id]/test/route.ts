import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { requireAdminApi } from "@/lib/admin-api-guard"
import {
  getEmailCampaignById,
  sendCampaignTestEmail,
} from "@/lib/email-campaigns"

const testSendSchema = z.object({
  email: z.string().trim().email("Introduce un correo electrónico válido"),
})

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireAdminApi(req, "campaigns", { requireSameOrigin: true })
  if ("response" in guard) return guard.response

  const { id } = await context.params

  try {
    const body = await req.json()
    const parsed = testSendSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Correo inválido" },
        { status: 400 }
      )
    }

    const campaign = await getEmailCampaignById(id)
    if (!campaign) {
      return NextResponse.json({ error: "Campaña no encontrada" }, { status: 404 })
    }

    const result = await sendCampaignTestEmail(campaign, parsed.data.email)
    if (!result.success) {
      return NextResponse.json(
        { error: "No se pudo enviar el correo de prueba. Revisa la configuración de correo." },
        { status: 502 }
      )
    }

    return NextResponse.json({ ok: true, sentTo: parsed.data.email })
  } catch (error) {
    console.error("[AdminCampaigns] Test send error:", error)
    return NextResponse.json(
      { error: "Error al enviar correo de prueba" },
      { status: 500 }
    )
  }
}
