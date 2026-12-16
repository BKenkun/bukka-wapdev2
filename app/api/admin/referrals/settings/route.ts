import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/auth"
import { hasPermission, type AdminRole } from "@/lib/admin-permissions"
import { getReferralSettings, saveReferralSettings } from "@/lib/referral-settings"
import { z } from "zod"

const patchSchema = z.object({
  minPayoutAmount: z.number().min(0).max(10000).optional(),
  warrantyHoldDays: z.number().int().min(0).max(90).optional(),
})

export async function GET() {
  const session = await auth()
  const role = session?.user?.adminRole as AdminRole | null
  if (!session?.user?.id || !hasPermission(role, "referrals")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  const settings = await getReferralSettings()
  return NextResponse.json({ settings })
}

export async function PATCH(req: NextRequest) {
  const session = await auth()
  const role = session?.user?.adminRole as AdminRole | null
  if (!session?.user?.id || !hasPermission(role, "referrals")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 })
  }

  const parsed = patchSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Configuración inválida" },
      { status: 400 }
    )
  }

  const settings = await saveReferralSettings({
    minPayoutAmount: parsed.data.minPayoutAmount,
    warrantyHoldDays: parsed.data.warrantyHoldDays,
  })
  return NextResponse.json({ settings })
}
