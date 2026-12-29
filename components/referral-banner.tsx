"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { X, TicketPercent } from "lucide-react"
import { useTranslations } from "@/components/locale-provider"

const COOKIE_NAME = "ref_code"
const DISMISS_KEY = "ref_banner_dismissed"

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null
  const match = document.cookie
    .split("; ")
    .find((row) => row.startsWith(`${name}=`))
  return match ? decodeURIComponent(match.split("=").slice(1).join("=")) : null
}

interface BannerInfo {
  code: string
  discountPercent: number
  label: string | null
  ownerName: string
}

/**
 * Banner persistente cuando el usuario llegó con un enlace de referido (?ref=).
 * Deja claro que el cupón está aplicado y guía a la página de suscripciones.
 */
export function ReferralBanner() {
  const pathname = usePathname()
  const t = useTranslations("referralBanner")
  const [info, setInfo] = useState<BannerInfo | null>(null)
  const [dismissed, setDismissed] = useState(true)

  useEffect(() => {
    if (typeof window === "undefined") return

    const code = readCookie(COOKIE_NAME)
    if (!code) return

    if (sessionStorage.getItem(DISMISS_KEY) === code) {
      setDismissed(true)
      return
    }
    setDismissed(false)

    let cancelled = false
    fetch("/api/referral-codes/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, context: "subscription", amount: 0 }),
    })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled || !data?.valid) return
        setInfo({
          code: data.code,
          discountPercent: Number(data.discountPercent) || 0,
          label: data.label,
          ownerName: data.owner?.name || data.code,
        })
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [pathname])

  if (!info || dismissed) return null

  // En el propio flujo de suscripción/checkout ya se ve el cupón aplicado
  if (
    pathname?.startsWith("/suscripciones") ||
    pathname?.startsWith("/my-account/subscription") ||
    pathname?.startsWith("/checkout")
  ) {
    return null
  }

  const handleDismiss = () => {
    sessionStorage.setItem(DISMISS_KEY, info.code)
    setDismissed(true)
  }

  const renderDiscountSentence = () => {
    const percentToken = `${info.discountPercent}%`
    const fullText = t("appliedDiscount", { percent: info.discountPercent })
    const idx = fullText.indexOf(percentToken)
    if (idx === -1) return fullText
    return (
      <>
        {fullText.slice(0, idx)}
        <span className="font-bold">{percentToken}</span>
        {fullText.slice(idx + percentToken.length)}
      </>
    )
  }

  return (
    <div
      className="w-full px-4 py-2.5 flex items-center justify-center gap-3 text-sm"
      style={{
        backgroundColor: "color-mix(in srgb, var(--brand-color) 15%, var(--global-bg))",
        color: "var(--text-primary)",
        fontFamily: "var(--global-font)",
        borderBottom: "1px solid color-mix(in srgb, var(--brand-color) 30%, transparent)",
      }}
    >
      <TicketPercent className="w-4 h-4 shrink-0" style={{ color: "var(--brand-color)" }} />
      <p className="text-center">
        <span className="font-semibold">
          {t("couponOwner", { owner: info.ownerName, code: info.code })}
        </span>{" "}
        {info.discountPercent > 0 ? renderDiscountSentence() : t("appliedGeneric")}
      </p>
      <Link
        href="/suscripciones"
        className="shrink-0 font-bold uppercase text-xs px-3 py-1.5 hover:opacity-90 transition-opacity"
        style={{ backgroundColor: "var(--brand-color)", color: "#ffffff" }}
      >
        {t("choosePlan")}
      </Link>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label={t("dismiss")}
        className="shrink-0 p-1 hover:opacity-70 transition-opacity cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  )
}
