import { prisma } from "@/lib/prisma"
import { createAdminNotification } from "@/lib/admin-notifications"
import { sanitizeForumHtml } from "@/lib/forum-rich-text"
import {
  sendTemplateEmail,
  VideoAvailableTemplate,
  PerformerAvailableTemplate,
  ProductAvailableTemplate,
  filterEligibleEmails,
  type EmailPreferenceCategory,
} from "@/lib/email"

import {
  RELEASE_AUTOMATION_SETTINGS_KEY,
  DEFAULT_RELEASE_AUTOMATION_SETTINGS,
  type ReleaseAutomationSettings,
  type ReleaseChannelConfig,
} from "@/lib/release-automation-types"

export {
  RELEASE_AUTOMATION_SETTINGS_KEY,
  DEFAULT_RELEASE_AUTOMATION_SETTINGS,
  type ReleaseAutomationSettings,
  type ReleaseChannelConfig,
}

const RELEASE_LEDGER_SETTINGS_KEY = "release_broadcast_ledger"
const MAX_LEDGER_KEYS = 500
const EMAIL_BATCH_SIZE = 10
const inFlightBroadcasts = new Set<string>()

export interface ReleaseBroadcastResult {
  newsPostId: string | null
  forumPostId: string | null
  notifyMeEmails: number
  newsletterEmails: number
  skipped?: boolean
}

function mergeChannelConfig(
  defaults: ReleaseChannelConfig,
  partial?: Partial<ReleaseChannelConfig>
): ReleaseChannelConfig {
  return {
    enabled: partial?.enabled ?? defaults.enabled,
    publishNews: partial?.publishNews ?? defaults.publishNews,
    publishForum: partial?.publishForum ?? defaults.publishForum,
    notifySubscribers: partial?.notifySubscribers ?? defaults.notifySubscribers,
    notifyNewsletter: partial?.notifyNewsletter ?? defaults.notifyNewsletter,
  }
}

export async function getReleaseAutomationSettings(): Promise<ReleaseAutomationSettings> {
  try {
    const setting = await prisma.siteSettings.findUnique({
      where: { key: RELEASE_AUTOMATION_SETTINGS_KEY },
    })

    if (setting?.value && typeof setting.value === "object") {
      const saved = setting.value as Partial<ReleaseAutomationSettings>
      return {
        enabled: saved.enabled ?? DEFAULT_RELEASE_AUTOMATION_SETTINGS.enabled,
        newsCategoryId: saved.newsCategoryId ?? null,
        forumCategoryId: saved.forumCategoryId ?? null,
        authorUserId: saved.authorUserId ?? null,
        pinForumAnnouncement:
          saved.pinForumAnnouncement ?? DEFAULT_RELEASE_AUTOMATION_SETTINGS.pinForumAnnouncement,
        videos: mergeChannelConfig(DEFAULT_RELEASE_AUTOMATION_SETTINGS.videos, saved.videos),
        performers: mergeChannelConfig(
          DEFAULT_RELEASE_AUTOMATION_SETTINGS.performers,
          saved.performers
        ),
        products: mergeChannelConfig(DEFAULT_RELEASE_AUTOMATION_SETTINGS.products, saved.products),
      }
    }
  } catch (error) {
    console.error("[release-broadcast] Failed to load settings:", error)
  }

  return DEFAULT_RELEASE_AUTOMATION_SETTINGS
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

function stripHtmlTags(text: string): string {
  return text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
}

function truncateText(text: string, maxLength: number): string {
  const clean = stripHtmlTags(text)
  if (clean.length <= maxLength) return clean
  return `${clean.slice(0, maxLength - 3).trim()}...`
}

function getAppBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || "https://bukkakery.com").replace(/\/+$/, "")
}

async function resolveAnnouncementAuthorId(preferredUserId?: string | null): Promise<string | null> {
  if (preferredUserId) {
    const existing = await prisma.user.findUnique({
      where: { id: preferredUserId },
      select: { id: true },
    })
    if (existing) return existing.id
  }

  const adminUser = await prisma.user.findFirst({
    where: { isAdmin: true },
    orderBy: [{ isFounder: "desc" }, { createdAt: "asc" }],
    select: { id: true },
  })
  if (adminUser) return adminUser.id

  const fallbackUser = await prisma.user.findFirst({
    orderBy: { createdAt: "asc" },
    select: { id: true },
  })
  return fallbackUser?.id ?? null
}

