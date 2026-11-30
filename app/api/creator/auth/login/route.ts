import { NextRequest, NextResponse } from "next/server"
import { compare } from "bcryptjs"
import { prisma } from "@/lib/prisma"
import {
  setCreatorSessionCookie,
  signCreatorSessionToken,
  verifySameOriginRequest,
} from "@/lib/creator-auth"
import { z } from "zod"

const loginSchema = z.object({
  email: z.string().email("Email inválido"),
  password: z.string().min(1, "Introduce tu contraseña"),
})

export async function POST(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json({ error: "Origen no permitido" }, { status: 403 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 })
  }

  const parsed = loginSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Credenciales inválidas" },
      { status: 400 }
    )
  }

  const email = parsed.data.email.trim().toLowerCase()
  const performer = await prisma.performer.findFirst({
    where: {
      portalEmail: { equals: email, mode: "insensitive" },
    },
    select: {
      id: true,
      name: true,
      portalActive: true,
      portalPassword: true,
    },
  })

  if (!performer || !performer.portalPassword) {
    return NextResponse.json(
      { error: "Email o contraseña incorrectos" },
      { status: 401 }
    )
  }

  if (!performer.portalActive) {
    return NextResponse.json(
      { error: "Tu acceso al portal está desactivado. Contacta con administración." },
      { status: 403 }
    )
  }

  const valid = await compare(parsed.data.password, performer.portalPassword)
  if (!valid) {
    return NextResponse.json(
      { error: "Email o contraseña incorrectos" },
      { status: 401 }
    )
  }

  const token = await signCreatorSessionToken(performer.id)
  const res = NextResponse.json({ ok: true, name: performer.name })
  setCreatorSessionCookie(res, token, req)
  return res
}
