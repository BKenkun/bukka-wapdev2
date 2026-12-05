"use client"

import { useEffect, useRef, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, ArrowRight, Bell, BellRing, Check, Loader2 } from "lucide-react"
import { useAuthModal } from "@/components/auth/auth-modal-provider"
import { BannerKicker } from "@/components/banner-kicker"
import { safeParseJson } from "@/lib/safe-json"

interface PerformerComingSoonViewProps {
  performer: {
    id: string
    slug: string
    name: string
    bio?: string | null
    location?: string | null
    verified?: boolean
    profileImage: string | null
    coverImage: string | null
    comingSoonDate: string | null
    upcomingVideos?: Array<{
      id: string
      slug: string
      title: string
    }>
  }
}

interface TimeLeft {
  days: number
  hours: number
  minutes: number
  seconds: number
}

function VerifiedBadge({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Verified performer"
    >
      <path
        d="M14.0488 5.53954C14.464 5.44421 14.8939 5.62231 15.1201 5.98327L16.114 7.56981C16.1942 7.69788 16.3025 7.80609 16.4305 7.88633L18.0171 8.88028C18.378 9.10642 18.5561 9.53639 18.4608 9.95153L18.0418 11.7762C18.008 11.9235 18.008 12.0765 18.0418 12.2238L18.4608 14.0485C18.5561 14.4637 18.378 14.8936 18.0171 15.1198L16.4305 16.1137C16.3025 16.194 16.1942 16.3022 16.114 16.4302L15.1201 18.0168C14.8939 18.3777 14.464 18.5558 14.0488 18.4605L12.2241 18.0415C12.0768 18.0077 11.9238 18.0077 11.7765 18.0415L9.95181 18.4605C9.53667 18.5558 9.1067 18.3777 8.88057 18.0168L7.88661 16.4302C7.80638 16.3022 7.69816 16.194 7.57009 16.1137L5.98355 15.1198C5.62259 14.8936 5.44449 14.4637 5.53983 14.0485L5.95885 12.2238C5.99267 12.0766 5.99267 11.9235 5.95885 11.7762L5.53983 9.95153C5.44449 9.53639 5.62259 9.10642 5.98355 8.88028L7.57009 7.88633C7.69816 7.69788 7.80638 7.69788 7.88661 7.56981L8.88057 5.98327C9.1067 5.62231 9.53667 5.44421 9.95181 5.53954L11.7765 5.95856C11.9238 5.99239 12.0768 5.99239 12.2241 5.95856L14.0488 5.53954Z"
        stroke="var(--pc-verified-color, #00aaff)"
        strokeWidth="1.5"
      />
      <path
        d="M9.51538 12.5362L11.55 14.4846L14.4846 9.51538"
        stroke="var(--pc-verified-color, #00aaff)"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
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

export function PerformerComingSoonView({ performer }: PerformerComingSoonViewProps) {
  const router = useRouter()
  const { openAuthModal } = useAuthModal()
  const [timeLeft, setTimeLeft] = useState<TimeLeft>({ days: 0, hours: 0, minutes: 0, seconds: 0 })
  const [formattedRelease, setFormattedRelease] = useState<string | null>(null)
  const [subscribed, setSubscribed] = useState(false)
  const [loading, setLoading] = useState(false)
  const [isButtonHovered, setIsButtonHovered] = useState(false)
  const [justToggled, setJustToggled] = useState(false)
  const unlockedTriggeredRef = useRef(false)

  useEffect(() => {
    let active = true
    fetch(`/api/performers/${encodeURIComponent(performer.id)}/notify`, {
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
  }, [performer.id])

  useEffect(() => {
    unlockedTriggeredRef.current = false
    if (!performer.comingSoonDate) {
      setFormattedRelease(null)
      return
    }

    const targetDate = new Date(performer.comingSoonDate)
    const targetMs = targetDate.getTime()
    if (Number.isNaN(targetMs)) return

    setFormattedRelease(formatEuropeanEnglishDate(targetDate))

    const update = () => {
      const diff = targetMs - Date.now()
      if (diff <= 0) {
        setTimeLeft({ days: 0, hours: 0, minutes: 0, seconds: 0 })
        if (!unlockedTriggeredRef.current) {
          unlockedTriggeredRef.current = true
          fetch("/api/performers/release", { method: "POST" })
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
  }, [performer.comingSoonDate, router])

  const handleNotify = async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/performers/${encodeURIComponent(performer.id)}/notify`, {
        method: "POST",
        credentials: "include",
      })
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
      // ignore
    } finally {
      setLoading(false)
    }
  }

  const pad = (n: number) => n.toString().padStart(2, "0")
  const previewImage = performer.profileImage || performer.coverImage || "/images/img.png"
  const fontStack = "var(--global-font, var(--font-montserrat, Montserrat, sans-serif))"
  const upcomingVideos = performer.upcomingVideos ?? []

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
          {/* Quiet editorial back link matching VideoComingSoonView */}
          <div className="mb-6">
            <Link
              href="/performers"
              className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] transition-opacity hover:opacity-75"
              style={{ color: "var(--text-muted)" }}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Performers</span>
            </Link>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            {/* Left Column: Crisp Editorial Performer Portrait */}
            <div className="lg:col-span-5 flex justify-center lg:justify-start">
              <div
                className="relative w-full max-w-md aspect-[3/4] overflow-hidden border"
                style={{
                  backgroundColor: "var(--surface-bg)",
                  borderColor: "var(--border-color)",
                }}
              >
                <Image
                  src={previewImage}
                  alt={performer.name}
                  fill
                  referrerPolicy="no-referrer"
                  className="object-cover"
                  sizes="(max-width: 1024px) 100vw, 42vw"
                  priority
                />
                {/* Cinematic vignette matching VideoComingSoonView */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-black/25 pointer-events-none"
                />

                <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <BannerKicker text="SCHEDULED DEBUT" align="left" />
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

            {/* Right Column: Editorial Typography + Open Countdown matching VideoComingSoonView */}
            <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
              {/* Editorial Kicker */}
              <div
                className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.26em]"
                style={{ fontFamily: fontStack }}
              >
                <span style={{ color: "var(--brand-color, #FA4860)" }}>NEW PERFORMER</span>
                <span
                  aria-hidden="true"
                  className="font-light select-none"
                  style={{ color: "color-mix(in srgb, var(--text-muted) 45%, transparent)" }}
                >
                  |
                </span>
                <span style={{ color: "var(--text-primary)" }}>
                  {performer.location ? performer.location : "COMING SOON"}
                </span>
              </div>

              {/* Monumental Uppercase Display Headline */}
              <div className="space-y-3.5">
                <div className="flex items-center gap-3 flex-wrap">
                  <h1
                    className="font-black uppercase tracking-[-0.02em] leading-[1.04] [text-wrap:balance]"
                    style={{
                      color: "var(--text-primary)",
                      fontSize: "clamp(1.85rem, 3.6vw, 3rem)",
                      fontFamily: fontStack,
                    }}
                  >
                    {performer.name}
                  </h1>
                  {performer.verified && <VerifiedBadge className="w-7 h-7 flex-shrink-0" />}
                </div>

                {(upcomingVideos.length > 0 || formattedRelease) && (
                  <div className="flex flex-col gap-1.5 pt-0.5">
                    {upcomingVideos.length > 0 && (
                      <div
                        className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"
                        style={{ color: "var(--text-muted)" }}
                      >
                        <span className="font-bold uppercase tracking-[0.2em] text-[11px]">
                          {upcomingVideos.length === 1 ? "Debut Scene" : "Upcoming Scenes"}
                        </span>
                        {upcomingVideos.map((video, idx) => (
                          <span key={video.id} className="inline-flex items-center gap-2">
                            <Link
                              href={`/videos/${video.slug}`}
                              className="font-extrabold uppercase tracking-[0.08em] hover:underline transition-opacity hover:opacity-80"
                              style={{ color: "var(--link-color, var(--brand-color, #FA4860))" }}
                            >
                              {video.title}
                            </Link>
                            {idx < upcomingVideos.length - 1 && (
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
                          Debuts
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

              {/* Bio or fallback description */}
              <p
                className="text-sm sm:text-[15px] font-medium leading-relaxed tracking-[0.01em] max-w-2xl"
                style={{ color: "var(--text-muted)" }}
              >
                {performer.bio ||
                  "This performer's profile is scheduled and will unlock automatically as soon as the countdown reaches zero."}
              </p>

              {/* Open Monumental Countdown Clock matching VideoComingSoonView */}
              {performer.comingSoonDate ? (
                <div
                  className="pt-2 flex items-start gap-2.5 sm:gap-4 xl:gap-5"
                  aria-label="Debut countdown"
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
                      <div className="flex flex-col items-center min-w-[50px] sm:min-w-[66px]">
                        <span
                          className="font-black tabular-nums leading-none tracking-[-0.03em]"
                          style={{
                            color: "var(--text-primary)",
                            fontSize: "clamp(2rem, 3.6vw, 3.25rem)",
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

              {/* Primary + Secondary CTAs matching VideoComingSoonView */}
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
                  href="/performers"
                  className="inline-flex items-center justify-center gap-2 px-6 sm:px-7 py-3.5 sm:py-4 text-xs sm:text-sm font-extrabold uppercase tracking-[0.18em] border transition-opacity hover:opacity-75 whitespace-nowrap"
                  style={{
                    borderColor: "var(--border-color)",
                    color: "var(--text-primary)",
                    backgroundColor: "transparent",
                    fontFamily: fontStack,
                  }}
                >
                  <span>Browse Performers</span>
                  <ArrowRight className="size-4" />
                </Link>
              </div>

              {justToggled && (
                <div
                  className="px-4 py-2.5 text-xs font-medium border max-w-md"
                  style={{
                    backgroundColor: "var(--surface-bg)",
                    borderColor: subscribed
                      ? "var(--brand-color, #FA4860)"
                      : "var(--border-color)",
                    color: subscribed ? "var(--text-primary)" : "var(--text-muted)",
                  }}
                >
                  {subscribed
                    ? "You'll be notified by email as soon as this performer debuts."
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
