import { NextResponse } from "next/server"
import { getAgeVerificationSettings } from "@/lib/age-verification"

// GET - Obtener configuración de verificación de edad (público)
export async function GET() {
  const settings = await getAgeVerificationSettings()
  return NextResponse.json(settings)
}
