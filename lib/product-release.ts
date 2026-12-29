import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { createAdminNotification } from "@/lib/admin-notifications"
import { broadcastProductRelease } from "@/lib/release-broadcast"
import { sendTemplateEmail, ProductAvailableTemplate } from "@/lib/email"
import {
  getProductReleaseSchedule,
  isProductDueForRelease,
} from "@/lib/product-status"

const RELEASE_CHECK_THROTTLE_MS = 15_000
const PRODUCT_NOTIFY_KEY_PREFIX = "product_notify:"

let lastReleaseCheckAt = 0
let inFlightReleaseCheck: Promise<ProductReleaseSummary> | null = null

export interface ProductReleaseSummary {
  checked: boolean
  releasedCount: number
  notifiedEmails: number
}

export interface ProductNotifySubscriber {
  userId: string
  email: string
  name: string | null
  createdAt: string
}

function getNotifyKey(productId: string): string {
  return `${PRODUCT_NOTIFY_KEY_PREFIX}${productId}`
}

export async function getProductNotifySubscribers(
  productId: string
): Promise<ProductNotifySubscriber[]> {
  try {
    const setting = await prisma.siteSettings.findUnique({
      where: { key: getNotifyKey(productId) },
    })
    if (!setting?.value || !Array.isArray(setting.value)) return []
    return (setting.value as unknown[]).filter(
      (entry): entry is ProductNotifySubscriber =>
        Boolean(
          entry &&
            typeof entry === "object" &&
            typeof (entry as ProductNotifySubscriber).userId === "string" &&
            typeof (entry as ProductNotifySubscriber).email === "string"
        )
    )
  } catch (error) {
    console.error(`[ProductNotify] Failed reading subscribers for ${productId}:`, error)
    return []
  }
}

export async function isUserSubscribedToProductNotify(
  productId: string,
  userId: string
): Promise<boolean> {
  const subs = await getProductNotifySubscribers(productId)
  return subs.some((s) => s.userId === userId)
}

export async function toggleProductNotifySubscription(
  productId: string,
  user: { id: string; email: string; name: string | null }
): Promise<{ subscribed: boolean; count: number }> {
  const key = getNotifyKey(productId)
  const existing = await getProductNotifySubscribers(productId)
  const already = existing.some((s) => s.userId === user.id)

  const next = already
    ? existing.filter((s) => s.userId !== user.id)
    : [
        ...existing,
        {
          userId: user.id,
          email: user.email,
          name: user.name,
          createdAt: new Date().toISOString(),
        },
      ]

  await prisma.siteSettings.upsert({
    where: { key },
    create: {
      key,
      value: next as unknown as Prisma.InputJsonValue,
    },
    update: {
      value: next as unknown as Prisma.InputJsonValue,
    },
  })

  return { subscribed: !already, count: next.length }
}

async function notifyProductSubscribers(product: {
  id: string
  slug: string
  name: string
  description: string | null
  price: number
  imageUrl: string | null
  categoryName: string | null
  performerNames: string | null
}): Promise<number> {
  const subscribers = await getProductNotifySubscribers(product.id)
  if (subscribers.length === 0) return 0

  let sentCount = 0
  const remaining: ProductNotifySubscriber[] = []

  for (const sub of subscribers) {
    if (!sub.email) continue
    try {
      const result = await sendTemplateEmail({
        to: sub.email,
        template: "product/available",
        subjectVariables: {
          productName: product.name,
        },
        react: ProductAvailableTemplate({
          subscriberName: sub.name,
          productName: product.name,
          productSlug: product.slug,
          description: product.description,
          price: product.price,
          imageUrl: product.imageUrl,
          categoryName: product.categoryName,
          performerNames: product.performerNames,
        }),
        metadata: {
          productId: product.id,
          productSlug: product.slug,
          userId: sub.userId,
          source: "product_notify_me",
        },
      })
      if (result.success) {
        sentCount++
      } else {
        remaining.push(sub)
      }
    } catch (error) {
      console.error(`Failed notifying ${sub.email} for product ${product.slug}:`, error)
      remaining.push(sub)
    }
  }

  try {
    const key = getNotifyKey(product.id)
    if (remaining.length === 0) {
      await prisma.siteSettings.deleteMany({ where: { key } })
    } else {
      await prisma.siteSettings.upsert({
        where: { key },
        create: { key, value: remaining as unknown as Prisma.InputJsonValue },
        update: { value: remaining as unknown as Prisma.InputJsonValue },
      })
    }
  } catch (err) {
    console.error(`[ProductNotify] Failed clearing notify queue for ${product.id}:`, err)
  }

  return sentCount
}

