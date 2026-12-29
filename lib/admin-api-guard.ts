import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { hasPermission, type AdminRole, type Permission } from "@/lib/admin-permissions"
import { verifySameOriginRequest } from "@/lib/creator-auth"

export interface AuthorizedAdmin {
  id: string
  email: string
  name: string | null
  adminRole: AdminRole | null
}

export async function requireAdminApi(
  req: NextRequest,
  permission: Permission,
  options?: { requireSameOrigin?: boolean }
): Promise<{ admin: AuthorizedAdmin } | { response: NextResponse }> {
  if (options?.requireSameOrigin && !verifySameOriginRequest(req)) {
    return {
      response: NextResponse.json({ error: "Origen no permitido" }, { status: 403 }),
    }
  }

  const session = await auth()
  if (!session?.user?.id) {
    return {
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    }
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, email: true, name: true, isAdmin: true, adminRole: true },
  })

  if (!user?.isAdmin) {
    return {
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    }
  }

  const role = (user.adminRole as AdminRole | null) ?? "GLOBAL_ADMIN"
  if (!hasPermission(role, permission)) {
    return {
      response: NextResponse.json({ error: "Permisos insuficientes" }, { status: 403 }),
    }
  }

  return {
    admin: {
      id: user.id,
      email: user.email,
      name: user.name,
      adminRole: role,
    },
  }
}
