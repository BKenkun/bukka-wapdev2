import { prisma } from "@/lib/prisma"
import { HomeSectionRenderer } from "@/components/home/home-section-renderer"
import { CalendarCampaignBanner } from "@/components/calendar/calendar-campaign-banner"

// Fallback sections if database is empty
import { Hero } from "@/components/hero"
import { SectionHeader } from "@/components/section-header"
import { VideoGrid } from "@/components/video-grid"
import { ActressesGrid } from "@/components/actresses-grid"
import { CountdownTimer } from "@/components/countdown-timer"
import { resolveUpcomingScene } from "@/lib/upcoming-scene"
import { getRequestLocale, getTranslations } from "@/lib/i18n/server"
import {
  getCachedTranslationsBatch,
  pickBatchTranslation,
} from "@/lib/i18n/content-translation"
import {
  HOME_SECTION_FIELD_SPECS,
  applyHomeSectionTranslations,
} from "@/lib/i18n/section-fields"

async function getHomeSections() {
  try {
    const sections = await prisma.homeSection.findMany({
      where: { enabled: true },
      orderBy: { order: "asc" },
    })
    return sections
  } catch (error) {
    console.error("Error fetching home sections:", error)
    return null
  }
}

export default async function Page() {
  const [sections, locale] = await Promise.all([getHomeSections(), getRequestLocale()])

  // If no sections in DB, render the hardcoded fallback
  if (!sections || sections.length === 0) {
    const [t, fallbackUpcoming] = await Promise.all([
      getTranslations("home", locale),
      resolveUpcomingScene({ mode: "auto" }, locale),
    ])
    return (
      <main className="min-h-screen flex flex-col gap-[5px] font-sans">
        <CalendarCampaignBanner surface="home" />
        <Hero />
        <SectionHeader title={t("latestVideosAdded")} />
        <VideoGrid />
        <SectionHeader title={t("actresses")} />
        <ActressesGrid />
        <SectionHeader title={t("latestPosts")} />
        <VideoGrid />
        <SectionHeader title={t("featuredCategory")} />
        <VideoGrid />
        <SectionHeader title={t("featuredCategory")} />
        <VideoGrid />
        <SectionHeader title={t("featuredCategory")} />
        <VideoGrid />
        <CountdownTimer resolved={fallbackUpcoming} />
      </main>
    )
  }

  const categorySlugs = Array.from(
    new Set(
      sections
        .map((s) => {
          const cfg = s.config && typeof s.config === "object" && !Array.isArray(s.config)
            ? (s.config as Record<string, unknown>)
            : null
          return typeof cfg?.categorySlug === "string" && cfg.categorySlug.trim()
            ? cfg.categorySlug.trim()
            : null
        })
        .filter((slug): slug is string => Boolean(slug))
    )
  )

  const [sectionCache, linkedCategories] = await Promise.all([
    getCachedTranslationsBatch(
      "HOME_SECTION",
      sections.map((s) => s.id),
      locale,
      Object.keys(HOME_SECTION_FIELD_SPECS)
    ),
    categorySlugs.length > 0
      ? prisma.videoCategory.findMany({
          where: { slug: { in: categorySlugs } },
          select: { id: true, slug: true, name: true },
        })
      : Promise.resolve([]),
  ])

  const videoCategoryCache =
    linkedCategories.length > 0
      ? await getCachedTranslationsBatch(
          "VIDEO_CATEGORY",
          linkedCategories.map((c) => c.id),
          locale,
          ["name"]
        )
      : new Map()
  const categoryBySlug = new Map(linkedCategories.map((c) => [c.slug, c]))

  const localizedSections = sections.map((section) => {
    const entries = sectionCache.get(section.id)
    const localized = applyHomeSectionTranslations(section, entries, locale)

    // If a category section still has its original untranslated title, check its linked VideoCategory translation
    if (
      section.title &&
      localized.title === section.title &&
      !entries?.title &&
      section.config &&
      typeof section.config === "object" &&
      !Array.isArray(section.config)
    ) {
      const slug = (section.config as Record<string, unknown>).categorySlug
      if (typeof slug === "string" && slug.trim()) {
        const cat = categoryBySlug.get(slug.trim())
        if (cat && cat.name.trim().toLowerCase() === section.title.trim().toLowerCase()) {
          const translatedCatName = pickBatchTranslation(
            videoCategoryCache,
            cat.id,
            "name",
            cat.name,
            locale
          )
          if (translatedCatName !== section.title) {
            return { ...localized, title: translatedCatName }
          }
        }
      }
    }

    return localized
  })

  // Render dynamic sections from database
  return (
    <main className="min-h-screen flex flex-col gap-[5px] font-sans">
      <CalendarCampaignBanner surface="home" />
      {localizedSections.map((section) => (
        <HomeSectionRenderer
          key={section.id}
          locale={locale}
          section={{
            ...section,
            config: section.config as Record<string, unknown> | null,
          }}
        />
      ))}
    </main>
  )
}