async function resolveNewsAnnouncementsCategoryId(
  preferredCategoryId?: string | null
): Promise<string | null> {
  if (preferredCategoryId) {
    const existing = await prisma.blogCategory.findUnique({
      where: { id: preferredCategoryId },
      select: { id: true },
    })
    if (existing) return existing.id
  }

  const existingBySlug = await prisma.blogCategory.findFirst({
    where: {
      slug: { in: ["announcements", "anuncios", "releases", "novedades"] },
    },
    select: { id: true },
  })
  if (existingBySlug) return existingBySlug.id

  try {
    const created = await prisma.blogCategory.create({
      data: {
        slug: "announcements",
        name: "Announcements",
        description: "Official Bukkakery release announcements, new scenes, performers, and drops.",
        order: 0,
      },
      select: { id: true },
    })
    return created.id
  } catch {
    const retry = await prisma.blogCategory.findUnique({
      where: { slug: "announcements" },
      select: { id: true },
    })
    return retry?.id ?? null
  }
}

async function resolveForumAnnouncementsCategoryId(
  preferredCategoryId?: string | null
): Promise<string | null> {
  if (preferredCategoryId) {
    const existing = await prisma.forumCategory.findUnique({
      where: { id: preferredCategoryId },
      select: { id: true },
    })
    if (existing) return existing.id
  }

  const existingBySlug = await prisma.forumCategory.findFirst({
    where: {
      slug: { in: ["announcements", "anuncios", "releases", "news"] },
    },
    select: { id: true },
  })
  if (existingBySlug) return existingBySlug.id

  try {
    const created = await prisma.forumCategory.create({
      data: {
        slug: "announcements",
        name: "Announcements",
        description: "Official Bukkakery announcements, new video drops, performer debuts, and shop releases.",
        order: 0,
      },
      select: { id: true },
    })
    return created.id
  } catch {
    const retry = await prisma.forumCategory.findUnique({
      where: { slug: "announcements" },
      select: { id: true },
    })
    return retry?.id ?? null
  }
}

async function hasBroadcastBeenSent(ledgerKey: string): Promise<boolean> {
  try {
    const setting = await prisma.siteSettings.findUnique({
      where: { key: RELEASE_LEDGER_SETTINGS_KEY },
    })
    const keys =
      setting?.value &&
      typeof setting.value === "object" &&
      Array.isArray((setting.value as { keys?: unknown }).keys)
        ? ((setting.value as { keys: string[] }).keys)
        : []
    return keys.includes(ledgerKey)
  } catch {
    return false
  }
}

async function markBroadcastSent(ledgerKey: string): Promise<void> {
  try {
    const setting = await prisma.siteSettings.findUnique({
      where: { key: RELEASE_LEDGER_SETTINGS_KEY },
    })
    const existingKeys =
      setting?.value &&
      typeof setting.value === "object" &&
      Array.isArray((setting.value as { keys?: unknown }).keys)
        ? ((setting.value as { keys: string[] }).keys)
        : []

    if (existingKeys.includes(ledgerKey)) return
    const nextKeys = [...existingKeys, ledgerKey].slice(-MAX_LEDGER_KEYS)

    await prisma.siteSettings.upsert({
      where: { key: RELEASE_LEDGER_SETTINGS_KEY },
      update: { value: { keys: nextKeys } },
      create: { key: RELEASE_LEDGER_SETTINGS_KEY, value: { keys: nextKeys } },
    })
  } catch (error) {
    console.error("[release-broadcast] Failed to persist broadcast ledger:", error)
  }
}

async function collectNewsletterRecipients(
  excludeEmails: Set<string>,
  category: EmailPreferenceCategory
): Promise<Array<{ email: string; name: string | null }>> {
  const [newsletterSubs, optInUsers] = await Promise.all([
    prisma.newsletterSubscriber.findMany({
      where: { isActive: true },
      select: { email: true },
    }),
    prisma.user.findMany({
      where: {
        isVirtualProfile: false,
        notifyEmail: true,
        notifyNewContent: true,
      },
      select: { email: true, name: true },
    }),
  ])

  const recipientMap = new Map<string, { email: string; name: string | null }>()

  for (const user of optInUsers) {
    const normalized = user.email?.trim().toLowerCase()
    if (!normalized || excludeEmails.has(normalized)) continue
    recipientMap.set(normalized, { email: user.email.trim(), name: user.name })
  }

  for (const sub of newsletterSubs) {
    const normalized = sub.email?.trim().toLowerCase()
    if (!normalized || excludeEmails.has(normalized) || recipientMap.has(normalized)) continue
    recipientMap.set(normalized, { email: sub.email.trim(), name: null })
  }

  const eligible = await filterEligibleEmails(Array.from(recipientMap.keys()), category)
  return Array.from(recipientMap.entries())
    .filter(([normalized]) => eligible.has(normalized))
    .map(([, recipient]) => recipient)
}

