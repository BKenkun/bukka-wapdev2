"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { toast } from "sonner"
import {
  ArrowRight,
  Check,
  Clock,
  Copy,
  Loader2,
  ShieldCheck,
  Tag,
} from "lucide-react"
import type { CampaignLandingRecord } from "@/lib/campaign-landings"
import { useTranslations } from "@/components/locale-provider"

interface TargetProductSummary {
  id: string
  name: string
  slug: string
  price: number
  imageUrl: string | null
}

interface CampaignLandingClientProps {
  landing: CampaignLandingRecord
  targetProduct: TargetProductSummary | null
  referralCodeParam: string | null
}

interface CountdownParts {
  days: number
  hours: number
  minutes: number
  seconds: number
  expired: boolean
}

function computeCountdown(expiresAt: string | null): CountdownParts | null {
  if (!expiresAt) return null
  const targetMs = new Date(expiresAt).getTime()
  if (Number.isNaN(targetMs)) return null
  const diff = targetMs - Date.now()
  if (diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, expired: true }
  }
  const totalSec = Math.floor(diff / 1000)
  const days = Math.floor(totalSec / 86400)
  const hours = Math.floor((totalSec % 86400) / 3600)
  const minutes = Math.floor((totalSec % 3600) / 60)
  const seconds = totalSec % 60
  return { days, hours, minutes, seconds, expired: false }
}

