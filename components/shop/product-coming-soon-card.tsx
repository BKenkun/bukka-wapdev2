"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useSession } from "next-auth/react"
import { Bell, Calendar, Check, Loader2 } from "lucide-react"
import { useCountdown } from "@/components/coming-soon-card"
import { useAuthModal } from "@/components/auth/auth-modal-provider"
import { getOptimizedImageUrl } from "@/lib/cloudflare-image-loader"
import { safeParseJson } from "@/lib/safe-json"
import { useLocale, useTranslations } from "@/components/locale-provider"
import { formatLocaleDate } from "@/lib/i18n/format"

interface ProductComingSoonCardProps {
  productId: string
  slug: string
  name: string
  price?: number | null
  imageUrl?: string | null
  releaseDate?: string | null
  category?: string | null
  onExpire?: () => void
}

export function ProductComingSoonCard({
  productId,
  slug,
  name,
  price,
  imageUrl,
  releaseDate,
  category,
  onExpire,
}: ProductComingSoonCardProps) {
  const router = useRouter()
  const { status: sessionStatus } = useSession()
  const { locale } = useLocale()
  const tShop = useTranslations("shop")
  const tVideos = useTranslations("videos")
  const tCommon = useTranslations("common")
  const { openAuthModal } = useAuthModal()

  const timeLeft = useCountdown(releaseDate, onExpire)
  const [subscribed, setSubscribed] = useState(false)
  const [loading, setLoading] = useState(false)
  const [justToggled, setJustToggled] = useState(false)

  const notifyIdentifier = productId || slug
  const pad = (n: number) => n.toString().padStart(2, "0")

  useEffect(() => {
    if (!notifyIdentifier || sessionStatus !== "authenticated") {
      setSubscribed(false)
      return
    }
    let active = true
    fetch(`/api/products/${encodeURIComponent(notifyIdentifier)}/notify`, {
      credentials: "include",
    })
      .then((r) => (r.ok ? safeParseJson<{ subscribed?: boolean }>(r) : null))
      .then((data) => {
        if (active && data) setSubscribed(Boolean(data.subscribed))
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [notifyIdentifier, sessionStatus])

  const handleNotify = async (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!notifyIdentifier) return
    setLoading(true)
    try {
      const res = await fetch(
        `/api/products/${encodeURIComponent(notifyIdentifier)}/notify`,
        {
          method: "POST",
          credentials: "include",
        }
      )
      if (res.status === 401) {
        openAuthModal({ view: "login" })
        return
      }
      if (!res.ok) return
      const data = await safeParseJson<{ subscribed?: boolean }>(res)
      if (!data) return
      setSubscribed(Boolean(data.subscribed))
      setJustToggled(true)
      setTimeout(() => setJustToggled(false), 2500)
    } catch {
      // ignore network error
    } finally {
      setLoading(false)
    }
  }

  const handleCardClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("button")) return
    router.push(`/shop/${slug}`)
  }

  const comingSoonUpper = tCommon("comingSoon").toUpperCase()
  const labelText = category
    ? `${comingSoonUpper} · ${category.toUpperCase()}`
    : comingSoonUpper

  const scheduledDateText =
    formatLocaleDate(
      releaseDate,
      locale,
      {
        day: "2-digit",
        month: "long",
        year: "numeric",
      },
      true
    ) || null

  return (
    <div className="group">
      {/* Image Container - exact aspect-[4/5] matching ProductCard */}
      <div
        role="link"
        tabIndex={0}
        onClick={handleCardClick}
        onKeyDown={(e) => {
          if ((e.target as HTMLElement).closest("button")) return
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            router.push(`/shop/${slug}`)
          }
        }}
        className="relative aspect-[4/5] overflow-hidden mb-4 cursor-pointer select-none bg-zinc-950"
        style={{ containerType: "inline-size" }}
      >
        {imageUrl ? (
          <img
            src={getOptimizedImageUrl(imageUrl, 800)}
            alt={name}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover brightness-[0.35] transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center bg-zinc-900">
            <span
              className="font-bold text-zinc-700"
              style={{ fontSize: "18cqw" }}
            >
              {name.charAt(0).toUpperCase()}
            </span>
          </div>
        )}

        {/* Measured contrast scrim */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/45 to-black/30" />

        {/* Centered countdown overlay */}
        <div
          className="absolute inset-0 flex flex-col items-center justify-center z-10 text-center"
          style={{ paddingInline: "6cqw", paddingBlock: "4cqw" }}
        >
          <div
            className="font-bold tracking-widest uppercase max-w-full truncate"
            style={{
              backgroundColor: "var(--cs-label-bg, #2D3748)",
              color: "var(--cs-label-color, #FFFFFF)",
              padding: "1.6cqw 3.8cqw",
              marginBottom: "3cqw",
              fontSize: "clamp(9px, 3.2cqw, 12px)",
              lineHeight: 1.2,
            }}
          >
            {labelText}
          </div>

          <div
            className="font-bold text-center max-w-[92%] line-clamp-2"
            style={{
              backgroundColor: "var(--cs-name-bg, #2D3748)",
              color: "var(--cs-name-color, #FFFFFF)",
              padding: "2cqw 4cqw",
              marginBottom: "4.2cqw",
              fontSize: "clamp(12px, 4.6cqw, 18px)",
              lineHeight: 1.25,
            }}
          >
            {name}
          </div>

          {/* Tabular D / H / M / S Countdown */}
          <div
            className="flex items-start justify-center"
            style={{ gap: "4.2cqw", marginBottom: "4.4cqw" }}
          >
            {[
              { key: "d", value: timeLeft.days, label: tVideos("dayShort").toUpperCase() },
              { key: "h", value: timeLeft.hours, label: tVideos("hourShort").toUpperCase() },
              { key: "m", value: timeLeft.minutes, label: tVideos("minShort").toUpperCase() },
              { key: "s", value: timeLeft.seconds, label: tVideos("secShort").toUpperCase() },
            ].map((item) => (
              <div key={item.key} className="flex flex-col items-center">
                <span
                  className="font-bold tabular-nums leading-none"
                  style={{
                    color: "var(--cs-number-color, #FFFFFF)",
                    fontSize: "clamp(16px, 7.6cqw, 30px)",
                  }}
                >
                  {pad(item.value)}
                </span>
                <span
                  className="font-semibold leading-none"
                  style={{
                    color: "var(--cs-letter-color, #9CA3AF)",
                    fontSize: "clamp(8px, 3cqw, 11px)",
                    marginTop: "1.2cqw",
                  }}
                >
                  {item.label}
                </span>
              </div>
            ))}
          </div>

          {/* Notify Me CTA */}
          <button
            type="button"
            onClick={handleNotify}
            disabled={loading}
            className="flex items-center justify-center font-bold tracking-wide uppercase transition-all duration-200 hover:scale-105 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            style={{
              gap: "2cqw",
              padding: "2.6cqw 5.5cqw",
              fontSize: "clamp(10px, 3.4cqw, 13px)",
              lineHeight: 1.1,
              backgroundColor: subscribed
                ? "var(--brand-color, #E03E54)"
                : "var(--cs-button-bg, #F4A0AB)",
              color: "var(--cs-button-color, #FFFFFF)",
            }}
          >
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : subscribed ? (
              <Check className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Bell className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{loading ? "..." : subscribed ? tVideos("subscribed") : tVideos("notifyMe")}</span>
          </button>

          {justToggled && (
            <div
              className="font-medium max-w-full truncate mt-2 px-3 py-1 text-[11px]"
              style={{
                backgroundColor: subscribed
                  ? "rgba(255, 255, 255, 0.14)"
                  : "rgba(255, 255, 255, 0.08)",
                color: "#FFFFFF",
              }}
            >
              {subscribed ? tShop("notifyProductConfirm") : tVideos("notificationRemoved")}
            </div>
          )}
        </div>
      </div>

      {/* Product Info below card (maintains exact baseline height alongside active ProductCards) */}
      <div className="px-1">
        <Link href={`/shop/${slug}`}>
          <h3
            className="font-bold mb-1 line-clamp-1 transition-colors"
            style={{
              color: "var(--text-primary, #000)",
              fontFamily: "var(--global-font)",
            }}
          >
            <span className="hover:opacity-70 transition-opacity">{name}</span>
          </h3>
        </Link>

        {/* Quiet unboxed metadata line */}
        <div
          className="flex items-center gap-2 text-xs mb-3"
          style={{ color: "var(--text-muted, #6b7280)" }}
        >
          <span
            className="font-semibold uppercase tracking-wider"
            style={{ color: "var(--brand-color, #E03E54)" }}
          >
            {tCommon("comingSoon")}
          </span>
          {scheduledDateText && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 truncate">
                <Calendar className="w-3.5 h-3.5 shrink-0" />
                {scheduledDateText}
              </span>
            </>
          )}
        </div>

        {/* Price preview */}
        {typeof price === "number" && Number.isFinite(price) && (
          <div className="flex items-center gap-3 mb-4">
            <span
              className="font-bold text-xl tabular-nums"
              style={{
                color: "var(--text-primary, #000)",
                fontFamily: "var(--global-font)",
              }}
            >
              {price.toFixed(2)}€
            </span>
          </div>
        )}

        {/* Secondary Notify action matching AddToCartButton height */}
        <button
          type="button"
          onClick={handleNotify}
          disabled={loading}
          className="w-full flex items-center justify-center gap-2 py-3 font-bold text-sm transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
          style={{
            backgroundColor: subscribed
              ? "var(--surface-bg, #1f2937)"
              : "var(--brand-color, #E03E54)",
            color: "#FFFFFF",
          }}
        >
          {subscribed ? <Check className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
          <span>{subscribed ? tVideos("subscribed") : tVideos("notifyMe")}</span>
        </button>
      </div>
    </div>
  )
}