async function sendInBatches<T>(
  items: T[],
  batchSize: number,
  worker: (item: T) => Promise<boolean>
): Promise<number> {
  let sent = 0
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize)
    const results = await Promise.all(
      batch.map((item) => worker(item).catch(() => false))
    )
    sent += results.filter(Boolean).length
  }
  return sent
}

async function publishNewsAnnouncement(params: {
  slug: string
  title: string
  excerpt: string
  htmlContent: string
  featuredImage?: string | null
  authorId: string
  categoryId: string | null
}): Promise<string | null> {
  const existing = await prisma.blogPost.findUnique({
    where: { slug: params.slug },
    select: { id: true },
  })
  if (existing) return null

  try {
    const created = await prisma.blogPost.create({
      data: {
        slug: params.slug,
        title: params.title,
        excerpt: params.excerpt,
        content: params.htmlContent,
        featuredImage: params.featuredImage || null,
        authorId: params.authorId,
        categoryId: params.categoryId,
        type: "ANNOUNCEMENT",
        status: "PUBLISHED",
        publishedAt: new Date(),
      },
      select: { id: true },
    })
    return created.id
  } catch (error) {
    console.error(`[release-broadcast] Could not create news post ${params.slug}:`, error)
    return null
  }
}

async function publishForumAnnouncement(params: {
  title: string
  htmlContent: string
  releasePath: string
  authorId: string
  categoryId: string
  isPinned: boolean
}): Promise<string | null> {
  const existing = await prisma.forumPost.findFirst({
    where: {
      categoryId: params.categoryId,
      content: { contains: params.releasePath },
    },
    select: { id: true },
  })
  if (existing) return null

  try {
    const sanitized = sanitizeForumHtml(params.htmlContent)
    const created = await prisma.forumPost.create({
      data: {
        title: params.title,
        content: sanitized,
        authorId: params.authorId,
        categoryId: params.categoryId,
        isPinned: params.isPinned,
      },
      select: { id: true },
    })
    return created.id
  } catch (error) {
    console.error(`[release-broadcast] Could not create forum topic for ${params.releasePath}:`, error)
    return null
  }
}

// ============================================================================
// 1. VIDEO RELEASE BROADCAST
// ============================================================================

export interface BroadcastVideoInput {
  id: string
  slug: string
  title: string
  description?: string | null
  thumbnailUrl?: string | null
  performerNames?: string | null
  categoryName?: string | null
}

export async function broadcastVideoRelease(
  video: BroadcastVideoInput,
  options?: { authorUserId?: string | null }
): Promise<ReleaseBroadcastResult> {
  const lockKey = `video:${video.id}`
  if (inFlightBroadcasts.has(lockKey)) {
    return { newsPostId: null, forumPostId: null, notifyMeEmails: 0, newsletterEmails: 0, skipped: true }
  }
  inFlightBroadcasts.add(lockKey)

  try {
    return await executeBroadcastVideoRelease(video, options)
  } finally {
    inFlightBroadcasts.delete(lockKey)
  }
}

