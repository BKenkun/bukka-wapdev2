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

export function CreatorLoginForm() {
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

  const cardWidthClass = view === "apply" ? "max-w-xl" : "max-w-md"

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{
        backgroundColor: "var(--global-bg)",
        color: "var(--text-primary)",
      }}
    >
      {/* Top minimal brand bar matching main website */}
      <header
        className="w-full px-4 md:px-8 py-5"
        style={{
          backgroundColor: "var(--global-bg)",
          borderBottom: "1px solid var(--border-color)",
        }}
      >
        <div className="max-w-[1400px] mx-auto flex items-center justify-between gap-4">
          <Link
            href="/"
            className="text-xl sm:text-2xl font-[900] tracking-tight whitespace-nowrap shrink-0"
            style={{ color: "var(--text-primary)" }}
          >
            BUKKAKERY
          </Link>
          <div className="flex items-center gap-4">
            <Link
              href="/"
              className="text-xs font-bold uppercase tracking-wider opacity-70 hover:opacity-100 transition-opacity whitespace-nowrap hidden sm:inline"
              style={{ color: "var(--text-primary)" }}
            >
              {t("backToSite")}
            </Link>
            <LocaleSwitcher />
          </div>
        </div>
      </header>

      {/* Main centered editorial auth & application card */}
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-10 sm:py-12">
        <div
          className={`w-full ${cardWidthClass} space-y-6 transition-all duration-200`}
        >
          <div className="text-center space-y-2">
            <p
              className="text-xs font-bold uppercase tracking-[0.18em]"
              style={{ color: "var(--accent-color, var(--brand-color))" }}
            >
              {t("loginKicker")}
            </p>
            <h1
              className="text-2xl sm:text-3xl font-extrabold tracking-tight"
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
            {/* Editorial 2-tab switch matching main site LoginModal */}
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
                    color:
                      view === "login"
                        ? "var(--accent-color, var(--text-primary))"
                        : "var(--text-muted)",
                    borderBottom:
                      view === "login"
                        ? "2px solid var(--accent-color, var(--brand-color))"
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
                    color:
                      view === "apply"
                        ? "var(--accent-color, var(--text-primary))"
                        : "var(--text-muted)",
                    borderBottom:
                      view === "apply"
                        ? "2px solid var(--accent-color, var(--brand-color))"
                        : "2px solid transparent",
                  }}
                >
                  {t("tabApply")}
                </button>
              </div>
            )}

            <div className="p-6 sm:p-8">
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
                          style={{ color: "var(--accent-color, var(--link-color))" }}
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
                      style={{ color: "var(--accent-color, var(--link-color))" }}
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
                            style={{ color: "var(--accent-color, var(--link-color))" }}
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
                        style={{ accentColor: "var(--accent-color, #FA4860)" }}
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
      </main>
    </div>
  )
}
