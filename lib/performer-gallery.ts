import { prisma } from "@/lib/prisma"
import type { AdminLoginGalleryCandidate } from "@/components/admin-login-gallery"

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

function isValidImageUrl(url: unknown): url is string {
  if (typeof url !== "string") return false
  const trimmed = url.trim()
  if (!trimmed) return false
  return (
    trimmed.startsWith("/") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://")
  )
}

/**
 * Fetches a randomized list of performer photographs for split-screen
 * authentication galleries (Admin login, Affiliate/Creator login & activation),
 * preferring variety across distinct performers.
 */
export async function getRandomPerformerGalleryCandidates(
  limit = 8
): Promise<AdminLoginGalleryCandidate[]> {
  try {
    const [photos, performers] = await Promise.all([
      prisma.performerPhoto.findMany({
        take: Math.max(limit * 6, 48),
        orderBy: { createdAt: "desc" },
        select: {
          imageUrl: true,
          caption: true,
          performer: {
            select: {
              name: true,
              slug: true,
            },
          },
        },
      }),
      prisma.performer.findMany({
        take: Math.max(limit * 4, 32),
        orderBy: { videoCount: "desc" },
        select: {
          name: true,
          slug: true,
          coverImage: true,
          profileImage: true,
          galleryImages: true,
        },
      }),
    ])

    const seenUrls = new Set<string>()
    const pool: AdminLoginGalleryCandidate[] = []

    const pushCandidate = (candidate: AdminLoginGalleryCandidate) => {
      const normalized = candidate.imageUrl.trim()
      if (!isValidImageUrl(normalized) || seenUrls.has(normalized)) return
      seenUrls.add(normalized)
      pool.push({
        ...candidate,
        imageUrl: normalized,
      })
    }

    for (const photo of photos) {
      if (photo.performer?.name && isValidImageUrl(photo.imageUrl)) {
        pushCandidate({
          imageUrl: photo.imageUrl,
          performerName: photo.performer.name,
          performerSlug: photo.performer.slug,
          caption: photo.caption,
        })
      }
    }

    for (const performer of performers) {
      if (Array.isArray(performer.galleryImages)) {
        for (const img of performer.galleryImages) {
          if (isValidImageUrl(img)) {
            pushCandidate({
              imageUrl: img,
              performerName: performer.name,
              performerSlug: performer.slug,
            })
          }
        }
      }
      if (isValidImageUrl(performer.coverImage)) {
        pushCandidate({
          imageUrl: performer.coverImage,
          performerName: performer.name,
          performerSlug: performer.slug,
        })
      }
      if (isValidImageUrl(performer.profileImage)) {
        pushCandidate({
          imageUrl: performer.profileImage,
          performerName: performer.name,
          performerSlug: performer.slug,
        })
      }
    }

    if (pool.length === 0) return []

    const shuffled = shuffleArray(pool)
    const selected: AdminLoginGalleryCandidate[] = []
    const usedPerformers = new Set<string>()

    // First pass: maximize distinct performers
    for (const item of shuffled) {
      if (selected.length >= limit) break
      const key = item.performerSlug || item.performerName
      if (!usedPerformers.has(key)) {
        usedPerformers.add(key)
        selected.push(item)
      }
    }

    // Second pass: fill remaining slots if fewer unique performers than limit
    if (selected.length < limit) {
      const selectedUrls = new Set(selected.map((s) => s.imageUrl))
      for (const item of shuffled) {
        if (selected.length >= limit) break
        if (!selectedUrls.has(item.imageUrl)) {
          selectedUrls.add(item.imageUrl)
          selected.push(item)
        }
      }
    }

    return selected
  } catch (error) {
    console.error("Error fetching random performer gallery candidates:", error)
    return []
  }
}
