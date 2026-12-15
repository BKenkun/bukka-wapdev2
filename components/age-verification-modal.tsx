"use client"

import * as React from "react"
import { ArrowRight, Check, Loader2, Mail, ShieldCheck } from "lucide-react"
import { useTranslations } from "@/components/locale-provider"
import { LocaleSwitcher } from "@/components/locale-switcher"

function normalizeStockText(value: string): string {
  return value
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/[.!]+$/, "")
}

const STOCK_ENGLISH_TITLES = new Set([
  "this is an adult website",
  "this website contains age-restricted content",
  "this website contains adult content",
  "warning: this website is for adults only",
  "warning: adult content",
  "notice: adult content",
  "age verification required",
  "age verification",
  "adults only",
  "este sitio web contiene contenido para adultos",
  "este sitio web contiene contenido restringido por edad",
  "verificación de edad",
  "verificación de edad requerida",
])

const STOCK_ENGLISH_DESCRIPTIONS = new Set([
  "this website contains age-restricted material, including nudity and explicit depictions of sexual activity. by entering, you affirm that you are at least 18 years of age or the age of majority in the jurisdiction from which you are accessing the website, and that you consent to viewing sexually explicit content",
  "this website contains age-restricted adult content. by entering, you confirm that you are at least 18 years old",
  "this website contains age-restricted content",
])

const STOCK_ENGLISH_ENTER = new Set([
  "yes, i'm older than 18",
  "yes, i am older than 18",
  "yes, i am 18 or older",
  "i am 18 or older - enter",
  "i am 18 years or older - enter",
  "i'm 18 or older - enter",
  "i'm 18 years or older - enter",
  "i am 18+ - enter",
  "i am over 18 - enter",
  "enter",
  "enter site",
  "sí, soy mayor de 18",
  "soy mayor de 18 años - entrar",
  "tengo 18 años o más - entrar",
  "entrar",
])

const STOCK_ENGLISH_EXIT = new Set([
  "i am under 18 - exit",
  "i am under 18 years old - exit",
  "i'm under 18 - exit",
  "i am under 18 - leave",
  "exit",
  "leave",
  "soy menor de 18 - salir",
  "soy menor de 18 años - salir",
  "salir",
])

interface AgeVerificationModalProps {
  enabled?: boolean
  okysafeEnabled?: boolean
  title?: string
  description?: string
  enterButtonText?: string
  exitButtonText?: string
  exitUrl?: string
  initialError?: string
  onVerified?: () => void
}

