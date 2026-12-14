"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Input } from "@/components/ui/input"
import { LocaleSwitcher } from "@/components/locale-switcher"
import { useTranslations } from "@/components/locale-provider"
import { Loader2, AlertTriangle, ArrowLeft } from "lucide-react"
import { toast } from "sonner"
import {
  AdminLoginGallery,
  type AdminLoginGalleryCandidate,
} from "@/components/admin-login-gallery"

const inputStyle: React.CSSProperties = {
  backgroundColor: "var(--form-input-bg)",
  borderColor: "var(--form-input-border)",
  color: "var(--form-input-text)",
}

const labelStyle: React.CSSProperties = {
  color: "var(--form-label-color, var(--text-primary))",
}

interface CreatorActivateFormProps {
  galleryCandidates?: AdminLoginGalleryCandidate[]
}

export function CreatorActivateForm({
  galleryCandidates = [],
}: CreatorActivateFormProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const t = useTranslations("affiliatePortal")
  const token = searchParams.get("token") || ""
  const isReset = searchParams.get("mode") === "reset"

  const [checking, setChecking] = React.useState(true)
  const [inviteError, setInviteError] = React.useState<string | null>(null)
  const [performerName, setPerformerName] = React.useState("")
  const [portalEmail, setPortalEmail] = React.useState("")
  const [accountType, setAccountType] = React.useState<"performer" | "partner">(
    "performer"
  )
  const [termsAlreadyAccepted, setTermsAlreadyAccepted] = React.useState(false)
  const [acceptedTerms, setAcceptedTerms] = React.useState(false)

  const [password, setPassword] = React.useState("")
  const [confirmPassword, setConfirmPassword] = React.useState("")
  const [submitting, setSubmitting] = React.useState(false)

  React.useEffect(() => {
    let active = true
    async function verify() {
      if (!token) {
        if (active) {
          setInviteError(t("linkUnavailable"))
          setChecking(false)
        }
        return
      }
      try {
        const res = await fetch(
          `/api/creator/auth/activate?token=${encodeURIComponent(token)}`
        )
        const data = await res.json().catch(() => null)
        if (!active) return
        if (!res.ok || !data?.valid) {
          setInviteError(data?.error || t("linkUnavailable"))
        } else {
          setPerformerName(data.performerName || "")
          setPortalEmail(data.portalEmail || "")
          if (data.accountType === "partner") {
            setAccountType("partner")
          }
          if (data.termsAccepted) {
            setTermsAlreadyAccepted(true)
            setAcceptedTerms(true)
          }
        }
      } catch {
        if (active) setInviteError(t("linkUnavailable"))
      } finally {
        if (active) setChecking(false)
      }
    }
    verify()
    return () => {
      active = false
    }
  }, [token, t])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (password.length < 8) {
      toast.error(t("errShortPassword"))
      return
    }
    if (password !== confirmPassword) {
      toast.error(t("errPasswordMismatch"))
      return
    }
    if (!termsAlreadyAccepted && !acceptedTerms) {
      toast.error(t("errAcceptTerms"))
      return
    }
    setSubmitting(true)
    try {
      const res = await fetch("/api/creator/auth/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          password,
          acceptedTerms: termsAlreadyAccepted || acceptedTerms,
        }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || t("errActivateFailed"))
      }
      toast.success(isReset ? t("toastPasswordReset") : t("toastActivated"))
      router.push("/creadoras")
      router.refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("errActivateFailed"))
    } finally {
      setSubmitting(false)
    }
  }

  const portalLabel =
    accountType === "partner" ? t("partnerPortal") : t("creatorPortal")
  const currentYear = new Date().getFullYear()

  return (
    <main
      className="min-h-svh grid grid-cols-1 lg:grid-cols-12 items-stretch"
      style={{
        backgroundColor: "var(--global-bg)",
        color: "var(--text-primary)",
        fontFamily: "var(--global-font)",
      }}
    >
      {/* Mobile / Tablet photographic header strip */}
      <div className="lg:hidden relative h-48 sm:h-60 w-full">
        <AdminLoginGallery
          candidates={galleryCandidates}
          className="h-full w-full"
          showCaption
          autoRotateMs={5500}
          galleryLabel={t("galleryCaption")}
          sizes="100vw"
          priority={false}
        />
      </div>

      {/* Left Column: Editorial Auth Workspace */}
      <section
        className="lg:col-span-5 flex flex-col justify-between px-6 py-7 sm:px-10 sm:py-9 lg:px-12 lg:py-10 lg:border-r lg:max-h-svh lg:overflow-y-auto"
        style={{
          backgroundColor: "var(--global-bg)",
          borderColor: "var(--border-color)",
        }}
      >
        {/* Top bar: Brand Wordmark + Locale Switcher + Back to site */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="text-xl sm:text-2xl lg:text-[26px] font-[900] tracking-tight whitespace-nowrap shrink-0 transition-opacity hover:opacity-80"
            style={{
              color: "var(--text-primary)",
              fontFamily: "var(--global-font)",
            }}
          >
            BUKKAKERY
          </Link>

          <div className="flex items-center gap-3 shrink-0">
            <LocaleSwitcher />
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide transition-colors hover:opacity-80 whitespace-nowrap shrink-0"
              style={{ color: "var(--text-muted)" }}
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span>{t("backToSite")}</span>
            </Link>
          </div>
        </header>

        {/* Center */}
        <div className="my-8 lg:my-6 flex flex-1 items-center justify-center">
          <div className="w-full max-w-[400px] space-y-6">
            {/* Bukkakery signature horizontal rule motif */}
            <div className="flex items-center gap-4">
              <div
                className="flex-1"
                style={{
                  height: "var(--sh-line-height, 2px)",
                  backgroundColor: "var(--sh-line-color, #00B1DE)",
                }}
              />
              <span
                className="whitespace-nowrap shrink-0 leading-6"
                style={{
                  color: "var(--sh-text, var(--text-primary))",
                  fontSize: "var(--sh-font-size, 14px)",
                  fontWeight: "var(--sh-font-weight, 700)" as React.CSSProperties["fontWeight"],
                  fontFamily: "var(--global-font)",
                  textTransform: "var(--sh-text-transform, uppercase)" as React.CSSProperties["textTransform"],
                  letterSpacing: "var(--sh-letter-spacing, 0.08em)",
                }}
              >
                {portalLabel}
              </span>
              <div
                className="flex-1"
                style={{
                  height: "var(--sh-line-height, 2px)",
                  backgroundColor: "var(--sh-line-color, #00B1DE)",
                }}
              />
            </div>

            <div className="space-y-1.5">
              <p
                className="text-xs font-bold uppercase tracking-[0.18em]"
                style={{ color: "var(--brand-color, #FA4860)" }}
              >
                {isReset ? t("resetKicker") : t("activateKicker")}
              </p>
              <h1
                className="text-2xl sm:text-[26px] font-extrabold tracking-tight"
                style={{ color: "var(--text-primary)" }}
              >
                {isReset ? t("resetPassHeading") : t("activateHeading")}
              </h1>
            </div>

            <div
              className="p-5 sm:p-7 border"
              style={{
                backgroundColor: "var(--surface-bg)",
                borderColor: "var(--border-color)",
              }}
            >
              {checking ? (
                <div className="py-10 flex flex-col items-center gap-3">
                  <Loader2
                    className="size-7 animate-spin"
                    style={{ color: "var(--brand-color, #FA4860)" }}
                  />
                  <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                    {isReset ? t("verifyingReset") : t("verifyingInvite")}
                  </p>
                </div>
              ) : inviteError ? (
                <div className="py-4 space-y-5 text-center">
                  <div
                    className="mx-auto size-11 border flex items-center justify-center"
                    style={{
                      borderColor: "rgba(250, 72, 96, 0.4)",
                      backgroundColor: "rgba(250, 72, 96, 0.1)",
                    }}
                  >
                    <AlertTriangle
                      className="size-5"
                      style={{ color: "var(--brand-color, #FA4860)" }}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <p
                      className="font-bold"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {isReset ? t("linkUnavailable") : t("inviteUnavailable")}
                    </p>
                    <p
                      className="text-sm leading-relaxed"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {inviteError}
                    </p>
                  </div>
                  <Link
                    href="/creadoras/login"
                    className="inline-flex items-center justify-center btn-secondary uppercase tracking-wider text-xs font-bold px-5 py-2.5"
                  >
                    {t("goToLogin")}
                  </Link>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="space-y-1">
                    <h2
                      className="text-lg font-bold"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {t("helloName", { name: performerName })}
                    </h2>
                    <p
                      className="text-xs leading-relaxed"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {isReset ? t("resetPassDesc") : t("activateDesc")}{" "}
                      <span
                        className="font-semibold"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {portalEmail}
                      </span>
                      .
                    </p>
                  </div>

                  <form onSubmit={handleSubmit} className="space-y-5">
                    <div className="space-y-2">
                      <label
                        className="block text-xs font-bold uppercase tracking-wider"
                        style={labelStyle}
                      >
                        {t("newPasswordLabel")}
                      </label>
                      <Input
                        type="password"
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={t("newPasswordPlaceholder")}
                        className="rounded-none h-11"
                        style={inputStyle}
                        required
                        minLength={8}
                      />
                    </div>

                    <div className="space-y-2">
                      <label
                        className="block text-xs font-bold uppercase tracking-wider"
                        style={labelStyle}
                      >
                        {t("confirmPasswordLabel")}
                      </label>
                      <Input
                        type="password"
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder={t("confirmPasswordPlaceholder")}
                        className="rounded-none h-11"
                        style={inputStyle}
                        required
                        minLength={8}
                      />
                    </div>

                    {!termsAlreadyAccepted && (
                      <div
                        className="border p-4 space-y-3"
                        style={{
                          borderColor: "var(--border-color)",
                          backgroundColor: "var(--form-input-bg)",
                        }}
                      >
                        <p
                          className="text-[11px] font-bold uppercase tracking-wider"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {t("termsTitle")}
                        </p>
                        <ul
                          className="text-xs space-y-1.5 list-disc pl-4 leading-relaxed"
                          style={{ color: "var(--text-muted)" }}
                        >
                          <li>{t("termsPoint1")}</li>
                          <li>{t("termsPoint2")}</li>
                          <li>{t("termsPoint3")}</li>
                        </ul>
                        <label className="flex items-start gap-2.5 pt-1 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={acceptedTerms}
                            onChange={(e) => setAcceptedTerms(e.target.checked)}
                            className="mt-0.5 size-4"
                            style={{ accentColor: "var(--brand-color, #FA4860)" }}
                            required
                          />
                          <span
                            className="text-xs leading-snug"
                            style={{ color: "var(--text-primary)" }}
                          >
                            {t("termsCheckbox")}
                          </span>
                        </label>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={
                        submitting || (!termsAlreadyAccepted && !acceptedTerms)
                      }
                      className="w-full btn-primary uppercase tracking-wider flex items-center justify-center gap-2 py-3 text-sm font-bold disabled:opacity-50"
                    >
                      {submitting && <Loader2 className="size-4 animate-spin" />}
                      {isReset ? t("savePasswordCta") : t("activateCta")}
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Quiet Editorial Footer */}
        <footer
          className="flex items-center justify-between gap-4 pt-6 border-t text-xs"
          style={{
            borderColor: "var(--border-color)",
            color: "var(--text-muted)",
          }}
        >
          <span>© {currentYear} BUKKAKERY</span>
          <span>{portalLabel}</span>
        </footer>
      </section>

      {/* Right Column: Full-bleed Random / Rotating Performer Gallery Showcase */}
      <aside className="hidden lg:block lg:col-span-7 relative min-h-svh">
        <div className="sticky top-0 h-svh w-full">
          <AdminLoginGallery
            candidates={galleryCandidates}
            className="h-full w-full"
            showCaption
            autoRotateMs={5500}
            galleryLabel={t("galleryCaption")}
            sizes="58vw"
          />
        </div>
      </aside>
    </main>
  )
}
