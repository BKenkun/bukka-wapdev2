import { NextResponse } from "next/server"
import { getPublicRecaptchaConfig } from "@/lib/recaptcha"

export const dynamic = "force-dynamic"

/**
 * Devuelve únicamente la configuración pública de reCAPTCHA (siteKey y modo)
 * desde variables de entorno en tiempo de ejecución, de modo que el cliente
 * funcione aunque NEXT_PUBLIC_RECAPTCHA_SITE_KEY no estuviera presente al compilar.
 */
export async function GET() {
  const config = getPublicRecaptchaConfig()
  return NextResponse.json(config, {
    headers: {
      "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
    },
  })
}
