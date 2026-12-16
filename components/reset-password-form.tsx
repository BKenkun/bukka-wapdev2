"use client"

import * as React from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Input } from "@/components/ui/input"
import { LocaleSwitcher } from "@/components/locale-switcher"
import { useTranslations } from "@/components/locale-provider"
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
} from "lucide-react"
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

interface ResetPasswordFormProps {
  galleryCandidates?: AdminLoginGalleryCandidate[]
}

export function ResetPasswordForm({
  galleryCandidates = [],
}: ResetPasswordFormProps) {
  const searchParams = useSearchParams()
  const token = searchParams.get("token")
  const t = useTranslations("auth")
  const tPortal = useTranslations("affiliatePortal")

  const [password, setPassword] = React.useState("")
  const [confirmPassword, setConfirmPassword] = React.useState("")
  const [showPassword, setShowPassword] = React.useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [isLoading, setIsLoading] = React.useState(false)
  const [isSuccess, setIsSuccess] = React.useState(false)

  const currentYear = new Date().getUTCFullYear()

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!token) return

    setIsLoading(true)
    setError(null)

    if (password !== confirmPassword) {
      setError(t("errPasswordsMismatch"))
      setIsLoading(false)
      return
    }

    if (password.length < 6) {
      setError(t("errPasswordTooShort"))
      setIsLoading(false)
      return
    }

    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ token, password }),
      })

      const data = await response.json().catch(() => null)

      if (!response.ok) {
        setError(data?.error || t("errResetFailed"))
        setIsLoading(false)
        return
      }

      setIsSuccess(true)
    } catch {
      setError(t("errResetFailed"))
    } finally {
      setIsLoading(false)
    }
  }

  const heading = !token
    ? t("invalidLinkTitle")
    : isSuccess
      ? t("passwordUpdatedTitle")
      : t("newPasswordTitle")

  const subtitle = !token
    ? t("invalidLinkDesc")
    : isSuccess
      ? t("passwordUpdatedDesc")
      : t("newPasswordSubtitle")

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
          galleryLabel={t("resetPasswordGalleryLabel")}
          sizes="100vw"
          priority={false}
        />
      </div>

      {/* Left Column: Editorial Password Reset Workspace */}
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
              <span>{tPortal("backToSite")}</span>
            </Link>
          </div>
        </header>

        {/* Center: Signature Section Rule + Reset Form */}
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
                {t("accountRecovery")}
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
              <h1
                className="text-2xl sm:text-[26px] font-extrabold tracking-tight"
                style={{ color: "var(--text-primary)" }}
              >
                {heading}
              </h1>
              <p
                className="text-sm leading-relaxed"
                style={{ color: "var(--text-muted)" }}
              >
                {subtitle}
              </p>
            </div>

            <div
              className="p-5 sm:p-7 border"
              style={{
                backgroundColor: "var(--surface-bg)",
                borderColor: "var(--border-color)",
              }}
            >
              {!token ? (
                <div className="py-2 space-y-5 text-center">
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
                      aria-hidden="true"
                    />
                  </div>
                  <div className="space-y-3">
                    <Link
                      href="/forgot-password"
                      className="w-full btn-primary uppercase tracking-wider flex items-center justify-center py-3 text-sm font-bold"
                    >
                      {t("requestNewLink")}
                    </Link>
                    <Link
                      href="/?login=true"
                      className="w-full py-2.5 text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2 opacity-75 hover:opacity-100 transition-opacity"
                      style={{ color: "var(--text-primary)" }}
                    >
                      <ArrowLeft className="size-3.5" aria-hidden="true" />
                      {t("backToLogin")}
                    </Link>
                  </div>
                </div>
              ) : isSuccess ? (
                <div className="space-y-6">
                  <div
                    className="border p-4 space-y-2 text-sm"
                    style={{
                      borderColor: "var(--success-color, #16A34A)",
                      backgroundColor: "rgba(22, 163, 74, 0.08)",
                    }}
                  >
                    <div
                      className="flex items-center gap-2 font-semibold"
                      style={{ color: "var(--success-color, #16A34A)" }}
                    >
                      <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                      {t("passwordUpdatedTitle")}
                    </div>
                    <p
                      className="text-xs leading-relaxed"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {t("passwordUpdatedDesc")}
                    </p>
                  </div>

                  <Link
                    href="/?login=true"
                    className="w-full btn-primary uppercase tracking-wider flex items-center justify-center py-3 text-sm font-bold"
                  >
                    {t("logIn")}
                  </Link>
                </div>
              ) : (
                <div className="space-y-6">
                  <form onSubmit={handleSubmit} className="space-y-5">
                    {error && (
                      <div
                        role="alert"
                        className="border p-3.5 flex items-start gap-2.5 text-xs leading-relaxed"
                        style={{
                          borderColor: "rgba(250, 72, 96, 0.4)",
                          backgroundColor: "rgba(250, 72, 96, 0.1)",
                          color: "var(--brand-color, #FA4860)",
                        }}
                      >
                        <AlertTriangle className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{error}</span>
                      </div>
                    )}

                    <div className="space-y-2">
                      <label
                        htmlFor="reset-password"
                        className="block text-xs font-bold uppercase tracking-wider"
                        style={labelStyle}
                      >
                        {t("newPasswordLabel")}
                      </label>
                      <div className="relative">
                        <Input
                          id="reset-password"
                          name="password"
                          type={showPassword ? "text" : "password"}
                          autoComplete="new-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={t("passwordMinPlaceholder")}
                          className="rounded-none h-11 pr-11"
                          style={inputStyle}
                          required
                          minLength={6}
                          disabled={isLoading}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? t("hidePassword") : t("showPassword")}
                          className="absolute right-0 top-0 h-11 w-11 flex items-center justify-center transition-opacity hover:opacity-80 cursor-pointer"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {showPassword ? (
                            <EyeOff className="size-4" aria-hidden="true" />
                          ) : (
                            <Eye className="size-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label
                        htmlFor="reset-confirm-password"
                        className="block text-xs font-bold uppercase tracking-wider"
                        style={labelStyle}
                      >
                        {t("confirmPassword")}
                      </label>
                      <div className="relative">
                        <Input
                          id="reset-confirm-password"
                          name="confirmPassword"
                          type={showConfirmPassword ? "text" : "password"}
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder={t("confirmPasswordPlaceholder")}
                          className="rounded-none h-11 pr-11"
                          style={inputStyle}
                          required
                          minLength={6}
                          disabled={isLoading}
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword((prev) => !prev)}
                          aria-label={showConfirmPassword ? t("hidePassword") : t("showPassword")}
                          className="absolute right-0 top-0 h-11 w-11 flex items-center justify-center transition-opacity hover:opacity-80 cursor-pointer"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {showConfirmPassword ? (
                            <EyeOff className="size-4" aria-hidden="true" />
                          ) : (
                            <Eye className="size-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isLoading}
                      className="w-full btn-primary uppercase tracking-wider flex items-center justify-center gap-2 py-3 text-sm font-bold disabled:opacity-50 cursor-pointer"
                    >
                      {isLoading && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                      {isLoading ? t("saving") : t("savePassword")}
                    </button>
                  </form>

                  <div
                    className="pt-5 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    style={{ borderColor: "var(--border-color)" }}
                  >
                    <span style={{ color: "var(--text-muted)" }}>
                      {t("rememberedPassword")}
                    </span>
                    <Link
                      href="/?login=true"
                      className="font-bold uppercase tracking-wider hover:underline text-left sm:text-right"
                      style={{ color: "var(--link-color, var(--brand-color))" }}
                    >
                      {t("logIn")}
                    </Link>
                  </div>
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
          <span>{t("resetPassword")}</span>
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
            galleryLabel={t("resetPasswordGalleryLabel")}
            sizes="58vw"
          />
        </div>
      </aside>
    </main>
  )
}
