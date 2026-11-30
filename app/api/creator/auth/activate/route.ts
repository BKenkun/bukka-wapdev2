import { NextRequest, NextResponse } from "next/server"
import { hash } from "bcryptjs"
import { prisma } from "@/lib/prisma"
import {
  setCreatorSessionCookie,
  signCreatorSessionToken,
  verifySameOriginRequest,
} from "@/lib/creator-auth"
import { z } from "zod"

const activateSchema = z.object({
  token: z.string().min(16, "Token inválido"),
  password: z
    .string()
    .min(8, "La contraseña debe tener al menos 8 caracteres")
    .max(128, "La contraseña es demasiado larga"),
})

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token")?.trim()
  if (!token) {
    return NextResponse.json(
      { valid: false, error: "Falta el token de activación" },
      { status: 400 }
    )
  }

  const performer = await prisma.performer.findFirst({
    where: {
      portalInviteToken: token,
      portalInviteExpiresAt: { gt: new Date() },
    },
    select: {
      id: true,
      name: true,
      portalEmail: true,
      profileImage: true,
    },
  })

  if (!performer || !performer.portalEmail) {
    return NextResponse.json(
      {
        valid: false,
        error:
          "Este enlace de invitación no es válido o ha caducado. Solicita uno nuevo a administración.",
      },
      { status: 400 }
    )
  }

  return NextResponse.json({
    valid: true,
    performerName: performer.name,
    portalEmail: performer.portalEmail,
    profileImage: performer.profileImage,
  })
}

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

  const parsed = activateSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Datos inválidos" },
      { status: 400 }
    )
  }

  const performer = await prisma.performer.findFirst({
    where: {
      portalInviteToken: parsed.data.token.trim(),
      portalInviteExpiresAt: { gt: new Date() },
    },
    select: {
      id: true,
      name: true,
      portalEmail: true,
    },
  })

  if (!performer || !performer.portalEmail) {
    return NextResponse.json(
      {
        error:
          "El enlace ha caducado o ya fue utilizado. Pide una nueva invitación a administración.",
      },
      { status: 400 }
    )
  }

  const passwordHash = await hash(parsed.data.password, 12)

  await prisma.performer.update({
    where: { id: performer.id },
    data: {
      portalPassword: passwordHash,
      portalActive: true,
      portalInviteToken: null,
      portalInviteExpiresAt: null,
    },
  })

  const sessionToken = await signCreatorSessionToken(performer.id)
  const res = NextResponse.json({ ok: true, name: performer.name })
  setCreatorSessionCookie(res, sessionToken, req)
  return res
}
