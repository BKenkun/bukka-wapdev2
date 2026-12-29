import { NextRequest, NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/admin-api-guard"
import { executeCampaignSend } from "@/lib/email-campaigns"

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireAdminApi(req, "campaigns", { requireSameOrigin: true })
  if ("response" in guard) return guard.response

  const { id } = await context.params

  try {
    const body = (await req.json().catch(() => null)) as { retryFailedOnly?: boolean } | null
    const retryFailedOnly = body?.retryFailedOnly === true
    const campaign = await executeCampaignSend(id, { retryFailedOnly })
    return NextResponse.json({ campaign })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Error al enviar la campaña"
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
