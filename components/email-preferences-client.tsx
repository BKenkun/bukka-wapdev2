"use client"

import * as React from "react"
import Link from "next/link"
import { Switch } from "@/components/ui/switch"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  CheckCircle2,
  AlertCircle,
  Loader2,
  Mail,
  RotateCcw,
  ArrowLeft,
} from "lucide-react"
import type { EmailPreferenceCategory } from "@/lib/email/preferences"

interface PublicPreferences {
  maskedEmail: string
  allowVideos: boolean
  allowPerformers: boolean
  allowProducts: boolean
  allowCasting: boolean
  allowMarketing: boolean
  allUnsubscribed: boolean
  unsubscribedAllAt: string | null
  updatedAt: string | null
}

interface EmailPreferencesClientProps {
  token: string | null
  action: string | null
}

interface CategoryItem {
  id: EmailPreferenceCategory
  flagKey:
    | "allowVideos"
    | "allowPerformers"
    | "allowProducts"
    | "allowCasting"
    | "allowMarketing"
  label: string
  description: string
}

const CATEGORIES: CategoryItem[] = [
  {
    id: "videos",
    flagKey: "allowVideos",
    label: "New video releases",
    description:
      "Automatic notifications when new scenes go live and videos you requested to be notified about.",
  },
  {
    id: "performers",
    flagKey: "allowPerformers",
    label: "New performers",
    description:
      "Debut announcements and notifications when upcoming performers unlock on the site.",
  },
  {
    id: "products",
    flagKey: "allowProducts",
    label: "Shop & product drops",
    description:
      "Alerts for new merch, collector items, and limited releases in the store.",
  },
  {
    id: "casting",
    flagKey: "allowCasting",
    label: "Casting campaigns",
    description:
      "Announcements when casting applications open or close for upcoming productions.",
  },
  {
    id: "marketing",
    flagKey: "allowMarketing",
    label: "Newsletter & general updates",
    description:
      "Site announcements, community news, and occasional promotional offers.",
  },
]

const CATEGORY_LABELS: Record<EmailPreferenceCategory | "all", string> = {
  videos: "New video releases",
  performers: "New performers",
  products: "Shop & product drops",
  casting: "Casting campaigns",
  marketing: "Newsletter & general updates",
  all: "all marketing and release notifications",
}

