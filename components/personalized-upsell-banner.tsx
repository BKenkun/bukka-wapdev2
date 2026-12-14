"use client"

import { useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { BannerKicker } from "@/components/banner-kicker"
import { useTranslations } from "@/components/locale-provider"
import type { PersonalizedUpsellOffer } from "@/lib/personalized-upsell"

interface PersonalizedUpsellBannerProps {
  offer: PersonalizedUpsellOffer
  compact?: boolean
}

export function PersonalizedUpsellBanner({
  offer,
  compact = false,
}: PersonalizedUpsellBannerProps) {
  const t = useTranslations("subscriptions")
  const [imageError, setImageError] = useState(false)
  const hasImage = Boolean(offer.backgroundImage && !imageError)

  return (
    <section
      className={`relative w-full overflow-hidden bg-[#0E0E10] ${
        compact ? "min-h-[240px] sm:min-h-[260px]" : "min-h-[280px] sm:min-h-[320px]"
      } flex items-center`}
      style={{ border: "1px solid var(--border-color)" }}
    >
      {/* Background visual with resilient editorial fallback */}
      <div className="absolute inset-0 z-0">
        {hasImage && offer.backgroundImage ? (
          <Image
            src={offer.backgroundImage}
            alt={offer.title}
            fill
            sizes="(max-width: 1024px) 100vw, 961px"
            className="object-cover object-center"
            referrerPolicy="no-referrer"
            onError={() => setImageError(true)}
          />
        ) : (
          <div
            aria-hidden="true"
            className="w-full h-full"
            style={{
              background:
                "radial-gradient(circle at 80% 30%, color-mix(in srgb, var(--brand-color) 28%, #111114) 0%, #0E0E10 65%)",
            }}
          />
        )}
      </div>

      {/* Measured multi-stop scrim matching site CtaBanner aesthetic */}
      <div
        aria-hidden="true"
        className="absolute inset-0 z-[1] bg-gradient-to-r from-black/90 via-black/75 to-black/45"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 z-[2] bg-gradient-to-t from-black/60 via-transparent to-black/30 pointer-events-none"
      />

      {/* Editorial Banner Content */}
      <div className="relative z-10 w-full px-6 py-8 sm:px-10 sm:py-10 md:px-12 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
        <div className="max-w-2xl text-left">
          <BannerKicker text={offer.kicker} align="left" className="mb-3" />

          <h2
            className="font-black uppercase tracking-[-0.02em] leading-[1.05] text-white [text-wrap:balance] drop-shadow-[0_4px_20px_rgba(0,0,0,0.65)]"
            style={{
              fontSize: compact
                ? "clamp(1.45rem, 2.8vw, 2.15rem)"
                : "clamp(1.65rem, 3.4vw, 2.55rem)",
              fontFamily: "var(--global-font, var(--font-montserrat, Montserrat, sans-serif))",
            }}
          >
            {offer.title}
          </h2>

          <p
            className="mt-3 text-sm sm:text-[15px] text-white/85 leading-relaxed max-w-xl"
            style={{
              fontFamily: "var(--global-font, var(--font-montserrat, Montserrat, sans-serif))",
            }}
          >
            {offer.description}
          </p>

          {offer.highlights.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-white/75 tracking-wide">
              {offer.highlights.map((item, idx) => (
                <span key={item} className="inline-flex items-center gap-2.5">
                  {idx > 0 && (
                    <span aria-hidden="true" className="text-white/35">
                      ·
                    </span>
                  )}
                  <span>{item}</span>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Right CTA & Price */}
        <div className="flex flex-col items-start lg:items-end gap-2.5 shrink-0">
          {offer.priceLabel && (
            <p className="text-xs sm:text-sm font-semibold text-white/85 tracking-wide tabular-nums">
              {t("upsell.fromLabel")}{" "}
              <span className="text-white font-bold text-base sm:text-lg">{offer.priceLabel}</span>
            </p>
          )}
          <Link
            href={offer.ctaHref}
            className="inline-flex items-center justify-center gap-2.5 uppercase px-7 py-3.5 font-extrabold text-xs sm:text-sm tracking-[0.18em] text-white transition-opacity hover:opacity-90 whitespace-nowrap shadow-[0_8px_24px_rgba(0,0,0,0.35)]"
            style={{
              backgroundColor: "var(--brand-color, #FA4860)",
              fontFamily: "var(--global-font, var(--font-montserrat, Montserrat, sans-serif))",
            }}
          >
            <span>{offer.ctaLabel}</span>
            <ArrowRight className="size-4 shrink-0" />
          </Link>
        </div>
      </div>
    </section>
  )
}
