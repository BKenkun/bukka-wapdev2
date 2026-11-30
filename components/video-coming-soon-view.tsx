"use client"

import { useEffect, useRef, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, ArrowRight, Bell, BellRing, Check, Loader2 } from "lucide-react"
import { useAuthModal } from "@/components/auth/auth-modal-provider"
import { BannerKicker } from "@/components/banner-kicker"

interface VideoComingSoonViewProps {
  video: {
    id: string
    slug: string
    title: string
    description: string | null
    thumbnailUrl: string | null
    releaseDate: string | null
    categoryName: string | null
    performers: Array<{
      id: string
      slug: string
      name: string
    }>
  }
}

interface TimeLeft {
  days: number
  hours: number
  minutes: number
  seconds: number
}

function formatEuropeanEnglishDate(date: Date): string {
  try {
    const datePart = new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    }).format(date)
    const timePart = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(date)
    return `${datePart} · ${timePart}`
  } catch {
    return date.toUTCString()
  }
}

export function VideoComingSoonView({ video }: VideoComingSoonViewProps) {
  const router = useRouter()
  const { openAuthModal } = useAuthModal()
  const [timeLeft, setTimeLeft] = useState<TimeLeft>({
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0,
  })
  const [formattedRelease, setFormattedRelease] = useState<string | null>(null)
  const [subscribed, setSubscribed] = useState(false)
  const [loading, setLoading] = useState(false)
  const [isButtonHovered, setIsButtonHovered] = useState(false)
  const [justToggled, setJustToggled] = useState(false)
  const unlockedTriggeredRef = useRef(false)

  useEffect(() => {
    let active = true
    fetch(`/api/videos/${encodeURIComponent(video.id)}/notify`)
      .then((r) => r.json())
      .then((data) => {
        if (active) setSubscribed(Boolean(data.subscribed))
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [video.id])

  useEffect(() => {
    unlockedTriggeredRef.current = false
    if (!video.releaseDate) {
      setFormattedRelease(null)
      return
    }

    const targetDate = new Date(video.releaseDate)
    const targetMs = targetDate.getTime()
    if (Number.isNaN(targetMs)) return

    setFormattedRelease(formatEuropeanEnglishDate(targetDate))

    const update = () => {
      const diff = targetMs - Date.now()
      if (diff <= 0) {
        setTimeLeft({ days: 0, hours: 0, minutes: 0, seconds: 0 })
        if (!unlockedTriggeredRef.current) {
          unlockedTriggeredRef.current = true
          fetch("/api/videos/release", { method: "POST" })
            .catch(() => {})
            .finally(() => {
              router.refresh()
            })
        }
        return
      }

      setTimeLeft({
        days: Math.floor(diff / (1000 * 60 * 60 * 24)),
        hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
        minutes: Math.floor((diff / 1000 / 60) % 60),
        seconds: Math.floor((diff / 1000) % 60),
      })
    }

    update()
    const timer = setInterval(update, 1000)
    return () => clearInterval(timer)
  }, [video.releaseDate, router])

  const handleNotify = async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/videos/${encodeURIComponent(video.id)}/notify`, {
        method: "POST",
      })
      if (res.status === 401) {
        openAuthModal({ view: "login" })
        return
      }
      if (!res.ok) return
      const data = await res.json()
      setSubscribed(Boolean(data.subscribed))
      setJustToggled(true)
      setTimeout(() => setJustToggled(false), 2500)
    } catch {
      // ignore
    } finally {
      setLoading(false)
    }
  }

  const pad = (n: number) => n.toString().padStart(2, "0")
  const previewImage = video.thumbnailUrl || "/images/img.png"
  const fontStack = "var(--global-font, var(--font-montserrat, Montserrat, sans-serif))"

  return (
    <main
      className="flex-1 flex flex-col"
      style={{
        backgroundColor: "var(--global-bg)",
        color: "var(--text-primary)",
        fontFamily: fontStack,
      }}
    >
      <div className="pt-24 pb-16 px-4 md:px-6">
        <div className="max-w-7xl mx-auto">
          {/* Quiet editorial back link */}
          <div className="mb-6">
            <Link
              href="/videos"
              className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] transition-opacity hover:opacity-75"
              style={{ color: "var(--text-muted)" }}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Videos</span>
            </Link>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            {/* Left Column: Crisp Editorial Scene Preview */}
            <div className="lg:col-span-6 xl:col-span-7 flex flex-col">
              <div
                className="relative w-full aspect-[16/10] lg:flex-1 lg:min-h-[460px] overflow-hidden border"
                style={{
                  backgroundColor: "var(--surface-bg)",
                  borderColor: "var(--border-color)",
                }}
              >
                <Image
                  src={previewImage}
                  alt={video.title}
                  fill
                  referrerPolicy="no-referrer"
                  className="object-cover"
                  sizes="(max-width: 1024px) 100vw, 58vw"
                  priority
                />
                {/* Cinematic vignette matching Home Hero & Upcoming Scene banners */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-black/25 pointer-events-none"
                />

                <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <BannerKicker text="SCHEDULED RELEASE" align="left" />
                  {formattedRelease && (
                    <span
                      className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.16em] text-white/95 tabular-nums drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)]"
                      style={{ fontFamily: fontStack }}
                    >
                      {formattedRelease}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Right Column: Home Hero & UPCOMING SCENE Typography + Open Countdown */}
            <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-center space-y-6">
              {/* Editorial Kicker matching Home BannerKicker */}
              <div
                className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.26em]"
                style={{ fontFamily: fontStack }}
              >
                <span style={{ color: "var(--brand-color, #FA4860)" }}>UPCOMING SCENE</span>
                {video.categoryName && (
                  <>
                    <span
                      aria-hidden="true"
                      className="font-light select-none"
                      style={{ color: "color-mix(in srgb, var(--text-muted) 45%, transparent)" }}
                    >
                      |
                    </span>
                    <span style={{ color: "var(--text-primary)" }}>{video.categoryName}</span>
                  </>
                )}
              </div>

              {/* Monumental Uppercase Display Headline matching Home Hero & CountdownTimer */}
              <div className="space-y-3.5">
                <h1
                  className="font-black uppercase tracking-[-0.02em] leading-[1.04] [text-wrap:balance]"
                  style={{
                    color: "var(--text-primary)",
                    fontSize: "clamp(1.75rem, 3.2vw, 2.75rem)",
                    fontFamily: fontStack,
                  }}
                >
                  {video.title}
                </h1>

                {(video.performers.length > 0 || formattedRelease) && (
                  <div className="flex flex-col gap-1.5 pt-0.5">
                    {video.performers.length > 0 && (
                      <div
                        className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"
                        style={{ color: "var(--text-muted)" }}
                      >
                        <span className="font-bold uppercase tracking-[0.2em] text-[11px]">
                          Starring
                        </span>
                        {video.performers.map((performer, idx) => (
                          <span key={performer.id} className="inline-flex items-center gap-2">
                            <Link
                              href={`/performers/${performer.slug}`}
                              className="font-extrabold uppercase tracking-[0.08em] hover:underline transition-opacity hover:opacity-80"
                              style={{ color: "var(--link-color, var(--brand-color, #FA4860))" }}
                            >
                              {performer.name}
                            </Link>
                            {idx < video.performers.length - 1 && (
                              <span aria-hidden="true">·</span>
                            )}
                          </span>
                        ))}
                      </div>
                    )}

                    {formattedRelease && (
                      <div
                        className="flex flex-wrap items-center gap-x-2 text-xs tabular-nums"
                        style={{ color: "var(--text-muted)" }}
                      >
                        <span className="font-bold uppercase tracking-[0.2em] text-[11px]">
                          Premieres
                        </span>
                        <span
                          className="font-semibold uppercase tracking-[0.1em]"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {formattedRelease}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Description (matches normal video page --text-muted color, full text) */}
              <p
                className="text-sm sm:text-[15px] font-medium leading-relaxed tracking-[0.01em]"
                style={{ color: "var(--text-muted)" }}
              >
                {video.description ||
                  "This scene is scheduled and will unlock automatically as soon as the countdown reaches zero."}
              </p>

              {/* Open Monumental Countdown Clock matching Home UPCOMING SCENE */}
              {video.releaseDate ? (
                <div
                  className="pt-2 flex items-start gap-2.5 sm:gap-4 xl:gap-5"
                  aria-label="Release countdown"
                >
                  {[
                    { value: timeLeft.days, label: "Days" },
                    { value: timeLeft.hours, label: "Hours" },
                    { value: timeLeft.minutes, label: "Minutes" },
                    { value: timeLeft.seconds, label: "Seconds" },
                  ].map((item, idx) => (
                    <div
                      key={item.label}
                      className="flex items-start gap-2.5 sm:gap-4 xl:gap-5"
                    >
                      <div className="flex flex-col items-center min-w-[50px] sm:min-w-[64px]">
                        <span
                          className="font-black tabular-nums leading-none tracking-[-0.03em]"
                          style={{
                            color: "var(--text-primary)",
                            fontSize: "clamp(2rem, 3.5vw, 3.25rem)",
                            fontFamily: fontStack,
                          }}
                        >
                          {pad(item.value)}
                        </span>
                        <span
                          className="mt-2 text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.22em]"
                          style={{
                            color: "var(--text-muted)",
                            fontFamily: fontStack,
                          }}
                        >
                          {item.label}
                        </span>
                      </div>
                      {idx < 3 && (
                        <span
                          aria-hidden="true"
                          className="font-light select-none leading-none pt-0.5"
                          style={{
                            color: "color-mix(in srgb, var(--text-muted) 40%, transparent)",
                            fontSize: "clamp(1.6rem, 2.8vw, 2.5rem)",
                          }}
                        >
                          :
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p
                  className="text-xs font-bold uppercase tracking-[0.2em]"
                  style={{ color: "var(--text-muted)" }}
                >
                  Release date to be announced
                </p>
              )}

              {/* Primary + Secondary CTAs matching Home Hero & UPCOMING SCENE buttons */}
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleNotify}
                  disabled={loading}
                  onMouseEnter={() => setIsButtonHovered(true)}
                  onMouseLeave={() => setIsButtonHovered(false)}
                  className="inline-flex items-center justify-center gap-2.5 px-8 sm:px-10 py-3.5 sm:py-4 text-xs sm:text-sm font-extrabold uppercase tracking-[0.2em] transition-all duration-200 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  style={
                    subscribed
                      ? {
                          backgroundColor:
                            "color-mix(in srgb, var(--brand-color, #FA4860) 10%, var(--surface-bg))",
                          color: "var(--brand-color, #FA4860)",
                          border: "1px solid var(--brand-color, #FA4860)",
                          fontFamily: fontStack,
                        }
                      : {
                          backgroundColor: isButtonHovered
                            ? "var(--btn-primary-hover-bg, var(--brand-color-hover, #e03e54))"
                            : "var(--btn-primary-bg, var(--brand-color, #FA4860))",
                          color: isButtonHovered
                            ? "var(--btn-primary-hover-text, #FFFFFF)"
                            : "var(--btn-primary-text, #FFFFFF)",
                          border: "1px solid transparent",
                          fontFamily: fontStack,
                        }
                  }
                >
                  {loading ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : subscribed ? (
                    <Check className="size-4" />
                  ) : isButtonHovered ? (
                    <BellRing className="size-4" />
                  ) : (
                    <Bell className="size-4" />
                  )}
                  <span>{loading ? "SAVING..." : subscribed ? "NOTIFIED" : "NOTIFY ME"}</span>
                </button>

                <Link
                  href="/videos"
                  className="inline-flex items-center justify-center gap-2 px-6 sm:px-7 py-3.5 sm:py-4 text-xs sm:text-sm font-extrabold uppercase tracking-[0.18em] border transition-opacity hover:opacity-75 whitespace-nowrap"
                  style={{
                    borderColor: "var(--border-color)",
                    color: "var(--text-primary)",
                    backgroundColor: "transparent",
                    fontFamily: fontStack,
                  }}
                >
                  <span>Browse Videos</span>
                  <ArrowRight className="size-4" />
                </Link>
              </div>

              {justToggled && (
                <div
                  className="px-4 py-2.5 text-xs font-medium border"
                  style={{
                    backgroundColor: "var(--surface-bg)",
                    borderColor: subscribed
                      ? "var(--brand-color, #FA4860)"
                      : "var(--border-color)",
                    color: subscribed ? "var(--text-primary)" : "var(--text-muted)",
                  }}
                >
                  {subscribed
                    ? "You'll be notified by email as soon as this scene premieres."
                    : "Notification removed."}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  )
}