export function AgeVerificationModal({
  enabled = true,
  okysafeEnabled = true,
  title = "This is an Adult Website",
  description = "This website contains age-restricted material, including nudity and explicit depictions of sexual activity. By entering, you affirm that you are at least 18 years of age or the age of majority in the jurisdiction from which you are accessing the website, and that you consent to viewing sexually explicit content.",
  enterButtonText = "Yes, I'm older than 18",
  exitButtonText = "I am under 18 - Exit",
  exitUrl = "https://www.google.com",
  initialError = "",
  onVerified,
}: AgeVerificationModalProps) {
  const t = useTranslations("ageGate")
  const [email, setEmail] = React.useState("")
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const [isInputFocused, setIsInputFocused] = React.useState(false)
  const [error, setError] = React.useState(initialError)

  React.useEffect(() => {
    if (initialError) {
      setError(initialError)
    }
  }, [initialError])

  // Lock background page scroll while age gate is active
  React.useEffect(() => {
    if (!enabled) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [enabled])

  const handleOkySafeSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setIsSubmitting(true)

    try {
      const res = await fetch("/api/verification/okysafe/initiate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      })

      const data = await res.json()

      if (!res.ok) {
        setError(data.error || t("errorStarting"))
        return
      }

      if (data.alreadyVerified) {
        onVerified?.()
        return
      }

      if (data.verificationUrl) {
        window.location.href = data.verificationUrl
      }
    } catch {
      setError(t("errorConnection"))
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleSimpleAccept = () => {
    onVerified?.()
  }

  const handleReject = () => {
    window.location.href = exitUrl
  }

  if (!enabled) {
    return null
  }

  const currentYear = new Date().getUTCFullYear()
  const fontStack =
    "var(--global-font, var(--font-montserrat, Montserrat, sans-serif))"

  const trimmedTitle = title?.trim() || ""
  const resolvedSimpleTitle =
    !trimmedTitle || STOCK_ENGLISH_TITLES.has(normalizeStockText(trimmedTitle))
      ? t("simpleWarningTitle")
      : trimmedTitle

  const resolvedOkyTitle =
    !trimmedTitle || STOCK_ENGLISH_TITLES.has(normalizeStockText(trimmedTitle))
      ? t("defaultTitle")
      : trimmedTitle

  const trimmedDesc = description?.trim() || ""
  const resolvedDescription =
    !trimmedDesc || STOCK_ENGLISH_DESCRIPTIONS.has(normalizeStockText(trimmedDesc))
      ? t("defaultDescription")
      : trimmedDesc

  const trimmedEnter = enterButtonText?.trim() || ""
  const resolvedEnterLabel =
    !trimmedEnter || STOCK_ENGLISH_ENTER.has(normalizeStockText(trimmedEnter))
      ? t("defaultEnterButton")
      : trimmedEnter

  const trimmedExit = exitButtonText?.trim() || ""
  const resolvedExitLabel =
    !trimmedExit || STOCK_ENGLISH_EXIT.has(normalizeStockText(trimmedExit))
      ? t("defaultExitButton")
      : trimmedExit

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="age-gate-title"
      className="fixed inset-0 z-[100] h-[100dvh] w-full overflow-y-auto overscroll-contain"
      style={{
        backgroundColor: "var(--global-bg)",
        color: "var(--text-primary)",
        fontFamily: fontStack,
      }}
    >
      {/* Subtle bright ambient radial wash matching site brand accent */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            "radial-gradient(ellipse 80% 50% at 50% 0%, color-mix(in srgb, var(--brand-color, #FA4860) 7%, transparent) 0%, transparent 70%)",
        }}
      />

      <div className="relative min-h-full w-full flex items-center justify-center p-4 sm:p-6 md:p-8">
        <div
          className="my-auto w-full border shadow-[0_24px_64px_-16px_rgba(0,0,0,0.12)] motion-safe:animate-[fadeInUp_0.22s_cubic-bezier(0.16,1,0.3,1)_both]"
          style={{
            maxWidth: okysafeEnabled ? "560px" : "600px",
            backgroundColor: "var(--global-bg)",
            borderColor: "var(--border-color)",
          }}
        >
          {/* Crisp top editorial accent rule */}
          <div
            aria-hidden="true"
            className="h-[3px] w-full"
            style={{ backgroundColor: "var(--brand-color, #FA4860)" }}
          />

          <div className="p-6 sm:p-9 md:p-10">
            {/* Language Selector — allows visitors to pick their preferred language before entering */}
            <div className="flex justify-end mb-3 sm:mb-2">
              <LocaleSwitcher align="end" variant="modal" />
            </div>

            {/* Brand Wordmark + Editorial Kicker */}
            <div className="flex flex-col items-center text-center">
              <p
                className="font-black uppercase tracking-[-0.02em] leading-none"
                style={{
                  fontSize: "clamp(1.75rem, 4.2vw, 2.35rem)",
                  color: "var(--text-primary)",
                }}
              >
                BUKKAKERY
              </p>

              <div className="mt-3 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[11px] font-extrabold uppercase tracking-[0.22em]">
                <ShieldCheck
                  className="size-3.5 shrink-0"
                  style={{ color: "var(--text-primary)" }}
                />
                <span style={{ color: "var(--text-primary)" }}>
                  {t("restrictedBadge")}
                </span>
                <span
                  aria-hidden="true"
                  className="font-light select-none"
                  style={{
                    color:
                      "color-mix(in srgb, var(--text-muted) 45%, transparent)",
                  }}
                >
                  |
                </span>
                <span style={{ color: "var(--text-primary)" }}>
                  {t("adultsOnlyBadge")}
                </span>
              </div>
            </div>

            <div
              className="my-5 sm:my-6 h-px w-full"
              style={{ backgroundColor: "var(--border-color)" }}
            />

            {!okysafeEnabled ? (
              <div>
                <h1
                  id="age-gate-title"
                  className="text-center font-black uppercase tracking-[-0.02em] leading-[1.08] [text-wrap:balance]"
                  style={{
                    fontSize: "clamp(1.2rem, 2.8vw, 1.6rem)",
                    color: "var(--text-primary)",
                  }}
                >
                  {resolvedSimpleTitle}
                </h1>

                <div
                  className="mt-4 space-y-3 text-[13px] sm:text-[14px] leading-relaxed"
                  style={{ color: "var(--text-muted)" }}
                >
                  <p>{t("simpleParagraph1")}</p>
                  <p>{t("simpleParagraph2")}</p>
                </div>

                {/* Structured Confirmation Surface */}
                <div
                  className="mt-5 border p-4 sm:p-5"
                  style={{
                    backgroundColor: "var(--surface-bg)",
                    borderColor: "var(--border-color)",
                  }}
                >
                  <p
                    className="text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.08em] leading-snug"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {t("confirmHeading")}
                  </p>

                  <ul
                    className="mt-3 space-y-2 text-[12.5px] sm:text-[13px] leading-relaxed"
                    style={{ color: "var(--text-muted)" }}
                  >
                    <li className="flex items-start gap-2.5">
                      <Check
                        className="size-3.5 mt-1 shrink-0"
                        style={{ color: "var(--brand-color, #FA4860)" }}
                      />
                      <span>{t("confirmPoint1")}</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Check
                        className="size-3.5 mt-1 shrink-0"
                        style={{ color: "var(--brand-color, #FA4860)" }}
                      />
                      <span>{t("confirmPoint2")}</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Check
                        className="size-3.5 mt-1 shrink-0"
                        style={{ color: "var(--brand-color, #FA4860)" }}
                      />
                      <span>{t("confirmPoint3")}</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <Check
                        className="size-3.5 mt-1 shrink-0"
                        style={{ color: "var(--brand-color, #FA4860)" }}
                      />
                      <span>{t("confirmPoint4")}</span>
                    </li>
                  </ul>
                </div>

                <p
                  className="mt-4 text-center text-[12.5px] sm:text-[13px]"
                  style={{ color: "var(--text-muted)" }}
                >
                  {t("disagreeNotice")}
                </p>

                {/* Primary / Secondary Actions */}
                <div className="mt-5 sm:mt-6 flex flex-col-reverse sm:flex-row gap-3">
                  <button
                    type="button"
                    onClick={handleReject}
                    className="w-full sm:flex-1 min-h-[48px] px-4 py-3 border text-xs sm:text-sm font-bold uppercase tracking-[0.12em] cursor-pointer transition-colors hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2"
                    style={{
                      backgroundColor: "transparent",
                      borderColor: "var(--border-color)",
                      color: "var(--text-primary)",
                    }}
                  >
                    {resolvedExitLabel}
                  </button>

                  <button
                    type="button"
                    onClick={handleSimpleAccept}
                    className="btn-primary w-full sm:flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 text-xs sm:text-sm font-extrabold uppercase tracking-[0.14em]"
                  >
                    <span>{resolvedEnterLabel}</span>
                    <ArrowRight className="size-4 shrink-0" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-center">
                <h1
                  id="age-gate-title"
                  className="font-black uppercase tracking-[-0.02em] leading-[1.08] [text-wrap:balance]"
                  style={{
                    fontSize: "clamp(1.35rem, 3.2vw, 1.85rem)",
                    color: "var(--text-primary)",
                  }}
                >
                  {resolvedOkyTitle}
                </h1>

                <p
                  className="mt-3.5 text-[13.5px] sm:text-[14.5px] leading-relaxed max-w-lg mx-auto"
                  style={{ color: "var(--text-muted)" }}
                >
                  {resolvedDescription}
                </p>

                <form
                  onSubmit={handleOkySafeSubmit}
                  className="mt-6 w-full max-w-md mx-auto space-y-3"
                >
                  <label htmlFor="age-gate-email" className="sr-only">
                    {t("emailLabel")}
                  </label>
                  <div
                    className="flex items-center gap-3 px-4 min-h-[48px] border transition-colors"
                    style={{
                      backgroundColor: "var(--form-input-bg, var(--global-bg))",
                      borderColor: isInputFocused
                        ? "var(--form-input-focus-border, var(--brand-color, #FA4860))"
                        : "var(--form-input-border, var(--border-color))",
                    }}
                  >
                    <Mail
                      className="size-4 shrink-0"
                      style={{ color: "var(--text-muted)" }}
                    />
                    <input
                      id="age-gate-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      onFocus={() => setIsInputFocused(true)}
                      onBlur={() => setIsInputFocused(false)}
                      placeholder={t("emailPlaceholder")}
                      required
                      autoComplete="email"
                      disabled={isSubmitting}
                      className="w-full bg-transparent py-2.5 text-sm sm:text-base outline-none"
                      style={{
                        color: "var(--form-input-text, var(--text-primary))",
                      }}
                    />
                  </div>

                  {error && (
                    <p
                      className="text-sm font-medium"
                      style={{ color: "var(--error-color, #DC2626)" }}
                      role="alert"
                    >
                      {error}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={isSubmitting || !email}
                    className="btn-primary w-full min-h-[48px] inline-flex items-center justify-center gap-2 text-xs sm:text-sm font-extrabold uppercase tracking-[0.14em] disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        <span>{t("verifying")}</span>
                      </>
                    ) : (
                      <>
                        <span>{t("verifyMyAge")}</span>
                        <ArrowRight className="size-4 shrink-0" />
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleReject}
                    className="w-full min-h-[46px] px-4 py-3 border text-xs sm:text-sm font-bold uppercase tracking-[0.12em] cursor-pointer transition-colors hover:opacity-80"
                    style={{
                      backgroundColor: "transparent",
                      borderColor: "var(--border-color)",
                      color: "var(--text-muted)",
                    }}
                  >
                    {resolvedExitLabel}
                  </button>
                </form>
              </div>
            )}

            {/* Quiet Footer Metadata */}
            <div
              className="mt-6 sm:mt-7 pt-4 border-t text-center"
              style={{ borderColor: "var(--border-color)" }}
            >
              <p
                className="text-[11px] font-medium uppercase tracking-[0.16em]"
                style={{ color: "var(--text-muted)" }}
              >
                &copy; {currentYear} BUKKAKERY &middot; {t("footerMeta")}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
