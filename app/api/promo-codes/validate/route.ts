import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/auth"
import {
  validatePromoCodeServer,
  type PromoValidationContext,
} from "@/lib/promo-codes"

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const rawCode = typeof body?.code === "string" ? body.code : ""
    const subtotal = Number(body?.subtotal ?? 0)
    const context: PromoValidationContext =
      body?.context === "subscription" ? "subscription" : "shop"

    // Shop cart validation requires session; subscription preview validation works for both guests and logged-in users
    if (context === "shop") {
      const session = await auth()
      if (!session?.user?.id) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
      }
    }

    const result = await validatePromoCodeServer(rawCode, context, subtotal)
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status })
    }

    return NextResponse.json({
      valid: true,
      code: result.promo.code,
      discountType: result.promo.discountType,
      discountValue: result.promo.discountValue,
      discountAmount: result.promo.discountAmount,
      message: result.promo.message,
    })
  } catch (error) {
    console.error("Error validating promo code:", error)
    return NextResponse.json({ error: "Error validating code" }, { status: 500 })
  }
}
