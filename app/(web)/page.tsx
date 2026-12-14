import { prisma } from "@/lib/prisma"
import { HomeSectionRenderer } from "@/components/home/home-section-renderer"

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
  extractHomeSectionSourceMap,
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

  const sectionCache = await getCachedTranslationsBatch(
    "HOME_SECTION",
    sections.map((s) => s.id),
    locale,
    Object.keys(HOME_SECTION_FIELD_SPECS)
  )

  const localizedSections = sections.map((section) => {
    const sourceMap = extractHomeSectionSourceMap(section)
    const translatedFields: Record<string, string> = {}
    for (const [field, sourceVal] of Object.entries(sourceMap)) {
      translatedFields[field] = pickBatchTranslation(sectionCache, section.id, field, sourceVal)
    }
    return applyHomeSectionTranslations(section, translatedFields)
  })

  // Render dynamic sections from database
  return (
    <main className="min-h-screen flex flex-col gap-[5px] font-sans">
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