export function EmailPreferencesClient({
  token,
  action,
}: EmailPreferencesClientProps) {
  const [loading, setLoading] = React.useState(Boolean(token))
  const [saving, setSaving] = React.useState(false)
  const [tokenError, setTokenError] = React.useState<string | null>(
    token ? null : "missing"
  )
  const [originCategory, setOriginCategory] = React.useState<
    EmailPreferenceCategory | "all"
  >("all")
  const [preferences, setPreferences] =
    React.useState<PublicPreferences | null>(null)
  const [savedSnapshot, setSavedSnapshot] =
    React.useState<PublicPreferences | null>(null)
  const [quickAppliedCategory, setQuickAppliedCategory] = React.useState<
    EmailPreferenceCategory | "all" | null
  >(null)
  const [statusMessage, setStatusMessage] = React.useState<{
    type: "success" | "error"
    text: string
  } | null>(null)

  // Recovery link form (when token is missing or expired)
  const [recoveryEmail, setRecoveryEmail] = React.useState("")
  const [recoverySending, setRecoverySending] = React.useState(false)
  const [recoveryFeedback, setRecoveryFeedback] = React.useState<{
    type: "success" | "error"
    text: string
  } | null>(null)

  const quickExecutedRef = React.useRef(false)

  React.useEffect(() => {
    if (!token) {
      setLoading(false)
      setTokenError("missing")
      return
    }

    const activeToken = token
    let cancelled = false

    async function load() {
      setLoading(true)
      setTokenError(null)
      setStatusMessage(null)

      try {
        if (action === "quick" && !quickExecutedRef.current) {
          quickExecutedRef.current = true
          const res = await fetch("/api/email/unsubscribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: activeToken, mode: "quick" }),
          })
          const data = await res.json().catch(() => null)
          if (cancelled) return

          if (!res.ok || !data?.preferences) {
            setTokenError(data?.error || "This link is invalid or has expired.")
            return
          }

          setOriginCategory(data.category || "all")
          setPreferences(data.preferences)
          setSavedSnapshot(data.preferences)
          setQuickAppliedCategory(data.category || "all")
          return
        }

        const res = await fetch(
          `/api/email/unsubscribe?token=${encodeURIComponent(activeToken)}`
        )
        const data = await res.json().catch(() => null)
        if (cancelled) return

        if (!res.ok || !data?.preferences) {
          setTokenError(data?.error || "This link is invalid or has expired.")
          return
        }

        setOriginCategory(data.category || "all")
        setPreferences(data.preferences)
        setSavedSnapshot(data.preferences)
      } catch {
        if (!cancelled) {
          setTokenError("Could not load your email preferences. Please try again.")
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [token, action])

  const hasUnsavedChanges = React.useMemo(() => {
    if (!preferences || !savedSnapshot) return false
    return CATEGORIES.some(
      (cat) => preferences[cat.flagKey] !== savedSnapshot[cat.flagKey]
    )
  }, [preferences, savedSnapshot])

  function handleToggle(flagKey: CategoryItem["flagKey"], value: boolean) {
    if (!preferences) return
    setStatusMessage(null)
    const next: PublicPreferences = {
      ...preferences,
      [flagKey]: value,
    }
    next.allUnsubscribed = CATEGORIES.every((cat) => !next[cat.flagKey])
    setPreferences(next)
  }

  async function persistPreferences(payload: Record<string, unknown>, successText: string) {
    if (!token) return
    setSaving(true)
    setStatusMessage(null)

    try {
      const res = await fetch("/api/email/unsubscribe", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, ...payload }),
      })
      const data = await res.json().catch(() => null)

      if (!res.ok || !data?.preferences) {
        setStatusMessage({
          type: "error",
          text: data?.error || "Could not save your preferences. Please try again.",
        })
        return
      }

      setPreferences(data.preferences)
      setSavedSnapshot(data.preferences)
      setStatusMessage({ type: "success", text: successText })
    } catch {
      setStatusMessage({
        type: "error",
        text: "Network error while saving preferences. Please try again.",
      })
    } finally {
      setSaving(false)
    }
  }

  async function handleSaveGranular() {
    if (!preferences) return
    setQuickAppliedCategory(null)
    await persistPreferences(
      {
        mode: "custom",
        allowVideos: preferences.allowVideos,
        allowPerformers: preferences.allowPerformers,
        allowProducts: preferences.allowProducts,
        allowCasting: preferences.allowCasting,
        allowMarketing: preferences.allowMarketing,
      },
      "Your email preferences have been saved."
    )
  }

  async function handleUnsubscribeAll() {
    setQuickAppliedCategory(null)
    await persistPreferences(
      { mode: "all", unsubscribeAll: true },
      "You have been unsubscribed from all release, casting, and newsletter emails."
    )
  }

  async function handleResubscribeAll() {
    setQuickAppliedCategory(null)
    await persistPreferences(
      { mode: "resubscribe", resubscribeAll: true },
      "All email notification categories have been re-enabled."
    )
  }

  async function handleUndoQuickUnsubscribe() {
    if (!quickAppliedCategory) return
    if (quickAppliedCategory === "all") {
      await handleResubscribeAll()
      return
    }
    const matched = CATEGORIES.find((c) => c.id === quickAppliedCategory)
    if (!matched) return
    setQuickAppliedCategory(null)
    await persistPreferences(
      { mode: "custom", [matched.flagKey]: true },
      `Re-enabled notifications for ${matched.label.toLowerCase()}.`
    )
  }

  async function handleRequestRecoveryLink(e: React.FormEvent) {
    e.preventDefault()
    if (!recoveryEmail.trim()) return
    setRecoverySending(true)
    setRecoveryFeedback(null)

    try {
      const res = await fetch("/api/email/preferences-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: recoveryEmail.trim() }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        setRecoveryFeedback({
          type: "error",
          text: data?.error || "Please enter a valid email address.",
        })
        return
      }
      setRecoveryFeedback({
        type: "success",
        text:
          data?.message ||
          "If this email address is registered with us, we have sent a secure preferences link.",
      })
      setRecoveryEmail("")
    } catch {
      setRecoveryFeedback({
        type: "error",
        text: "Network error. Please try again in a moment.",
      })
    } finally {
      setRecoverySending(false)
    }
  }

  const enabledCount = preferences
    ? CATEGORIES.filter((cat) => preferences[cat.flagKey]).length
    : 0

  return (
    <div
      className="min-h-[70vh] w-full py-12 px-4 sm:px-6 md:py-16"
      style={{
        backgroundColor: "var(--global-bg, #ffffff)",
        color: "var(--text-primary, #111111)",
        fontFamily: "var(--global-font, 'Montserrat', sans-serif)",
      }}
    >
      <div className="max-w-2xl mx-auto">
        {/* Back link */}
        <div className="mb-8">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm transition-opacity hover:opacity-75"
            style={{ color: "var(--text-secondary, #52525b)" }}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to BUKKAKERY</span>
          </Link>
        </div>

        {/* Single-elevation container */}
        <div
          className="border p-6 sm:p-10"
          style={{
            backgroundColor: "var(--global-bg, #ffffff)",
            borderColor: "var(--border-color, #e4e4e7)",
          }}
        >
          {/* Header */}
          <div className="pb-6 border-b" style={{ borderColor: "var(--border-color, #e4e4e7)" }}>
            <h1
              className="text-2xl sm:text-3xl font-bold tracking-tight"
              style={{
                color: "var(--text-primary, #111111)",
                textWrap: "balance",
              }}
            >
              Email Preferences
            </h1>
            <p
              className="mt-2 text-sm sm:text-base leading-relaxed"
              style={{ color: "var(--text-secondary, #52525b)" }}
            >
              Choose exactly which notifications you want to receive from BUKKAKERY, or unsubscribe completely in one click.
            </p>
            {preferences && (
              <div
                className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm"
                style={{ color: "var(--text-muted, #71717a)" }}
              >
                <span>Account: {preferences.maskedEmail}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {enabledCount} of {CATEGORIES.length} active
                </span>
              </div>
            )}
          </div>

          {/* Loading State */}
          {loading && (
            <div className="py-10 space-y-5" aria-busy="true" aria-live="polite">
              <div className="flex items-center gap-3 text-sm" style={{ color: "var(--text-secondary, #52525b)" }}>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading your preferences...</span>
              </div>
              {[1, 2, 3, 4, 5].map((idx) => (
                <div
                  key={idx}
                  className="h-16 w-full animate-pulse"
                  style={{ backgroundColor: "var(--surface-bg, #f4f4f5)" }}
                />
              ))}
            </div>
          )}

          {/* Missing or Invalid Token State */}
          {!loading && tokenError && (
            <div className="pt-8 space-y-6">
              {tokenError !== "missing" && (
                <div
                  className="flex items-start gap-3 border p-4 text-sm"
                  style={{
                    borderColor: "var(--error-color, #dc2626)",
                    backgroundColor: "var(--surface-bg, #fafafa)",
                    color: "var(--text-primary, #111111)",
                  }}
                >
                  <AlertCircle
                    className="w-5 h-5 shrink-0 mt-0.5"
                    style={{ color: "var(--error-color, #dc2626)" }}
                  />
                  <div>
                    <p className="font-semibold">Link expired or invalid</p>
                    <p
                      className="mt-1 text-sm"
                      style={{ color: "var(--text-secondary, #52525b)" }}
                    >
                      {tokenError} Request a fresh secure link below to update your email settings.
                    </p>
                  </div>
                </div>
              )}

              <form onSubmit={handleRequestRecoveryLink} className="space-y-4">
                <div>
                  <label
                    htmlFor="recovery-email"
                    className="block text-sm font-medium mb-2"
                    style={{ color: "var(--text-primary, #111111)" }}
                  >
                    Email address
                  </label>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <Input
                      id="recovery-email"
                      type="email"
                      required
                      value={recoveryEmail}
                      onChange={(e) => setRecoveryEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="h-11 rounded-none flex-1"
                      style={{
                        backgroundColor: "var(--form-input-bg, #ffffff)",
                        borderColor: "var(--form-input-border, #d4d4d8)",
                        color: "var(--form-input-text, #111111)",
                      }}
                    />
                    <Button
                      type="submit"
                      disabled={recoverySending}
                      className="h-11 px-6 rounded-none font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                      style={{
                        backgroundColor: "var(--brand-color, #FA4860)",
                        color: "#ffffff",
                      }}
                    >
                      {recoverySending ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          Sending...
                        </>
                      ) : (
                        <>
                          <Mail className="w-4 h-4 mr-2" />
                          Send link
                        </>
                      )}
                    </Button>
                  </div>
                </div>

                {recoveryFeedback && (
                  <div
                    className="flex items-start gap-2.5 text-sm pt-1"
                    style={{
                      color:
                        recoveryFeedback.type === "success"
                          ? "var(--success-color, #16a34a)"
                          : "var(--error-color, #dc2626)",
                    }}
                  >
                    {recoveryFeedback.type === "success" ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span>{recoveryFeedback.text}</span>
                  </div>
                )}
              </form>
            </div>
          )}

          {/* Active Preferences View */}
          {!loading && !tokenError && preferences && (
            <div className="pt-6 space-y-6">
              {/* Quick 1-Click Unsubscribe Confirmation Banner */}
              {quickAppliedCategory && (
                <div
                  className="border p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
                  style={{
                    borderColor: "var(--border-color, #e4e4e7)",
                    backgroundColor: "var(--surface-bg, #f4f4f5)",
                  }}
                >
                  <div className="flex items-start gap-3">
                    <CheckCircle2
                      className="w-5 h-5 shrink-0 mt-0.5"
                      style={{ color: "var(--success-color, #16a34a)" }}
                    />
                    <div className="text-sm">
                      <p className="font-semibold" style={{ color: "var(--text-primary, #111111)" }}>
                        Unsubscribed from {CATEGORY_LABELS[quickAppliedCategory]}
                      </p>
                      <p className="mt-0.5" style={{ color: "var(--text-secondary, #52525b)" }}>
                        You can fine-tune individual categories below or unsubscribe from everything at once.
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={saving}
                    onClick={handleUndoQuickUnsubscribe}
                    className="h-10 px-4 rounded-none text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    style={{
                      borderColor: "var(--border-color, #d4d4d8)",
                      color: "var(--text-primary, #111111)",
                      backgroundColor: "var(--global-bg, #ffffff)",
                    }}
                  >
                    <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                    Undo
                  </Button>
                </div>
              )}

              {/* Inline status feedback */}
              {statusMessage && (
                <div
                  role="status"
                  aria-live="polite"
                  className="border p-4 flex items-start gap-3 text-sm"
                  style={{
                    borderColor:
                      statusMessage.type === "success"
                        ? "var(--success-color, #16a34a)"
                        : "var(--error-color, #dc2626)",
                    backgroundColor: "var(--surface-bg, #f4f4f5)",
                    color: "var(--text-primary, #111111)",
                  }}
                >
                  {statusMessage.type === "success" ? (
                    <CheckCircle2
                      className="w-5 h-5 shrink-0 mt-0.5"
                      style={{ color: "var(--success-color, #16a34a)" }}
                    />
                  ) : (
                    <AlertCircle
                      className="w-5 h-5 shrink-0 mt-0.5"
                      style={{ color: "var(--error-color, #dc2626)" }}
                    />
                  )}
                  <span>{statusMessage.text}</span>
                </div>
              )}

              {/* Granular Category Toggles */}
              <div
                className="divide-y border-t border-b"
                style={{ borderColor: "var(--border-color, #e4e4e7)" }}
              >
                {CATEGORIES.map((category) => {
                  const checked = preferences[category.flagKey]
                  const isOrigin = originCategory === category.id

                  return (
                    <div
                      key={category.id}
                      className="py-5 flex items-center justify-between gap-6 min-h-[72px]"
                      style={{ borderColor: "var(--border-color, #e4e4e7)" }}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <label
                            htmlFor={`pref-${category.id}`}
                            className="text-sm sm:text-base font-semibold cursor-pointer"
                            style={{ color: "var(--text-primary, #111111)" }}
                          >
                            {category.label}
                          </label>
                          {isOrigin && (
                            <span
                              className="text-xs"
                              style={{ color: "var(--text-muted, #71717a)" }}
                            >
                              · Source of this email
                            </span>
                          )}
                        </div>
                        <p
                          className="mt-1 text-xs sm:text-sm leading-relaxed"
                          style={{ color: "var(--text-secondary, #52525b)" }}
                        >
                          {category.description}
                        </p>
                      </div>

                      <div className="shrink-0 flex items-center gap-3">
                        <span
                          className="text-xs font-medium hidden sm:inline"
                          style={{
                            color: checked
                              ? "var(--text-primary, #111111)"
                              : "var(--text-muted, #71717a)",
                          }}
                        >
                          {checked ? "On" : "Off"}
                        </span>
                        <Switch
                          id={`pref-${category.id}`}
                          checked={checked}
                          disabled={saving}
                          onCheckedChange={(val) =>
                            handleToggle(category.flagKey, val)
                          }
                          aria-label={category.label}
                          className="data-[state=checked]:bg-[var(--brand-color,#FA4860)]"
                        />
                      </div>
                    </div>
                  )
                })}
              </div>

              {/* Action Controls */}
              <div className="pt-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <Button
                  type="button"
                  disabled={saving || !hasUnsavedChanges}
                  onClick={handleSaveGranular}
                  className="h-11 px-7 rounded-none font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: "var(--brand-color, #FA4860)",
                    color: "#ffffff",
                  }}
                >
                  {saving ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    "Save preferences"
                  )}
                </Button>

                {preferences.allUnsubscribed ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={saving}
                    onClick={handleResubscribeAll}
                    className="h-11 px-5 rounded-none text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer"
                    style={{
                      borderColor: "var(--border-color, #d4d4d8)",
                      color: "var(--text-primary, #111111)",
                      backgroundColor: "transparent",
                    }}
                  >
                    Re-enable all notifications
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={saving}
                    onClick={handleUnsubscribeAll}
                    className="h-11 px-5 rounded-none text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer"
                    style={{
                      borderColor: "var(--border-color, #d4d4d8)",
                      color: "var(--text-primary, #111111)",
                      backgroundColor: "transparent",
                    }}
                  >
                    Unsubscribe from all
                  </Button>
                )}
              </div>

              {/* Transactional notice */}
              <p
                className="pt-4 text-xs leading-relaxed border-t"
                style={{
                  borderColor: "var(--border-color, #e4e4e7)",
                  color: "var(--text-muted, #71717a)",
                }}
              >
                Essential account, security, password reset, order, and billing emails are transactional and will still be delivered when needed.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