async function executeBroadcastVideoRelease(
  video: BroadcastVideoInput,
  options?: { authorUserId?: string | null }
): Promise<ReleaseBroadcastResult> {
  const settings = await getReleaseAutomationSettings()
  if (!settings.enabled || !settings.videos.enabled) {
    return { newsPostId: null, forumPostId: null, notifyMeEmails: 0, newsletterEmails: 0, skipped: true }
  }

  const cfg = settings.videos
  const appUrl = getAppBaseUrl()
  const releasePath = `/videos/${video.slug}`
  const releaseFullUrl = `${appUrl}${releasePath}`
  const headline = video.performerNames?.trim()
    ? `${video.performerNames.trim()} — ${video.title}`
    : video.title

  const cleanDesc = video.description ? truncateText(video.description, 320) : ""
  const authorId = await resolveAnnouncementAuthorId(options?.authorUserId || settings.authorUserId)

  let newsPostId: string | null = null
  let forumPostId: string | null = null
  let notifyMeEmails = 0
  let newsletterEmails = 0

  // 1) Publish News Announcement
  if (cfg.publishNews && authorId) {
    const newsCategoryId = await resolveNewsAnnouncementsCategoryId(settings.newsCategoryId)
    const newsHtml = [
      `<p><strong>${escapeHtml(headline)}</strong> is now officially live on BUKKAKERY.</p>`,
      video.categoryName
        ? `<p><strong>Category:</strong> ${escapeHtml(video.categoryName)}</p>`
        : "",
      cleanDesc ? `<p>${escapeHtml(cleanDesc)}</p>` : "",
      `<p><a href="${escapeHtml(releasePath)}">Watch the full scene now &rarr;</a></p>`,
    ]
      .filter(Boolean)
      .join("\n")

    newsPostId = await publishNewsAnnouncement({
      slug: `announcement-video-${video.slug}`,
      title: `New Scene: ${headline}`,
      excerpt:
        cleanDesc ||
        `${headline} is now live and ready to stream on BUKKAKERY.`,
      htmlContent: newsHtml,
      featuredImage: video.thumbnailUrl,
      authorId,
      categoryId: newsCategoryId,
    })
  }

  // 2) Publish Forum Announcement Topic
  if (cfg.publishForum && authorId) {
    const forumCategoryId = await resolveForumAnnouncementsCategoryId(settings.forumCategoryId)
    if (forumCategoryId) {
      const forumHtml = [
        `<h2>New Scene Released: ${escapeHtml(headline)}</h2>`,
        `<p>Our latest release is officially live and ready to watch.</p>`,
        video.performerNames || video.categoryName
          ? `<ul>${
              video.performerNames
                ? `<li><strong>Starring:</strong> ${escapeHtml(video.performerNames)}</li>`
                : ""
            }${
              video.categoryName
                ? `<li><strong>Category:</strong> ${escapeHtml(video.categoryName)}</li>`
                : ""
            }</ul>`
          : "",
        cleanDesc ? `<blockquote><p>${escapeHtml(cleanDesc)}</p></blockquote>` : "",
        `<p><strong>Watch here:</strong> <a href="${escapeHtml(releaseFullUrl)}">${escapeHtml(releaseFullUrl)}</a></p>`,
        `<p>What did you think of this scene? Drop your thoughts and favorite moments below!</p>`,
      ]
        .filter(Boolean)
        .join("")

      forumPostId = await publishForumAnnouncement({
        title: `New Scene: ${headline}`,
        htmlContent: forumHtml,
        releasePath,
        authorId,
        categoryId: forumCategoryId,
        isPinned: settings.pinForumAnnouncement,
      })
    }
  }

  // 3) Send "Notify Me" Subscriber Emails
  const alreadyEmailed = new Set<string>()
  if (cfg.notifySubscribers) {
    try {
      const pendingSubs = await prisma.videoNotify.findMany({
        where: { videoId: video.id, notified: false },
        include: {
          user: { select: { id: true, email: true, name: true } },
        },
      })

      const notifiedIds: string[] = []
      for (const sub of pendingSubs) {
        if (!sub.user?.email) continue
        const emailLower = sub.user.email.trim().toLowerCase()
        try {
          const result = await sendTemplateEmail({
            to: sub.user.email.trim(),
            template: "video/available",
            subjectVariables: { videoTitle: headline },
            react: VideoAvailableTemplate({
              subscriberName: sub.user.name,
              videoTitle: video.title,
              videoSlug: video.slug,
              performerNames: video.performerNames,
              categoryName: video.categoryName,
              thumbnailUrl: video.thumbnailUrl,
              isNewsletter: false,
            }),
            metadata: {
              videoId: video.id,
              videoSlug: video.slug,
              userId: sub.user.id,
              channel: "notify_me",
            },
          })

          if (result.success) {
            if (result.data?.id !== "skipped") {
              notifyMeEmails++
            }
            notifiedIds.push(sub.id)
            alreadyEmailed.add(emailLower)
          }
        } catch (error) {
          console.error(`[release-broadcast] Notify Me error for ${sub.user.email}:`, error)
        }
      }

      if (notifiedIds.length > 0) {
        await prisma.videoNotify.updateMany({
          where: { id: { in: notifiedIds }, notified: false },
          data: { notified: true, notifiedAt: new Date() },
        })
      }
    } catch (error) {
      console.error(`[release-broadcast] VideoNotify lookup failed for ${video.slug}:`, error)
    }
  }

  // 4) Send Newsletter & Opt-in Member Emails (once per video release)
  const newsletterKey = `newsletter:video:${video.id}`
  if (cfg.notifyNewsletter && !(await hasBroadcastBeenSent(newsletterKey))) {
    await markBroadcastSent(newsletterKey)
    const recipients = await collectNewsletterRecipients(alreadyEmailed, "videos")

    newsletterEmails = await sendInBatches(recipients, EMAIL_BATCH_SIZE, async (recipient) => {
      const result = await sendTemplateEmail({
        to: recipient.email,
        template: "video/available",
        subjectVariables: { videoTitle: headline },
        react: VideoAvailableTemplate({
          subscriberName: recipient.name,
          videoTitle: video.title,
          videoSlug: video.slug,
          performerNames: video.performerNames,
          categoryName: video.categoryName,
          thumbnailUrl: video.thumbnailUrl,
          isNewsletter: true,
        }),
        metadata: {
          videoId: video.id,
          videoSlug: video.slug,
          channel: "newsletter",
        },
      })
      return result.success && result.data?.id !== "skipped"
    })
  }

  if (newsPostId || forumPostId || notifyMeEmails > 0 || newsletterEmails > 0) {
    const parts: string[] = []
    if (newsPostId) parts.push("News")
    if (forumPostId) parts.push("Foro")
    if (notifyMeEmails > 0) parts.push(`${notifyMeEmails} Notify Me`)
    if (newsletterEmails > 0) parts.push(`${newsletterEmails} Newsletter`)

    await createAdminNotification({
      type: "SYSTEM",
      title: "Difusión automática de vídeo",
      message: `${video.title} difundido en: ${parts.join(", ")}.`,
      relatedUrl: `/admin/videos/${video.id}`,
    }).catch(() => undefined)
  }

  return { newsPostId, forumPostId, notifyMeEmails, newsletterEmails }
}

