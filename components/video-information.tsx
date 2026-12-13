import Link from "next/link"
import { getI18n } from "@/lib/i18n/server"
import { formatLocaleDate } from "@/lib/i18n/format"

interface Performer {
  id: string
  slug: string
  name: string
}

interface Category {
  id: string
  slug: string
  name: string
}

interface VideoInformationProps {
  description?: string | null
  performers: Performer[]
  tags: string[]
  director?: string
  releaseDate?: Date | null
  duration?: number | null
  categories?: Category[]
}

function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds % 60
  return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`
}

export async function VideoInformation({ description, performers, tags, director, releaseDate, duration, categories }: VideoInformationProps) {
  // Hide block if no metadata is present
  if (!description && performers.length === 0 && tags.length === 0 && !director && !releaseDate && !duration && (!categories || categories.length === 0)) {
    return null
  }

  const { locale, t } = await getI18n("videos")

  return (
    <div className="mt-6 space-y-6">
      <div className="space-y-4" style={{ color: "var(--text-primary)" }}>
        {performers.length > 0 && (
          <div>
            <span className="font-bold text-base leading-6">
              {performers.length > 1 ? `${t("performersLabel")}: ` : `${t("performerLabel")}: `}
            </span>
            <span className="font-normal text-base leading-6">
              {performers.map((performer, index) => (
                <span key={performer.id}>
                  <Link
                    href={`/performers/${performer.slug}`}
                    className="hover:opacity-80 transition-colors"
                  >
                    {performer.name}
                  </Link>
                  {index < performers.length - 1 ? ", " : ""}
                </span>
              ))}
            </span>
          </div>
        )}

        {director && (
          <div>
            <span className="font-bold text-base leading-6">{t("directedBy")}: </span>
            <span className="font-normal text-base leading-6">{director}</span>
          </div>
        )}

        {releaseDate && (
          <div>
            <span className="font-bold text-base leading-6">{t("releaseDate")}: </span>
            <span className="font-normal text-base leading-6">
              {formatLocaleDate(releaseDate, locale, {
                year: "numeric",
                month: "long",
                day: "numeric",
                timeZone: "UTC",
              })}
            </span>
          </div>
        )}

        {duration !== null && duration !== undefined && duration > 0 && (
          <div>
            <span className="font-bold text-base leading-6">{t("duration")}: </span>
            <span className="font-normal text-base leading-6">{formatDuration(duration)}</span>
          </div>
        )}

        {categories && categories.length > 0 && (
          <div>
            <span className="font-bold text-base leading-6">
              {categories.length > 1 ? `${t("categories")}: ` : `${t("category")}: `}
            </span>
            <span className="font-normal text-base leading-6">
              {categories.map((category, index) => (
                <span key={category.id}>
                  <Link
                    href={`/videos/${category.slug}`}
                    className="hover:opacity-80 transition-colors"
                  >
                    {category.name}
                  </Link>
                  {index < categories.length - 1 ? ", " : ""}
                </span>
              ))}
            </span>
          </div>
        )}

        {description && (
          <div>
            <span className="font-bold text-base leading-6">{t("description")}: </span>
            <span className="font-normal text-base leading-6">{description}</span>
          </div>
        )}

        {tags.length > 0 && (
          <div className="flex flex-wrap gap-2 mt-2">
            {tags.map((tag) => (
              <span
                key={tag}
                className="font-normal hover:opacity-80 cursor-pointer transition-colors"
                style={{ color: "var(--accent-color)", fontSize: "15.206px", lineHeight: "22.809px" }}
              >
                #{tag}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
