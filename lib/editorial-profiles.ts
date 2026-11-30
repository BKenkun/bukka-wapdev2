import { randomBytes } from "crypto"
import { prisma } from "@/lib/prisma"

export const VIRTUAL_PROFILE_LOCKED_PASSWORD = "!VIRTUAL_PROFILE_NO_LOGIN!"

/**
 * Garantiza un perfil editorial bloqueado (User con isVirtualProfile=true y sin login posible)
 * asociado a una Performer para que el Admin pueda publicar comentarios/respuestas como esa actriz
 * sin tocar ni mezclar jamás su portal aislado /creadoras.
 */
export async function getOrCreateEditorialPerformerUser(
  performerId: string
): Promise<{ userId: string; performerName: string; performerSlug: string } | null> {
  const performer = await prisma.performer.findUnique({
    where: { id: performerId },
    select: {
      id: true,
      name: true,
      slug: true,
      profileImage: true,
      verified: true,
      userId: true,
    },
  })

  if (!performer) return null

  if (performer.userId) {
    await prisma.user.update({
      where: { id: performer.userId },
      data: {
        name: performer.name,
        image: performer.profileImage,
        isPerformer: true,
        isVerified: performer.verified,
      },
    })
    return {
      userId: performer.userId,
      performerName: performer.name,
      performerSlug: performer.slug,
    }
  }

  const uniqueSuffix = randomBytes(4).toString("hex")
  const safeSlug = (performer.slug || "actriz")
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "")
    .slice(0, 32)
  const internalEmail = `editorial+${safeSlug}-${uniqueSuffix}@internal.bukkakery.local`

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        email: internalEmail,
        password: VIRTUAL_PROFILE_LOCKED_PASSWORD,
        name: performer.name,
        image: performer.profileImage,
        isPerformer: true,
        isVirtualProfile: true,
        isVerified: performer.verified,
        isAdmin: false,
      },
      select: { id: true },
    })

    await tx.performer.update({
      where: { id: performer.id },
      data: { userId: created.id },
    })

    return created
  })

  return {
    userId: user.id,
    performerName: performer.name,
    performerSlug: performer.slug,
  }
}
