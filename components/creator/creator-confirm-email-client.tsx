"use client"

import * as React from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { LocaleSwitcher } from "@/components/locale-switcher"
import { useTranslations } from "@/components/locale-provider"
import {
  Loader2,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  MailCheck,
} from "lucide-react"
import { toast } from "sonner"
import {
  AdminLoginGallery,
  type AdminLoginGalleryCandidate,
} from "@/components/admin-login-gallery"

interface CreatorConfirmEmailClientProps {
  galleryCandidates?: AdminLoginGalleryCandidate[]
}

export function CreatorConfirmEmailClient({
  galleryCandidates = [],
}: CreatorConfirmEmailClientProps) {
  const searchParams = useSearchParams()
  const t = useTranslations("affiliatePortal")
  const token = searchParams.get("token") || ""

  const [checking, setChecking] = React.useState(true)
  const [confirming, setConfirming] = React.useState(false)
  const [confirmed, setConfirmed] = React.useState(false)
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null)
  const [creatorName, setCreatorName] = React.useState("")
  const [oldEmail, setOldEmail] = React.useState("")
  const [newEmail, setNewEmail] = React.useState("")
  const [accountType, setAccountType] = React.useState<"performer" | "partner">(
    "performer"
  )

  React.useEffect(() => {
    let active = true
    async function validateToken() {
      if (!token) {
        if (active) {
          setErrorMsg(t("linkUnavailable"))
          setChecking(false)
        }
        return
      }
      try {
        const res = await fetch(
          `/api/creator/settings/email-change/confirm?token=${encodeURIComponent(token)}`
        )
        const data = await res.json().catch(() => null)
        if (!active) return
        if (!res.ok || !data?.valid) {
          setErrorMsg(data?.error || t("linkUnavailable"))
        } else {
          setCreatorName(data.creatorName || "")
          setOldEmail(data.oldEmail || "")
          setNewEmail(data.newEmail || "")
          if (data.accountType === "partner") {
            setAccountType("partner")
          }
        }
      } catch {
        if (active) setErrorMsg(t("linkUnavailable"))
      } finally {
        if (active) setChecking(false)
      }
    }
    validateToken()
    return () => {
      active = false
    }
  }, [token, t])

  async function handleConfirm() {
    if (!token || confirming) return
    setConfirming(true)
    try {
      const res = await fetch("/api/creator/settings/email-change/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || t("errEmailChangeFailed"))
      }
      setConfirmed(true)
      toast.success(t("toastEmailConfirmed"))
    } catch (err) {
      const message =
        err instanceof Error ? err.message : t("errEmailChangeFailed")
      setErrorMsg(message)
      toast.error(message)
    } finally {
      setConfirming(false)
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

      {/* Left Column: Editorial Workspace */}
      <section
        className="lg:col-span-5 flex flex-col justify-between px-6 py-7 sm:px-10 sm:py-9 lg:px-12 lg:py-10 lg:border-r lg:max-h-svh lg:overflow-y-auto"
        style={{
          backgroundColor: "var(--global-bg)",
          borderColor: "var(--border-color)",
        }}
      >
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

        <div className="my-8 lg:my-6 flex flex-1 items-center justify-center">
          <div className="w-full max-w-[400px] space-y-6">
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
                  fontWeight:
                    "var(--sh-font-weight, 700)" as React.CSSProperties["fontWeight"],
                  fontFamily: "var(--global-font)",
                  textTransform:
                    "var(--sh-text-transform, uppercase)" as React.CSSProperties["textTransform"],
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
                {t("emailConfirmKicker")}
              </p>
              <h1
                className="text-2xl sm:text-[26px] font-extrabold tracking-tight"
                style={{ color: "var(--text-primary)" }}
              >
                {confirmed
                  ? t("emailConfirmedHeading")
                  : t("emailConfirmHeading")}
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
                    {t("emailConfirmChecking")}
                  </p>
                </div>
              ) : confirmed ? (
                <div className="py-3 space-y-5 text-center">
                  <div
                    className="mx-auto size-11 border flex items-center justify-center"
                    style={{
                      borderColor: "rgba(16, 185, 129, 0.4)",
                      backgroundColor: "rgba(16, 185, 129, 0.1)",
                    }}
                  >
                    <CheckCircle2 className="size-5 text-emerald-600" />
                  </div>
                  <div className="space-y-2">
                    <p
                      className="text-sm leading-relaxed"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {t("emailConfirmedDesc", { email: newEmail })}
                    </p>
                  </div>
                  <Link
                    href="/creadoras"
                    className="w-full btn-primary uppercase tracking-wider inline-flex items-center justify-center gap-2 py-3 text-sm font-bold"
                  >
                    {t("goToPortalBtn")}
                  </Link>
                </div>
              ) : errorMsg ? (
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
                      {t("linkUnavailable")}
                    </p>
                    <p
                      className="text-sm leading-relaxed"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {errorMsg}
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
                  <div className="space-y-1.5">
                    <h2
                      className="text-lg font-bold flex items-center gap-2"
                      style={{ color: "var(--text-primary)" }}
                    >
                      <MailCheck
                        className="size-5 shrink-0"
                        style={{ color: "var(--brand-color, #FA4860)" }}
                      />
                      <span>{t("helloName", { name: creatorName })}</span>
                    </h2>
                    <p
                      className="text-xs leading-relaxed"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {t("emailConfirmDesc")}
                    </p>
                  </div>

                  <div
                    className="border p-4 space-y-2.5 text-xs"
                    style={{
                      borderColor: "var(--border-color)",
                      backgroundColor: "var(--form-input-bg)",
                    }}
                  >
                    <div>
                      <span
                        className="block text-[10px] font-bold uppercase tracking-wider"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {t("currentEmailLabel")}
                      </span>
                      <span
                        className="font-medium break-all"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {oldEmail}
                      </span>
                    </div>
                    <div
                      className="pt-2 border-t"
                      style={{ borderColor: "var(--border-color)" }}
                    >
                      <span
                        className="block text-[10px] font-bold uppercase tracking-wider"
                        style={{ color: "var(--brand-color, #FA4860)" }}
                      >
                        {t("newEmailLabel")}
                      </span>
                      <span
                        className="font-bold break-all"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {newEmail}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleConfirm}
                    disabled={confirming}
                    className="w-full btn-primary uppercase tracking-wider flex items-center justify-center gap-2 py-3 text-sm font-bold disabled:opacity-50 cursor-pointer"
                  >
                    {confirming && <Loader2 className="size-4 animate-spin" />}
                    {t("emailConfirmBtn")}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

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
