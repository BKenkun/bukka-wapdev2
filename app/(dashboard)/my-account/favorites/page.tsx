"use client"

import { useState, useEffect } from "react"
import { useSession } from "next-auth/react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import Image from "next/image"
import { X } from "lucide-react"
import { AccountNav } from "@/components/account-nav"
import { useTranslations } from "@/components/locale-provider"

interface VideoFavorite {
  id: string
  type: "video"
  createdAt: string
  item: {
    id: string
    slug: string
    title: string
    thumbnailUrl: string | null
    viewCount: number
    likeCount: number
    duration: number
    performerName: string | null
  }
}

interface PerformerFavorite {
  id: string
  type: "performer"
  createdAt: string
  item: {
    id: string
    slug: string
    name: string
    profileImage: string | null
    videoCount: number
  }
}

type Favorite = VideoFavorite | PerformerFavorite

function formatDuration(seconds?: number | null): string {
  const safeSeconds = typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0
  const mins = Math.floor(safeSeconds / 60)
  const secs = safeSeconds % 60
  return `${mins}:${secs.toString().padStart(2, "0")}`
}

function formatViews(views?: number | null): string {
  const safeViews = typeof views === "number" && Number.isFinite(views) && views > 0 ? views : 0
  if (safeViews >= 1000000) return `${(safeViews / 1000000).toFixed(1)}M`
  if (safeViews >= 1000) return `${(safeViews / 1000).toFixed(0)}K`
  return safeViews.toString()
}

