import { NextRequest, NextResponse } from "next/server"
import { compare } from "bcryptjs"
import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import {
  checkCreatorAuthRateLimit,
  clearCreatorAuthRateLimit,
  getRequestClientIp,
  setCreatorSessionCookie,
  signCreatorSessionToken,
  verifySameOriginRequest,
  type PortalAccountType,
} from "@/lib/creator-auth"
import { z } from "zod"

const loginSchema = z.object({
  email: z.string().email("Email inválido"),
  password: z.string().min(1, "Introduce tu contraseña"),
})

const LOGIN_WINDOW_MS = 15 * 60 * 1000 // 15 minutos
const MAX_ATTEMPTS_PER_ACCOUNT = 8
const MAX_ATTEMPTS_PER_IP = 25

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
  const ip = getRequestClientIp(req)
  const accountKey = `${ip}:${email}`

  const ipLimit = checkCreatorAuthRateLimit({
    bucket: "creator_login_ip",
    key: ip,
    maxAttempts: MAX_ATTEMPTS_PER_IP,
    windowMs: LOGIN_WINDOW_MS,
  })
  if (!ipLimit.allowed) {
    return NextResponse.json(
      {
        error: `Demasiados intentos fallidos. Espera ${Math.ceil(ipLimit.retryAfterSeconds / 60)} min antes de volver a intentarlo.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(ipLimit.retryAfterSeconds) },
      }
    )
  }

  const accountLimit = checkCreatorAuthRateLimit({
    bucket: "creator_login_account",
    key: accountKey,
    maxAttempts: MAX_ATTEMPTS_PER_ACCOUNT,
    windowMs: LOGIN_WINDOW_MS,
  })
  if (!accountLimit.allowed) {
    return NextResponse.json(
      {
        error: `Demasiados intentos para este email. Espera ${Math.ceil(accountLimit.retryAfterSeconds / 60)} min o restablece tu contraseña.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(accountLimit.retryAfterSeconds) },
      }
    )
  }

  await ensureDbSchemaSynced()

  let accountType: PortalAccountType = "performer"
  let account: {
    id: string
    name: string
    portalActive: boolean
    portalPassword: string | null
  } | null = await prisma.performer.findFirst({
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

  if (!account) {
    const affiliate = await prisma.affiliateAccount.findFirst({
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
    if (affiliate) {
      accountType = "partner"
      account = affiliate
    }
  }

  if (!account || !account.portalPassword) {
    return NextResponse.json(
      { error: "Email o contraseña incorrectos" },
      { status: 401 }
    )
  }

  const valid = await compare(parsed.data.password, account.portalPassword)
  if (!valid) {
    return NextResponse.json(
      { error: "Email o contraseña incorrectos" },
      { status: 401 }
    )
  }

  if (!account.portalActive) {
    return NextResponse.json(
      { error: "Tu acceso al portal está desactivado. Contacta con administración." },
      { status: 403 }
    )
  }

  clearCreatorAuthRateLimit("creator_login_account", accountKey)

  const token = await signCreatorSessionToken(account.id, accountType)
  const res = NextResponse.json({
    ok: true,
    name: account.name,
    accountType,
  })
  setCreatorSessionCookie(res, token, req)
  return res
}
