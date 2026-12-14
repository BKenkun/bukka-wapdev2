"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { LocaleSwitcher } from "@/components/locale-switcher"
import { useTranslations } from "@/components/locale-provider"
import { Loader2, ArrowLeft, CheckCircle2, Plus, Trash2 } from "lucide-react"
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

type PlatformKey =
  | "x"
  | "instagram"
  | "tiktok"
  | "onlyfans"
  | "youtube"
  | "telegram"
  | "website"
  | "agency"
  | "other"

interface SocialLinkDraft {
  platform: PlatformKey
  url: string
}

interface CreatorLoginFormProps {
  galleryCandidates?: AdminLoginGalleryCandidate[]
}

export function CreatorLoginForm({
  galleryCandidates = [],
}: CreatorLoginFormProps) {
  const router = useRouter()
  const t = useTranslations("affiliatePortal")
  const [view, setView] = React.useState<"login" | "forgot" | "apply">("login")

  // Sign In state
  const [email, setEmail] = React.useState("")
  const [password, setPassword] = React.useState("")
  const [loading, setLoading] = React.useState(false)

  // Forgot password state
  const [resetEmail, setResetEmail] = React.useState("")
  const [resetSent, setResetSent] = React.useState(false)
  const [sendingReset, setSendingReset] = React.useState(false)

  // Affiliate application state
  const [applyName, setApplyName] = React.useState("")
  const [applyEmail, setApplyEmail] = React.useState("")
  const [primaryPlatform, setPrimaryPlatform] = React.useState<PlatformKey>("x")
  const [followerCount, setFollowerCount] = React.useState("")
  const [country, setCountry] = React.useState("")
  const [socialLinks, setSocialLinks] = React.useState<SocialLinkDraft[]>([
    { platform: "x", url: "" },
  ])
  const [pitch, setPitch] = React.useState("")
  const [confirmAdult, setConfirmAdult] = React.useState(false)
  const [websiteTrap, setWebsiteTrap] = React.useState("")
  const [submittingApply, setSubmittingApply] = React.useState(false)
  const [applySubmitted, setApplySubmitted] = React.useState(false)

  React.useEffect(() => {
    if (typeof window === "undefined") return
    const tab = new URLSearchParams(window.location.search).get("tab")
    if (tab === "apply") {
      setView("apply")
    }
  }, [])

  const platformOptions: Array<{ value: PlatformKey; label: string }> = [
    { value: "x", label: t("platformX") },
    { value: "instagram", label: t("platformInstagram") },
    { value: "tiktok", label: t("platformTikTok") },
    { value: "onlyfans", label: t("platformOnlyFans") },
    { value: "youtube", label: t("platformYouTube") },
    { value: "telegram", label: t("platformTelegram") },
    { value: "website", label: t("platformWebsite") },
    { value: "agency", label: t("platformAgency") },
    { value: "other", label: t("platformOther") },
  ]

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!email.trim() || !password) {
      toast.error(t("errMissingCreds"))
      return
    }
    setLoading(true)
    try {
      const res = await fetch("/api/creator/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || t("errInvalidCreds"))
      }
      toast.success(t("toastWelcome", { name: data?.name || "" }))
      router.push("/creadoras")
      router.refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("errSignInFailed"))
    } finally {
      setLoading(false)
    }
  }

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault()
    const cleanEmail = resetEmail.trim()
    if (!cleanEmail) {
      toast.error(t("errMissingEmail"))
      return
    }
    setSendingReset(true)
    try {
      const res = await fetch("/api/creator/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleanEmail }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || t("errResetFailed"))
      }
      setResetSent(true)
      toast.success(t("toastResetSent"))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("errResetFailed"))
    } finally {
      setSendingReset(false)
    }
  }

  function updateSocialLink(index: number, patch: Partial<SocialLinkDraft>) {
    setSocialLinks((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    )
  }

  function addSocialLink() {
    if (socialLinks.length >= 5) return
    setSocialLinks((prev) => [...prev, { platform: "instagram", url: "" }])
  }

  function removeSocialLink(index: number) {
    if (socialLinks.length <= 1) return
    setSocialLinks((prev) => prev.filter((_, idx) => idx !== index))
  }

  async function handleApplySubmit(e: React.FormEvent) {
    e.preventDefault()
    if (applyName.trim().length < 2) {
      toast.error(t("applyErrName"))
      return
    }
    if (!applyEmail.trim() || !applyEmail.includes("@")) {
      toast.error(t("applyErrEmail"))
      return
    }
    const numericFollowers = Number(followerCount)
    if (
      !Number.isFinite(numericFollowers) ||
      numericFollowers < 0 ||
      followerCount.trim() === ""
    ) {
      toast.error(t("applyErrFollowers"))
      return
    }
    const filledLinks = socialLinks
      .map((l) => ({ platform: l.platform, url: l.url.trim() }))
      .filter((l) => l.url.length > 0)
    if (filledLinks.length === 0) {
      toast.error(t("applyErrLinks"))
      return
    }
    if (pitch.trim().length < 20) {
      toast.error(t("applyErrPitch"))
      return
    }
    if (!confirmAdult) {
      toast.error(t("applyErrAdult"))
      return
    }

    setSubmittingApply(true)
    try {
      const res = await fetch("/api/creator/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: applyName.trim(),
          email: applyEmail.trim(),
          primaryPlatform,
          followerCount: Math.round(numericFollowers),
          socialLinks: filledLinks,
          country: country.trim(),
          pitch: pitch.trim(),
          confirmAdult,
          websiteTrap,
        }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error(data?.error || t("applyErrSubmit"))
      }
      setApplySubmitted(true)
      toast.success(t("applyToastSuccess"))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("applyErrSubmit"))
    } finally {
      setSubmittingApply(false)
    }
  }

  const cardWidthClass = view === "apply" ? "max-w-[490px]" : "max-w-[400px]"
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

      {/* Left Column: Editorial Auth & Application Workspace */}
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

        {/* Center: Signature Section Rule + Login / Apply Form */}
        <div className="my-8 lg:my-6 flex flex-1 items-center justify-center">
          <div className={`w-full ${cardWidthClass} space-y-6 transition-all duration-200`}>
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
                {t("loginKicker")}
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
                {view === "apply"
                  ? t("applyHeading")
                  : view === "forgot"
                    ? t("forgotHeading")
                    : t("loginHeading")}
              </h1>
              <p
                className="text-sm leading-relaxed"
                style={{ color: "var(--text-muted)" }}
              >
                {view === "apply"
                  ? t("applySubtitle")
                  : view === "forgot"
                    ? t("forgotSubtitle")
                    : t("loginSubtitle")}
              </p>
            </div>

            <div
              className="border"
              style={{
                backgroundColor: "var(--surface-bg)",
                borderColor: "var(--border-color)",
              }}
            >
              {/* Editorial 2-tab switch with unambiguous high-contrast text */}
              {view !== "forgot" && (
                <div
                  className="grid grid-cols-2"
                  style={{ borderBottom: "1px solid var(--border-color)" }}
                >
                  <button
                    type="button"
                    onClick={() => setView("login")}
                    className="py-3.5 text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor:
                        view === "login"
                          ? "var(--global-bg)"
                          : "var(--surface-bg)",
                      color:
                        view === "login"
                          ? "var(--text-primary)"
                          : "var(--text-muted)",
                      borderBottom:
                        view === "login"
                          ? "2px solid var(--brand-color, #FA4860)"
                          : "2px solid transparent",
                    }}
                  >
                    {t("tabSignIn")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setView("apply")}
                    className="py-3.5 text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap"
                    style={{
                      backgroundColor:
                        view === "apply"
                          ? "var(--global-bg)"
                          : "var(--surface-bg)",
                      color:
                        view === "apply"
                          ? "var(--text-primary)"
                          : "var(--text-muted)",
                      borderBottom:
                        view === "apply"
                          ? "2px solid var(--brand-color, #FA4860)"
                          : "2px solid transparent",
                    }}
                  >
                    {t("tabApply")}
                  </button>
                </div>
              )}

              <div className="p-5 sm:p-7">
                {view === "login" ? (
                  <div className="space-y-6">
                    <div className="space-y-1">
                      <h2
                        className="text-lg font-bold"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {t("signInTitle")}
                      </h2>
                      <p
                        className="text-xs leading-relaxed"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {t("signInDesc")}
                      </p>
                    </div>

                    <form onSubmit={handleSubmit} className="space-y-5">
                      <div className="space-y-2">
                        <label
                          className="block text-xs font-bold uppercase tracking-wider"
                          style={labelStyle}
                        >
                          {t("emailLabel")}
                        </label>
                        <Input
                          type="email"
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder={t("emailPlaceholder")}
                          className="rounded-none h-11"
                          style={inputStyle}
                          required
                        />
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            className="block text-xs font-bold uppercase tracking-wider"
                            style={labelStyle}
                          >
                            {t("passwordLabel")}
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setResetEmail(email)
                              setResetSent(false)
                              setView("forgot")
                            }}
                            className="text-xs font-semibold hover:underline transition-colors cursor-pointer"
                            style={{ color: "var(--link-color, var(--brand-color))" }}
                          >
                            {t("forgotLink")}
                          </button>
                        </div>
                        <Input
                          type="password"
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          className="rounded-none h-11"
                          style={inputStyle}
                          required
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full btn-primary uppercase tracking-wider flex items-center justify-center gap-2 py-3 text-sm font-bold"
                      >
                        {loading && <Loader2 className="size-4 animate-spin" />}
                        {t("signInCta")}
                      </button>
                    </form>

                    <div
                      className="pt-5 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      style={{ borderColor: "var(--border-color)" }}
                    >
                      <span style={{ color: "var(--text-muted)" }}>
                        {t("applyPromptText")}
                      </span>
                      <button
                        type="button"
                        onClick={() => setView("apply")}
                        className="font-bold uppercase tracking-wider hover:underline text-left sm:text-right cursor-pointer"
                        style={{ color: "var(--link-color, var(--brand-color))" }}
                      >
                        {t("applyPromptCta")}
                      </button>
                    </div>
                  </div>
                ) : view === "forgot" ? (
                  <div className="space-y-6">
                    <div className="space-y-1">
                      <h2
                        className="text-lg font-bold"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {t("resetTitle")}
                      </h2>
                      <p
                        className="text-xs leading-relaxed"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {t("resetDesc")}
                      </p>
                    </div>

                    {resetSent ? (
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
                          <CheckCircle2 className="size-4 shrink-0" />
                          {t("resetSentTitle")}
                        </div>
                        <p
                          className="text-xs leading-relaxed"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {t("resetSentBody")}
                        </p>
                      </div>
                    ) : (
                      <form onSubmit={handleForgotSubmit} className="space-y-5">
                        <div className="space-y-2">
                          <label
                            className="block text-xs font-bold uppercase tracking-wider"
                            style={labelStyle}
                          >
                            {t("emailLabel")}
                          </label>
                          <Input
                            type="email"
                            autoComplete="email"
                            value={resetEmail}
                            onChange={(e) => setResetEmail(e.target.value)}
                            placeholder={t("emailPlaceholder")}
                            className="rounded-none h-11"
                            style={inputStyle}
                            required
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={sendingReset}
                          className="w-full btn-primary uppercase tracking-wider flex items-center justify-center gap-2 py-3 text-sm font-bold"
                        >
                          {sendingReset && (
                            <Loader2 className="size-4 animate-spin" />
                          )}
                          {t("sendResetCta")}
                        </button>
                      </form>
                    )}

                    <button
                      type="button"
                      onClick={() => setView("login")}
                      className="w-full py-2.5 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 opacity-75 hover:opacity-100 transition-opacity cursor-pointer"
                      style={{ color: "var(--text-primary)" }}
                    >
                      <ArrowLeft className="size-3.5" />
                      {t("backToLogin")}
                    </button>
                  </div>
                ) : applySubmitted ? (
                  <div className="space-y-6">
                    <div
                      className="border p-5 space-y-2.5"
                      style={{
                        borderColor: "var(--success-color, #16A34A)",
                        backgroundColor: "rgba(22, 163, 74, 0.08)",
                      }}
                    >
                      <div
                        className="flex items-center gap-2 font-bold text-sm uppercase tracking-wider"
                        style={{ color: "var(--success-color, #16A34A)" }}
                      >
                        <CheckCircle2 className="size-4 shrink-0" />
                        {t("applySuccessTitle")}
                      </div>
                      <p
                        className="text-xs sm:text-sm leading-relaxed"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {t("applySuccessBody")}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setApplySubmitted(false)
                        setView("login")
                      }}
                      className="w-full py-3 border text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 hover:opacity-80 transition-opacity cursor-pointer"
                      style={{
                        borderColor: "var(--border-color)",
                        backgroundColor: "var(--surface-bg)",
                        color: "var(--text-primary)",
                      }}
                    >
                      <ArrowLeft className="size-3.5" />
                      {t("backToLogin")}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-6">
                    <div className="space-y-1">
                      <h2
                        className="text-lg font-bold"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {t("applyFormTitle")}
                      </h2>
                      <p
                        className="text-xs leading-relaxed"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {t("applyFormDesc")}
                      </p>
                    </div>

                    <form onSubmit={handleApplySubmit} className="space-y-5">
                      {/* Invisible anti-bot honeypot */}
                      <div className="hidden" aria-hidden="true">
                        <input
                          type="text"
                          name="websiteTrap"
                          tabIndex={-1}
                          autoComplete="off"
                          value={websiteTrap}
                          onChange={(e) => setWebsiteTrap(e.target.value)}
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <label
                            className="block text-xs font-bold uppercase tracking-wider"
                            style={labelStyle}
                          >
                            {t("applyNameLabel")} *
                          </label>
                          <Input
                            value={applyName}
                            onChange={(e) => setApplyName(e.target.value)}
                            placeholder={t("applyNamePlaceholder")}
                            className="rounded-none h-11"
                            style={inputStyle}
                            maxLength={120}
                            required
                          />
                        </div>

                        <div className="space-y-2">
                          <label
                            className="block text-xs font-bold uppercase tracking-wider"
                            style={labelStyle}
                          >
                            {t("applyEmailLabel")} *
                          </label>
                          <Input
                            type="email"
                            autoComplete="email"
                            value={applyEmail}
                            onChange={(e) => setApplyEmail(e.target.value)}
                            placeholder={t("emailPlaceholder")}
                            className="rounded-none h-11"
                            style={inputStyle}
                            maxLength={180}
                            required
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <label
                            className="block text-xs font-bold uppercase tracking-wider"
                            style={labelStyle}
                          >
                            {t("applyPlatformLabel")} *
                          </label>
                          <select
                            value={primaryPlatform}
                            onChange={(e) => {
                              const next = e.target.value as PlatformKey
                              setPrimaryPlatform(next)
                              if (
                                socialLinks.length === 1 &&
                                !socialLinks[0].url.trim()
                              ) {
                                setSocialLinks([{ platform: next, url: "" }])
                              }
                            }}
                            className="w-full h-11 px-3 border text-sm rounded-none outline-none"
                            style={inputStyle}
                          >
                            {platformOptions.map((opt) => (
                              <option
                                key={opt.value}
                                value={opt.value}
                                style={inputStyle}
                              >
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-2">
                          <label
                            className="block text-xs font-bold uppercase tracking-wider"
                            style={labelStyle}
                          >
                            {t("applyFollowersLabel")} *
                          </label>
                          <Input
                            type="number"
                            min={0}
                            max={500000000}
                            step={1}
                            value={followerCount}
                            onChange={(e) => setFollowerCount(e.target.value)}
                            placeholder={t("applyFollowersPlaceholder")}
                            className="rounded-none h-11 tabular-nums"
                            style={inputStyle}
                            required
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <label
                          className="block text-xs font-bold uppercase tracking-wider"
                          style={labelStyle}
                        >
                          {t("applyCountryLabel")}
                        </label>
                        <Input
                          value={country}
                          onChange={(e) => setCountry(e.target.value)}
                          placeholder={t("applyCountryPlaceholder")}
                          className="rounded-none h-11"
                          style={inputStyle}
                          maxLength={100}
                        />
                      </div>

                      {/* Dynamic public social profile links */}
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            className="block text-xs font-bold uppercase tracking-wider"
                            style={labelStyle}
                          >
                            {t("applyLinksLabel")} *
                          </label>
                          {socialLinks.length < 5 && (
                            <button
                              type="button"
                              onClick={addSocialLink}
                              className="text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1 hover:underline cursor-pointer"
                              style={{ color: "var(--link-color, var(--brand-color))" }}
                            >
                              <Plus className="size-3.5" />
                              {t("applyAddLink")}
                            </button>
                          )}
                        </div>
                        <p
                          className="text-xs"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {t("applyLinksHint")}
                        </p>

                        <div className="space-y-2">
                          {socialLinks.map((row, idx) => (
                            <div
                              key={idx}
                              className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                            >
                              <select
                                value={row.platform}
                                onChange={(e) =>
                                  updateSocialLink(idx, {
                                    platform: e.target.value as PlatformKey,
                                  })
                                }
                                className="h-10 sm:w-40 px-2.5 border text-xs rounded-none outline-none shrink-0"
                                style={inputStyle}
                              >
                                {platformOptions.map((opt) => (
                                  <option
                                    key={opt.value}
                                    value={opt.value}
                                    style={inputStyle}
                                  >
                                    {opt.label}
                                  </option>
                                ))}
                              </select>

                              <div className="flex items-center gap-2 flex-1">
                                <Input
                                  type="text"
                                  value={row.url}
                                  onChange={(e) =>
                                    updateSocialLink(idx, { url: e.target.value })
                                  }
                                  placeholder={t("applyLinkUrlPlaceholder")}
                                  className="rounded-none h-10 flex-1 text-sm"
                                  style={inputStyle}
                                  maxLength={300}
                                  required={idx === 0}
                                />
                                {socialLinks.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => removeSocialLink(idx)}
                                    aria-label={t("applyRemoveLink")}
                                    className="h-10 w-10 border flex items-center justify-center shrink-0 hover:opacity-80 transition-opacity cursor-pointer"
                                    style={{
                                      borderColor: "var(--border-color)",
                                      backgroundColor: "var(--form-input-bg)",
                                      color: "var(--text-muted)",
                                    }}
                                  >
                                    <Trash2 className="size-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <label
                          className="block text-xs font-bold uppercase tracking-wider"
                          style={labelStyle}
                        >
                          {t("applyPitchLabel")} *
                        </label>
                        <Textarea
                          rows={4}
                          value={pitch}
                          onChange={(e) => setPitch(e.target.value)}
                          placeholder={t("applyPitchPlaceholder")}
                          className="rounded-none text-sm"
                          style={inputStyle}
                          minLength={20}
                          maxLength={2000}
                          required
                        />
                      </div>

                      <label
                        className="flex items-start gap-3 cursor-pointer select-none border p-3.5"
                        style={{
                          borderColor: "var(--border-color)",
                          backgroundColor: "var(--form-input-bg)",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={confirmAdult}
                          onChange={(e) => setConfirmAdult(e.target.checked)}
                          className="mt-0.5 size-4 shrink-0"
                          style={{ accentColor: "var(--brand-color, #FA4860)" }}
                          required
                        />
                        <span
                          className="text-xs leading-relaxed"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {t("applyAdultConfirm")}
                        </span>
                      </label>

                      <button
                        type="submit"
                        disabled={submittingApply}
                        className="w-full btn-primary uppercase tracking-wider flex items-center justify-center gap-2 py-3 text-sm font-bold disabled:opacity-50"
                      >
                        {submittingApply && (
                          <Loader2 className="size-4 animate-spin" />
                        )}
                        {t("applySubmitCta")}
                      </button>
                    </form>
                  </div>
                )}
              </div>
            </div>

            <p
              className="text-center text-xs leading-relaxed"
              style={{ color: "var(--text-muted)" }}
            >
              {t("loginFooterNote")}
            </p>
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
          <span>{t("partnerPortal")}</span>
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