// ============================================================================
// 2. PERFORMER RELEASE BROADCAST
// ============================================================================

export interface BroadcastPerformerInput {
  id: string
  slug: string
  name: string
  bio?: string | null
  profileImage?: string | null
  coverImage?: string | null
  location?: string | null
}

export async function broadcastPerformerRelease(
  performer: BroadcastPerformerInput,
  options?: { authorUserId?: string | null }
): Promise<ReleaseBroadcastResult> {
  const lockKey = `performer:${performer.id}`
  if (inFlightBroadcasts.has(lockKey)) {
    return { newsPostId: null, forumPostId: null, notifyMeEmails: 0, newsletterEmails: 0, skipped: true }
  }
  inFlightBroadcasts.add(lockKey)

  try {
    return await executeBroadcastPerformerRelease(performer, options)
  } finally {
    inFlightBroadcasts.delete(lockKey)
  }
}

async function executeBroadcastPerformerRelease(
  performer: BroadcastPerformerInput,
  options?: { authorUserId?: string | null }
): Promise<ReleaseBroadcastResult> {
  const settings = await getReleaseAutomationSettings()
  if (!settings.enabled || !settings.performers.enabled) {
    return { newsPostId: null, forumPostId: null, notifyMeEmails: 0, newsletterEmails: 0, skipped: true }
  }

  const cfg = settings.performers
  const appUrl = getAppBaseUrl()
  const releasePath = `/performers/${performer.slug}`
  const releaseFullUrl = `${appUrl}${releasePath}`
  const cleanBio = performer.bio ? truncateText(performer.bio, 320) : ""
  const featuredImage = performer.coverImage || performer.profileImage || null
  const authorId = await resolveAnnouncementAuthorId(options?.authorUserId || settings.authorUserId)

  let newsPostId: string | null = null
  let forumPostId: string | null = null
  let notifyMeEmails = 0
  let newsletterEmails = 0

  // 1) Publish News Announcement
  if (cfg.publishNews && authorId) {
    const newsCategoryId = await resolveNewsAnnouncementsCategoryId(settings.newsCategoryId)
    const newsHtml = [
      `<p><strong>${escapeHtml(performer.name)}</strong> has officially debuted on BUKKAKERY!</p>`,
      performer.location
        ? `<p><strong>Location:</strong> ${escapeHtml(performer.location)}</p>`
        : "",
      cleanBio ? `<p>${escapeHtml(cleanBio)}</p>` : "",
      `<p><a href="${escapeHtml(releasePath)}">Explore ${escapeHtml(performer.name)}&apos;s profile, galleries, and scenes &rarr;</a></p>`,
    ]
      .filter(Boolean)
      .join("\n")

    newsPostId = await publishNewsAnnouncement({
      slug: `announcement-performer-${performer.slug}`,
      title: `New Performer: ${performer.name}`,
      excerpt:
        cleanBio ||
        `${performer.name} is now live on BUKKAKERY. Explore her profile, photo galleries, and latest scenes.`,
      htmlContent: newsHtml,
      featuredImage,
      authorId,
      categoryId: newsCategoryId,
    })
  }

  // 2) Publish Forum Announcement Topic
  if (cfg.publishForum && authorId) {
    const forumCategoryId = await resolveForumAnnouncementsCategoryId(settings.forumCategoryId)
    if (forumCategoryId) {
      const forumHtml = [
        `<h2>Welcome ${escapeHtml(performer.name)} to BUKKAKERY!</h2>`,
        `<p><strong>${escapeHtml(performer.name)}</strong> is officially unlocked and live on the site.</p>`,
        performer.location
          ? `<ul><li><strong>From:</strong> ${escapeHtml(performer.location)}</li></ul>`
          : "",
        cleanBio ? `<blockquote><p>${escapeHtml(cleanBio)}</p></blockquote>` : "",
        `<p><strong>View Profile:</strong> <a href="${escapeHtml(releaseFullUrl)}">${escapeHtml(releaseFullUrl)}</a></p>`,
        `<p>Welcome her to the community and let us know what kind of scenes you want to see next!</p>`,
      ]
        .filter(Boolean)
        .join("")

      forumPostId = await publishForumAnnouncement({
        title: `New Performer Debut: ${performer.name}`,
        htmlContent: forumHtml,
        releasePath,
        authorId,
        categoryId: forumCategoryId,
        isPinned: settings.pinForumAnnouncement,
      })
    }
  }

  // 3) Send "Notify Me" Subscriber Emails
  const alreadyEmailed = new Set<string>()
  if (cfg.notifySubscribers) {
    try {
      const pendingSubs = await prisma.performerNotify.findMany({
        where: { performerId: performer.id, notified: false },
        include: {
          user: { select: { id: true, email: true, name: true } },
        },
      })

      const notifiedIds: string[] = []
      for (const sub of pendingSubs) {
        if (!sub.user?.email) continue
        const emailLower = sub.user.email.trim().toLowerCase()
        try {
          const result = await sendTemplateEmail({
            to: sub.user.email.trim(),
            template: "performer/available",
            subjectVariables: { performerName: performer.name },
            react: PerformerAvailableTemplate({
              subscriberName: sub.user.name,
              performerName: performer.name,
              performerSlug: performer.slug,
              profileImage: performer.profileImage,
              isNewsletter: false,
            }),
            metadata: {
              performerId: performer.id,
              performerSlug: performer.slug,
              userId: sub.user.id,
              channel: "notify_me",
            },
          })

          if (result.success) {
            if (result.data?.id !== "skipped") {
              notifyMeEmails++
            }
            notifiedIds.push(sub.id)
            alreadyEmailed.add(emailLower)
          }
        } catch (error) {
          console.error(`[release-broadcast] Performer Notify Me error for ${sub.user.email}:`, error)
        }
      }

      if (notifiedIds.length > 0) {
        await prisma.performerNotify.updateMany({
          where: { id: { in: notifiedIds }, notified: false },
          data: { notified: true, notifiedAt: new Date() },
        })
      }
    } catch (error) {
      console.error(`[release-broadcast] PerformerNotify lookup failed for ${performer.slug}:`, error)
    }
  }

  // 4) Send Newsletter & Opt-in Member Emails (once per performer release)
  const newsletterKey = `newsletter:performer:${performer.id}`
  if (cfg.notifyNewsletter && !(await hasBroadcastBeenSent(newsletterKey))) {
    await markBroadcastSent(newsletterKey)
    const recipients = await collectNewsletterRecipients(alreadyEmailed, "performers")

    newsletterEmails = await sendInBatches(recipients, EMAIL_BATCH_SIZE, async (recipient) => {
      const result = await sendTemplateEmail({
        to: recipient.email,
        template: "performer/available",
        subjectVariables: { performerName: performer.name },
        react: PerformerAvailableTemplate({
          subscriberName: recipient.name,
          performerName: performer.name,
          performerSlug: performer.slug,
          profileImage: performer.profileImage,
          isNewsletter: true,
        }),
        metadata: {
          performerId: performer.id,
          performerSlug: performer.slug,
          channel: "newsletter",
        },
      })
      return result.success && result.data?.id !== "skipped"
    })
  }

  if (newsPostId || forumPostId || notifyMeEmails > 0 || newsletterEmails > 0) {
    const parts: string[] = []
    if (newsPostId) parts.push("News")
    if (forumPostId) parts.push("Foro")
    if (notifyMeEmails > 0) parts.push(`${notifyMeEmails} Notify Me`)
    if (newsletterEmails > 0) parts.push(`${newsletterEmails} Newsletter`)

    await createAdminNotification({
      type: "SYSTEM",
      title: "Difusión automática de actriz",
      message: `${performer.name} difundida en: ${parts.join(", ")}.`,
      relatedUrl: `/admin/actrices/${performer.id}`,
    }).catch(() => undefined)
  }

  return { newsPostId, forumPostId, notifyMeEmails, newsletterEmails }
}