export function CampaignLandingClient({
  landing,
  targetProduct,
  referralCodeParam,
}: CampaignLandingClientProps) {
  const router = useRouter()
  const t = useTranslations("campaignLanding")
  const [countdown, setCountdown] = React.useState<CountdownParts | null>(() =>
    computeCountdown(landing.expiresAt)
  )
  const [copiedCode, setCopiedCode] = React.useState(false)
  const [ctaLoading, setCtaLoading] = React.useState(false)
  const [openFaqIndex, setOpenFaqIndex] = React.useState<number | null>(0)

  const expiryRedirectedRef = React.useRef(false)

  React.useEffect(() => {
    if (!landing.expiresAt) return
    const checkAndRedirectIfExpired = (parts: CountdownParts | null) => {
      if (parts?.expired && !expiryRedirectedRef.current) {
        expiryRedirectedRef.current = true
        toast.info(t("offerExpiredRedirect"))
        const dest = referralCodeParam
          ? `/suscripciones?ref=${encodeURIComponent(referralCodeParam)}`
          : "/suscripciones"
        router.replace(dest)
      }
    }

    checkAndRedirectIfExpired(computeCountdown(landing.expiresAt))
    const timer = window.setInterval(() => {
      const next = computeCountdown(landing.expiresAt)
      setCountdown(next)
      checkAndRedirectIfExpired(next)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [landing.expiresAt, referralCodeParam, router, t])

  const handleCopyPromo = async () => {
    if (!landing.promoCode) return
    try {
      await navigator.clipboard.writeText(landing.promoCode)
      setCopiedCode(true)
      toast.success(t("promoCopied", { code: landing.promoCode }))
      window.setTimeout(() => setCopiedCode(false), 2000)
    } catch {
      toast.error(t("promoCopyError"))
    }
  }

  const handlePrimaryCta = async () => {
    if (ctaLoading) return

    if (landing.ctaMode === "subscriptions_promo") {
      const qs = new URLSearchParams()
      if (landing.promoCode) qs.set("promo", landing.promoCode)
      if (landing.targetPlanSlug) qs.set("plan", landing.targetPlanSlug)
      if (referralCodeParam) qs.set("ref", referralCodeParam)
      const query = qs.toString()
      router.push(query ? `/suscripciones?${query}` : "/suscripciones")
      return
    }

    if (landing.ctaMode === "product_checkout") {
      if (!targetProduct) {
        router.push("/shop")
        return
      }
      setCtaLoading(true)
      try {
        const res = await fetch("/api/cart", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            productId: targetProduct.id,
            quantity: 1,
          }),
        })
        if (!res.ok) {
          toast.error(t("checkoutRedirectError"))
          router.push(`/shop/${targetProduct.slug}`)
          return
        }
        const qs = new URLSearchParams()
        if (landing.promoCode) qs.set("promo", landing.promoCode)
        if (referralCodeParam) qs.set("ref", referralCodeParam)
        const query = qs.toString()
        router.push(query ? `/checkout?${query}` : "/checkout")
      } catch {
        toast.error(t("checkoutRedirectError"))
      } finally {
        setCtaLoading(false)
      }
      return
    }

    // Mode 3: Custom validated URL
    const dest = landing.customCtaUrl.trim()
    if (!dest) {
      router.push("/suscripciones")
      return
    }
    if (dest.startsWith("/")) {
      router.push(dest)
    } else if (dest.startsWith("https://")) {
      window.location.href = dest
    }
  }

  const pad = (n: number) => String(n).padStart(2, "0")

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: "var(--global-bg)", color: "var(--text-primary)" }}
    >
      {/* Hero Section */}
      <section className="w-full border-b" style={{ borderColor: "var(--border-color)" }}>
        <div className="max-w-[1280px] mx-auto px-4 md:px-8 py-12 md:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className={landing.heroImageUrl ? "lg:col-span-6 space-y-6" : "lg:col-span-9 space-y-6"}>
              {landing.eyebrow && (
                <div
                  className="text-xs font-bold uppercase tracking-[0.2em]"
                  style={{ color: "var(--accent-color, #FA4860)" }}
                >
                  {landing.eyebrow}
                </div>
              )}

              <h1
                className="font-bold tracking-tight leading-[1.08]"
                style={{
                  fontSize: "clamp(2.25rem, 4vw, 3.75rem)",
                  color: "var(--text-primary)",
                }}
              >
                {landing.headline}
              </h1>

              {landing.subheadline && (
                <p
                  className="text-base md:text-lg leading-relaxed max-w-2xl"
                  style={{ color: "var(--text-muted)" }}
                >
                  {landing.subheadline}
                </p>
              )}

              {/* Live Tabular Countdown */}
              {countdown && !countdown.expired && (
                <div
                  className="inline-flex flex-wrap items-center gap-4 border px-4 py-3"
                  style={{
                    borderColor: "var(--border-color)",
                    backgroundColor: "var(--surface-bg)",
                  }}
                >
                  <div
                    className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider"
                    style={{ color: "var(--accent-color, #FA4860)" }}
                  >
                    <Clock className="size-3.5" />
                    {t("offerEndsIn")}
                  </div>
                  <div className="flex items-center gap-3 font-mono text-base font-bold tabular-nums">
                    <span>
                      {pad(countdown.days)}
                      <span className="text-[11px] font-sans font-normal ml-0.5 opacity-60">d</span>
                    </span>
                    <span className="opacity-30">:</span>
                    <span>
                      {pad(countdown.hours)}
                      <span className="text-[11px] font-sans font-normal ml-0.5 opacity-60">h</span>
                    </span>
                    <span className="opacity-30">:</span>
                    <span>
                      {pad(countdown.minutes)}
                      <span className="text-[11px] font-sans font-normal ml-0.5 opacity-60">m</span>
                    </span>
                    <span className="opacity-30">:</span>
                    <span>
                      {pad(countdown.seconds)}
                      <span className="text-[11px] font-sans font-normal ml-0.5 opacity-60">s</span>
                    </span>
                  </div>
                </div>
              )}

              {/* Primary CTA */}
              <div className="pt-2 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={handlePrimaryCta}
                  disabled={ctaLoading}
                  className="inline-flex items-center justify-center gap-2.5 px-8 py-4 text-sm font-bold uppercase tracking-wider text-white transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
                  style={{ backgroundColor: "var(--accent-color, #FA4860)" }}
                >
                  {ctaLoading ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <>
                      {landing.ctaLabel}
                      <ArrowRight className="size-4" />
                    </>
                  )}
                </button>

                {landing.ctaMode === "product_checkout" && targetProduct && (
                  <div className="text-sm tabular-nums" style={{ color: "var(--text-muted)" }}>
                    <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
                      {targetProduct.name}
                    </span>
                    {" · "}
                    <span className="font-bold" style={{ color: "var(--accent-color, #FA4860)" }}>
                      {targetProduct.price.toFixed(2)} €
                    </span>
                  </div>
                )}
              </div>

              {referralCodeParam && (
                <div
                  className="inline-flex items-center gap-2 text-xs border-l-2 pl-3 py-1"
                  style={{
                    borderColor: "var(--accent-color, #FA4860)",
                    color: "var(--text-muted)",
                  }}
                >
                  <ShieldCheck className="size-3.5 shrink-0" style={{ color: "var(--accent-color, #FA4860)" }} />
                  <span>
                    {t("referralActiveNote", { code: referralCodeParam.toUpperCase() })}
                  </span>
                </div>
              )}
            </div>

            {landing.heroImageUrl && (
              <div className="lg:col-span-6">
                <div
                  className="w-full aspect-video overflow-hidden border"
                  style={{
                    borderColor: "var(--border-color)",
                    backgroundColor: "var(--surface-bg)",
                  }}
                >
                  <img
                    src={landing.heroImageUrl}
                    alt={landing.headline}
                    className="w-full h-full object-cover block"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Proof Strip (optional) */}
      {landing.proofItems.length > 0 && (
        <section className="w-full border-b" style={{ borderColor: "var(--border-color)", backgroundColor: "var(--surface-bg)" }}>
          <div className="max-w-[1280px] mx-auto px-4 md:px-8">
            <div
              className="grid grid-cols-2 md:grid-cols-4 divide-x"
              style={{ borderColor: "var(--border-color)" }}
            >
              {landing.proofItems.map((item, idx) => (
                <div key={idx} className="py-6 px-4 md:px-6">
                  <div
                    className="text-2xl md:text-3xl font-bold tracking-tight tabular-nums"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {item.metric}
                  </div>
                  <div
                    className="text-xs uppercase tracking-wider mt-1"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {item.label}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Offer & Promo Code Highlight Block */}
      {(landing.promoCode || landing.offerLabel || landing.offerDescription) && (
        <section className="w-full py-12 md:py-16">
          <div className="max-w-[1280px] mx-auto px-4 md:px-8">
            <div
              className="border p-6 md:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
              style={{
                borderColor: "var(--border-color)",
                backgroundColor: "var(--surface-bg)",
              }}
            >
              <div className="lg:col-span-7 space-y-2">
                {landing.offerLabel && (
                  <div
                    className="text-xs font-bold uppercase tracking-[0.18em] flex items-center gap-2"
                    style={{ color: "var(--accent-color, #FA4860)" }}
                  >
                    <Tag className="size-3.5" />
                    {landing.offerLabel}
                  </div>
                )}
                {landing.offerDescription && (
                  <p className="text-base md:text-lg leading-relaxed" style={{ color: "var(--text-primary)" }}>
                    {landing.offerDescription}
                  </p>
                )}
              </div>

              {landing.promoCode && (
                <div className="lg:col-span-5">
                  <div
                    className="border border-dashed p-5 flex items-center justify-between gap-4"
                    style={{
                      borderColor: "var(--accent-color, #FA4860)",
                      backgroundColor: "color-mix(in srgb, var(--accent-color, #FA4860) 8%, transparent)",
                    }}
                  >
                    <div>
                      <div
                        className="text-[10px] font-bold uppercase tracking-[0.2em]"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {t("promoCodeLabel")}
                      </div>
                      <div className="font-mono text-2xl font-extrabold tracking-[0.18em] mt-1">
                        {landing.promoCode}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyPromo}
                      className="border px-3.5 py-2.5 text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
                      style={{
                        borderColor: "var(--border-color)",
                        backgroundColor: "var(--surface-bg)",
                        color: "var(--text-primary)",
                      }}
                    >
                      {copiedCode ? (
                        <>
                          <Check className="size-3.5 text-emerald-500" />
                          {t("copied")}
                        </>
                      ) : (
                        <>
                          <Copy className="size-3.5" />
                          {t("copy")}
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Editorial Numbered Benefits (Asymmetric Bento) */}
      {landing.benefits.length > 0 && (
        <section className="w-full py-12 md:py-16 border-t" style={{ borderColor: "var(--border-color)" }}>
          <div className="max-w-[1280px] mx-auto px-4 md:px-8 space-y-8">
            <div className="space-y-2">
              <div
                className="text-xs font-bold uppercase tracking-[0.2em]"
                style={{ color: "var(--accent-color, #FA4860)" }}
              >
                {t("includedEyebrow")}
              </div>
              <h2 className="text-2xl md:text-3xl font-bold tracking-tight">
                {t("includedTitle")}
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-6 gap-5">
              {landing.benefits.map((b, idx) => {
                // Asymmetric editorial span: marquee lead items get wider footprint
                const isWide =
                  landing.benefits.length >= 3 && (idx === 0 || idx === 3)
                const colClass = isWide ? "md:col-span-4" : "md:col-span-2"
                const num = String(idx + 1).padStart(2, "0")
                return (
                  <div
                    key={idx}
                    className={`${colClass} border p-6 md:p-8 flex flex-col justify-between gap-4`}
                    style={{
                      borderColor: "var(--border-color)",
                      backgroundColor: "var(--surface-bg)",
                    }}
                  >
                    <div
                      className="font-mono text-xs font-bold tracking-widest"
                      style={{ color: "var(--accent-color, #FA4860)" }}
                    >
                      {num}
                    </div>
                    <div className="space-y-2">
                      <h3 className="text-lg font-bold tracking-tight">
                        {b.title}
                      </h3>
                      {b.description && (
                        <p
                          className="text-sm leading-relaxed"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {b.description}
                        </p>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </section>
      )}

      {/* Optional FAQs */}
      {landing.faqs.length > 0 && (
        <section className="w-full py-12 md:py-16 border-t" style={{ borderColor: "var(--border-color)" }}>
          <div className="max-w-[900px] mx-auto px-4 md:px-8 space-y-6">
            <h2 className="text-2xl font-bold tracking-tight">{t("faqTitle")}</h2>
            <div className="divide-y border-y" style={{ borderColor: "var(--border-color)" }}>
              {landing.faqs.map((faq, idx) => {
                const isOpen = openFaqIndex === idx
                return (
                  <div key={idx} className="py-4">
                    <button
                      type="button"
                      onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                      className="w-full text-left flex items-center justify-between gap-4 cursor-pointer"
                    >
                      <span className="font-semibold text-base">{faq.question}</span>
                      <span
                        className="font-mono text-lg shrink-0"
                        style={{ color: "var(--accent-color, #FA4860)" }}
                      >
                        {isOpen ? "−" : "+"}
                      </span>
                    </button>
                    {isOpen && (
                      <p
                        className="mt-3 text-sm leading-relaxed"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {faq.answer}
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </section>
      )}

      {/* Final Conversion Block */}
      <section
        className="w-full py-14 md:py-20 border-t mt-auto"
        style={{
          borderColor: "var(--border-color)",
          backgroundColor: "var(--surface-bg)",
        }}
      >
        <div className="max-w-[900px] mx-auto px-4 md:px-8 text-center space-y-6">
          <h2 className="text-2xl md:text-4xl font-bold tracking-tight">
            {landing.headline}
          </h2>
          {landing.promoCode && (
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              {t("promoAutoAppliedHint", { code: landing.promoCode })}
            </p>
          )}
          <div className="pt-1">
            <button
              type="button"
              onClick={handlePrimaryCta}
              disabled={ctaLoading}
              className="inline-flex items-center justify-center gap-2.5 px-10 py-4 text-sm font-bold uppercase tracking-wider text-white transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
              style={{ backgroundColor: "var(--accent-color, #FA4860)" }}
            >
              {ctaLoading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <>
                  {landing.ctaLabel}
                  <ArrowRight className="size-4" />
                </>
              )}
            </button>
          </div>
          <div className="pt-4 text-xs flex flex-wrap justify-center gap-4" style={{ color: "var(--text-muted)" }}>
            <Link href="/p/terms-of-service" className="hover:underline">
              {t("termsLink")}
            </Link>
            <span>·</span>
            <Link href="/p/privacy-policy" className="hover:underline">
              {t("privacyLink")}
            </Link>
            <span>·</span>
            <Link href="/contact" className="hover:underline">
              {t("contactLink")}
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