export default function FavoritosPage() {
  const t = useTranslations("account")
  const tCommon = useTranslations("common")
  const { data: session, status } = useSession()
  const router = useRouter()
  const userId = session?.user?.id ?? null
  const [activeTab, setActiveTab] = useState<"videos" | "performers">("videos")
  const [favorites, setFavorites] = useState<Favorite[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/?login=true")
    }
  }, [status, router])

  useEffect(() => {
    if (!userId) return

    const controller = new AbortController()
    const fetchFavorites = async () => {
      setLoading(true)
      try {
        const res = await fetch(`/api/favorites?type=${activeTab}`, {
          signal: controller.signal,
        })
        if (res.ok) {
          const data = await res.json()
          setFavorites(Array.isArray(data.favorites) ? data.favorites : [])
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return
        }
        console.error("Error fetching favorites:", error)
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    fetchFavorites()
    return () => controller.abort()
  }, [activeTab, userId])

  const handleTabChange = (nextTab: "videos" | "performers") => {
    if (nextTab === activeTab) return
    setFavorites([])
    setLoading(true)
    setActiveTab(nextTab)
  }

  const handleRemoveFavorite = async (favorite: Favorite) => {
    try {
      const param = favorite.type === "video" ? "videoId" : "performerId"
      const res = await fetch(`/api/favorites?${param}=${favorite.item.id}`, {
        method: "DELETE",
      })
      if (res.ok) {
        setFavorites((prev) => prev.filter((f) => f.id !== favorite.id))
      }
    } catch (error) {
      console.error("Error removing favorite:", error)
    }
  }

  const videoFavorites = favorites.filter(
    (fav): fav is VideoFavorite => fav.type === "video" && Boolean(fav.item)
  )
  const performerFavorites = favorites.filter(
    (fav): fav is PerformerFavorite => fav.type === "performer" && Boolean(fav.item)
  )
  const activeItemsCount =
    activeTab === "videos" ? videoFavorites.length : performerFavorites.length

  if (status === "loading") {
    return (
      <div
        className="flex-1 flex flex-col font-sans"
        style={{ backgroundColor: "var(--global-bg)", color: "var(--text-primary)" }}
      >
        <div className="flex flex-col flex-1 pt-8 pb-12">
          <AccountNav />
          <div className="mt-8 text-center" style={{ color: "var(--text-muted)" }}>
            {tCommon("loading")}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      className="flex-1 flex flex-col font-sans"
      style={{ backgroundColor: "var(--global-bg)", color: "var(--text-primary)" }}
    >
      <div className="flex flex-col flex-1 pt-8 pb-12">
        {/* Account Navigation */}
        <AccountNav />

        {/* Tabs - Videos and Performers */}
        <div className="mt-8 flex gap-8">
          <button
            type="button"
            onClick={() => handleTabChange("videos")}
            className="font-montserrat text-[22px] font-bold leading-[48px] transition-colors cursor-pointer"
            style={{ color: activeTab === "videos" ? "var(--brand-color)" : "var(--text-muted)" }}
          >
            {t("favorites.videosTab")}
          </button>
          <button
            type="button"
            onClick={() => handleTabChange("performers")}
            className="font-montserrat text-[22px] font-bold leading-[48px] transition-colors cursor-pointer"
            style={{
              color: activeTab === "performers" ? "var(--brand-color)" : "var(--text-muted)",
            }}
          >
            {t("favorites.performersTab")}
          </button>
        </div>

        {/* Content based on active tab */}
        <div className="mt-[30px]">
          {loading ? (
            <div className="text-center py-12" style={{ color: "var(--text-muted)" }}>
              {t("favorites.loadingFavorites")}
            </div>
          ) : activeItemsCount === 0 ? (
            <div className="text-center py-12">
              <p className="mb-4" style={{ color: "var(--text-muted)" }}>
                {activeTab === "videos"
                  ? t("favorites.noFavoriteVideos")
                  : t("favorites.noFavoritePerformers")}
              </p>
              <Link
                href={activeTab === "videos" ? "/videos" : "/performers"}
                className="hover:underline font-medium"
                style={{ color: "var(--brand-color)" }}
              >
                {activeTab === "videos"
                  ? t("favorites.browseVideos")
                  : t("favorites.browsePerformers")}
              </Link>
            </div>
          ) : activeTab === "videos" ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {videoFavorites.map((fav) => (
                <div key={fav.id} className="relative group">
                  <Link href={`/videos/${fav.item.slug}`}>
                    <div className="relative aspect-video overflow-hidden">
                      <Image
                        src={fav.item.thumbnailUrl || "/placeholder.jpg"}
                        alt={fav.item.title || t("favorites.favoriteVideoAlt")}
                        fill
                        sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
                        referrerPolicy="no-referrer"
                        className="object-cover group-hover:scale-105 transition-transform"
                      />
                      {(fav.item.duration ?? 0) > 0 && (
                        <div className="absolute bottom-2 right-2 bg-black/80 px-2 py-1 text-xs text-white tabular-nums">
                          {formatDuration(fav.item.duration)}
                        </div>
                      )}
                    </div>
                    <h3
                      className="mt-2 font-medium truncate"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {fav.item.title}
                    </h3>
                    {fav.item.performerName && (
                      <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                        {fav.item.performerName}
                      </p>
                    )}
                    <div
                      className="flex items-center gap-4 mt-1 text-sm tabular-nums"
                      style={{ color: "var(--text-muted)" }}
                    >
                      <span>{t("favorites.viewsCount", { count: formatViews(fav.item.viewCount) })}</span>
                      {(fav.item.likeCount ?? 0) > 0 && (
                        <span>{t("favorites.likesCount", { count: fav.item.likeCount })}</span>
                      )}
                    </div>
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleRemoveFavorite(fav)}
                    className="absolute top-2 right-2 bg-red-600/90 text-white p-2 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                    title={t("favorites.removeFromFavorites")}
                    aria-label={t("favorites.removeItemAria", {
                      name: fav.item.title || t("favorites.favoriteVideoAlt"),
                    })}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-6">
              {performerFavorites.map((fav) => (
                <div key={fav.id} className="relative group">
                  <Link href={`/performers/${fav.item.slug}`}>
                    <div className="relative aspect-[3/4] overflow-hidden">
                      <Image
                        src={fav.item.profileImage || "/placeholder.jpg"}
                        alt={fav.item.name || t("favorites.favoritePerformerAlt")}
                        fill
                        sizes="(max-width: 768px) 50vw, (max-width: 1024px) 33vw, 17vw"
                        referrerPolicy="no-referrer"
                        className="object-cover group-hover:scale-105 transition-transform"
                      />
                    </div>
                    <h3
                      className="mt-2 font-medium text-center"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {fav.item.name}
                    </h3>
                    <p
                      className="text-sm text-center tabular-nums"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {t("favorites.videosCount", { count: fav.item.videoCount ?? 0 })}
                    </p>
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleRemoveFavorite(fav)}
                    className="absolute top-2 right-2 bg-red-600/90 text-white p-2 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                    title={t("favorites.removeFromFavorites")}
                    aria-label={t("favorites.removeItemAria", {
                      name: fav.item.name || t("favorites.favoritePerformerAlt"),
                    })}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