// ============================================================================
// 3. PRODUCT RELEASE BROADCAST
// ============================================================================

export interface BroadcastProductInput {
  id: string
  slug: string
  name: string
  description?: string | null
  price?: string | number | { toString(): string } | null
  imageUrl?: string | null
  categoryName?: string | null
  performerNames?: string | null
}

export async function broadcastProductRelease(
  product: BroadcastProductInput,
  options?: { authorUserId?: string | null }
): Promise<ReleaseBroadcastResult> {
  const lockKey = `product:${product.id}`
  if (inFlightBroadcasts.has(lockKey)) {
    return { newsPostId: null, forumPostId: null, notifyMeEmails: 0, newsletterEmails: 0, skipped: true }
  }
  inFlightBroadcasts.add(lockKey)

  try {
    return await executeBroadcastProductRelease(product, options)
  } finally {
    inFlightBroadcasts.delete(lockKey)
  }
}

async function executeBroadcastProductRelease(
  product: BroadcastProductInput,
  options?: { authorUserId?: string | null }
): Promise<ReleaseBroadcastResult> {
  const settings = await getReleaseAutomationSettings()
  if (!settings.enabled || !settings.products.enabled) {
    return { newsPostId: null, forumPostId: null, notifyMeEmails: 0, newsletterEmails: 0, skipped: true }
  }

  const cfg = settings.products
  const appUrl = getAppBaseUrl()
  const releasePath = `/shop/${product.slug}`
  const releaseFullUrl = `${appUrl}${releasePath}`
  const cleanDesc = product.description ? truncateText(product.description, 320) : ""
  const numericPrice =
    product.price !== undefined && product.price !== null
      ? Number(product.price.toString())
      : null
  const formattedPrice =
    numericPrice !== null && !Number.isNaN(numericPrice)
      ? `${numericPrice.toFixed(2)} €`
      : null

  const authorId = await resolveAnnouncementAuthorId(options?.authorUserId || settings.authorUserId)

  let newsPostId: string | null = null
  let forumPostId: string | null = null
  let newsletterEmails = 0

  // 1) Publish News Announcement
  if (cfg.publishNews && authorId) {
    const newsCategoryId = await resolveNewsAnnouncementsCategoryId(settings.newsCategoryId)
    const newsHtml = [
      `<p><strong>${escapeHtml(product.name)}</strong> is now available in the BUKKAKERY Shop.</p>`,
      formattedPrice || product.categoryName || product.performerNames
        ? `<ul>${
            formattedPrice ? `<li><strong>Price:</strong> ${escapeHtml(formattedPrice)}</li>` : ""
          }${
            product.categoryName
              ? `<li><strong>Category:</strong> ${escapeHtml(product.categoryName)}</li>`
              : ""
          }${
            product.performerNames
              ? `<li><strong>Featuring:</strong> ${escapeHtml(product.performerNames)}</li>`
              : ""
          }</ul>`
        : "",
      cleanDesc ? `<p>${escapeHtml(cleanDesc)}</p>` : "",
      `<p><a href="${escapeHtml(releasePath)}">View product in the Shop &rarr;</a></p>`,
    ]
      .filter(Boolean)
      .join("\n")

    newsPostId = await publishNewsAnnouncement({
      slug: `announcement-product-${product.slug}`,
      title: `New Shop Drop: ${product.name}`,
      excerpt:
        cleanDesc ||
        `${product.name}${formattedPrice ? ` (${formattedPrice})` : ""} is now available in the BUKKAKERY Shop.`,
      htmlContent: newsHtml,
      featuredImage: product.imageUrl,
      authorId,
      categoryId: newsCategoryId,
    })
  }

  // 2) Publish Forum Announcement Topic
  if (cfg.publishForum && authorId) {
    const forumCategoryId = await resolveForumAnnouncementsCategoryId(settings.forumCategoryId)
    if (forumCategoryId) {
      const forumHtml = [
        `<h2>New Shop Drop: ${escapeHtml(product.name)}</h2>`,
        `<p>A new item has just been added to the BUKKAKERY Shop.</p>`,
        formattedPrice || product.categoryName || product.performerNames
          ? `<ul>${
              formattedPrice ? `<li><strong>Price:</strong> ${escapeHtml(formattedPrice)}</li>` : ""
            }${
              product.categoryName
                ? `<li><strong>Category:</strong> ${escapeHtml(product.categoryName)}</li>`
                : ""
            }${
              product.performerNames
                ? `<li><strong>Featuring:</strong> ${escapeHtml(product.performerNames)}</li>`
                : ""
            }</ul>`
          : "",
        cleanDesc ? `<blockquote><p>${escapeHtml(cleanDesc)}</p></blockquote>` : "",
        `<p><strong>Shop here:</strong> <a href="${escapeHtml(releaseFullUrl)}">${escapeHtml(releaseFullUrl)}</a></p>`,
      ]
        .filter(Boolean)
        .join("")

      forumPostId = await publishForumAnnouncement({
        title: `New Shop Drop: ${product.name}`,
        htmlContent: forumHtml,
        releasePath,
        authorId,
        categoryId: forumCategoryId,
        isPinned: settings.pinForumAnnouncement,
      })
    }
  }

  // 3) Send Newsletter & Opt-in Member Emails (once per product release)
  const newsletterKey = `newsletter:product:${product.id}`
  if (cfg.notifyNewsletter && !(await hasBroadcastBeenSent(newsletterKey))) {
    await markBroadcastSent(newsletterKey)
    const recipients = await collectNewsletterRecipients(new Set(), "products")

    newsletterEmails = await sendInBatches(recipients, EMAIL_BATCH_SIZE, async (recipient) => {
      const result = await sendTemplateEmail({
        to: recipient.email,
        template: "product/available",
        subjectVariables: { productName: product.name },
        react: ProductAvailableTemplate({
          subscriberName: recipient.name,
          productName: product.name,
          productSlug: product.slug,
          price: numericPrice,
          categoryName: product.categoryName,
          performerNames: product.performerNames,
          description: cleanDesc || null,
          imageUrl: product.imageUrl,
        }),
        metadata: {
          productId: product.id,
          productSlug: product.slug,
          channel: "newsletter",
        },
      })
      return result.success && result.data?.id !== "skipped"
    })
  }

  if (newsPostId || forumPostId || newsletterEmails > 0) {
    const parts: string[] = []
    if (newsPostId) parts.push("News")
    if (forumPostId) parts.push("Foro")
    if (newsletterEmails > 0) parts.push(`${newsletterEmails} Newsletter`)

    await createAdminNotification({
      type: "SYSTEM",
      title: "Difusión automática de producto",
      message: `${product.name} difundido en: ${parts.join(", ")}.`,
      relatedUrl: `/admin/products/${product.id}`,
    }).catch(() => undefined)
  }

  return { newsPostId, forumPostId, notifyMeEmails: 0, newsletterEmails }
}