async function runDueProductsRelease(
  awaitNotifications: boolean
): Promise<ProductReleaseSummary> {
  const now = new Date()
  const nowMs = now.getTime()

  // Find DRAFT products that have metadata (scheduled products live in DRAFT until due)
  const draftCandidates = await prisma.product.findMany({
    where: {
      status: "DRAFT",
      metadata: { not: Prisma.JsonNull },
    },
    select: {
      id: true,
      slug: true,
      name: true,
      description: true,
      price: true,
      images: true,
      status: true,
      metadata: true,
      performers: {
        include: { performer: { select: { name: true } } },
      },
      ProductToCategory: {
        include: { ShopCategory: { select: { name: true } } },
        take: 1,
      },
    },
  })

  const dueProducts = draftCandidates.filter((p) =>
    isProductDueForRelease(p, nowMs)
  )

  let releasedCount = 0
  let notifiedEmails = 0

  for (const product of dueProducts) {
    const currentMeta =
      product.metadata && typeof product.metadata === "object" && !Array.isArray(product.metadata)
        ? ({ ...(product.metadata as Record<string, unknown>) })
        : {}
    const schedule = getProductReleaseSchedule(currentMeta)

    const nextMeta: Record<string, unknown> = {
      ...currentMeta,
      releaseSchedule: {
        scheduled: false,
        releaseDate: schedule?.releaseDate ?? now.toISOString(),
        publishedAt: now.toISOString(),
        previewWindowDays: schedule?.previewWindowDays ?? 10,
      },
    }

    // Atomic claim: only promote if still DRAFT
    const claimed = await prisma.product.updateMany({
      where: {
        id: product.id,
        status: "DRAFT",
      },
      data: {
        status: "ACTIVE",
        metadata: nextMeta as Prisma.InputJsonValue,
      },
    })

    if (claimed.count !== 1) {
      continue
    }

    releasedCount++

    const performerNames =
      product.performers.map((p) => p.performer.name).join(" & ") || null
    const categoryName =
      product.ProductToCategory[0]?.ShopCategory.name || null

    await createAdminNotification({
      type: "SYSTEM",
      title: "Producto lanzado",
      message: `${product.name} ya está activo y disponible en la tienda.`,
      relatedUrl: `/admin/products/${product.id}`,
    })

    const notifyPayload = {
      id: product.id,
      slug: product.slug,
      name: product.name,
      description: product.description,
      price: Number(product.price),
      imageUrl: product.images[0] || null,
      categoryName,
      performerNames,
    }

    const broadcastPayload = {
      id: product.id,
      slug: product.slug,
      name: product.name,
      description: product.description,
      price: product.price,
      imageUrl: product.images[0] || null,
      categoryName,
      performerNames,
    }

    const dispatchAll = async () => {
      const [directCount] = await Promise.all([
        notifyProductSubscribers(notifyPayload),
        broadcastProductRelease(broadcastPayload).catch((err) => {
          console.error(`Broadcast error for scheduled product ${product.slug}:`, err)
          return null
        }),
      ])
      return directCount
    }

    if (awaitNotifications) {
      notifiedEmails += await dispatchAll()
    } else {
      void dispatchAll().catch((err) => {
        console.error(`Background product release error for ${product.slug}:`, err)
      })
    }
  }

  return { checked: true, releasedCount, notifiedEmails }
}

/**
 * Checks for scheduled products whose releaseDate has arrived, atomically activates them,
 * and dispatches "Notify Me" + release broadcast emails.
 * Throttled for safe invocation inside SSR renders and API routes.
 */
export async function releaseDueProducts(options?: {
  force?: boolean
  awaitNotifications?: boolean
}): Promise<ProductReleaseSummary> {
  const force = options?.force ?? false
  const awaitNotifications = options?.awaitNotifications ?? false
  const nowMs = Date.now()

  if (!force && nowMs - lastReleaseCheckAt < RELEASE_CHECK_THROTTLE_MS) {
    return { checked: false, releasedCount: 0, notifiedEmails: 0 }
  }

  if (inFlightReleaseCheck) {
    return inFlightReleaseCheck
  }

  lastReleaseCheckAt = nowMs
  inFlightReleaseCheck = runDueProductsRelease(awaitNotifications)
    .catch((error) => {
      console.error("Error releasing due products:", error)
      return { checked: false, releasedCount: 0, notifiedEmails: 0 }
    })
    .finally(() => {
      inFlightReleaseCheck = null
    })

  return inFlightReleaseCheck
}
