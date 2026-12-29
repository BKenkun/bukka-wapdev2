"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { Check, Lock, BarChart3, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { useLocale, useTranslations } from "@/components/locale-provider"
import { formatLocaleDate, formatLocaleNumber } from "@/lib/i18n/format"
import type { PollPublicState } from "@/lib/editorial-polls"

interface EditorialPollWidgetProps {
  initialPoll: PollPublicState
  initialIsAuthenticated: boolean
  className?: string
}

export function EditorialPollWidget({
  initialPoll,
  initialIsAuthenticated,
  className = "",
}: EditorialPollWidgetProps) {
  const t = useTranslations("polls")
  const { locale } = useLocale()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const [poll, setPoll] = React.useState<PollPublicState>(initialPoll)
  const [isAuthenticated, setIsAuthenticated] = React.useState(initialIsAuthenticated)
  const [selectedIds, setSelectedIds] = React.useState<string[]>(
    initialPoll.viewerVotedOptionIds
  )
  const [submitting, setSubmitting] = React.useState(false)
  const [showResults, setShowResults] = React.useState(
    initialPoll.viewerVotedOptionIds.length > 0 || initialPoll.isClosed
  )

  const emailPollStatus = searchParams.get("pollStatus")
  const emailPollChoice = searchParams.get("pollChoice")

  // If arriving from a 1-click email vote, reveal live results right away
  React.useEffect(() => {
    if (emailPollStatus === "voted") {
      setShowResults(true)
      if (emailPollChoice) {
        setSelectedIds((prev) => (prev.length > 0 ? prev : [emailPollChoice]))
      }
    } else if (emailPollStatus === "closed") {
      setShowResults(true)
    }
  }, [emailPollStatus, emailPollChoice])

  const hasVoted = poll.viewerVotedOptionIds.length > 0 || emailPollStatus === "voted"
  const requiresLoginToVote = poll.accessMode === "authenticated" && !isAuthenticated
  const canInteract = !poll.isClosed && !requiresLoginToVote

  const loginCallbackUrl = encodeURIComponent(
    pathname ? `${pathname}#poll` : "/news"
  )

  function toggleOption(optionId: string) {
    if (!canInteract || submitting) return
    if (poll.multipleChoice) {
      setSelectedIds((prev) =>
        prev.includes(optionId)
          ? prev.filter((id) => id !== optionId)
          : [...prev, optionId]
      )
    } else {
      setSelectedIds([optionId])
      void submitVote([optionId])
    }
  }

  async function submitVote(optionIdsToSubmit?: string[]) {
    const ids = optionIdsToSubmit ?? selectedIds
    if (ids.length === 0 || submitting || !canInteract) return

    setSubmitting(true)
    try {
      const res = await fetch(`/api/polls/${poll.id}/vote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ optionIds: ids }),
      })
      const data = await res.json().catch(() => ({}))

      if (res.status === 401 && data.requiresAuth) {
        setIsAuthenticated(false)
        toast.error(t("loginRequiredToast"))
        return
      }
      if (!res.ok) {
        toast.error(data.error || t("voteError"))
        return
      }

      if (data.poll) {
        setPoll(data.poll)
        setSelectedIds(data.poll.viewerVotedOptionIds || ids)
      }
      setShowResults(true)
      toast.success(t("voteRecordedToast"))
    } catch {
      toast.error(t("voteError"))
    } finally {
      setSubmitting(false)
    }
  }

  const closesFormatted = poll.closesAt
    ? formatLocaleDate(
        new Date(poll.closesAt),
        locale,
        { day: "2-digit", month: "short", year: "numeric" },
        true
      )
    : null

  return (
    <section
      id="poll"
      aria-label={poll.question}
      className={`my-10 border p-6 sm:p-8 ${className}`}
      style={{
        backgroundColor: "var(--surface-bg)",
        borderColor: "var(--border-color)",
      }}
    >
      {/* Email 1-click vote feedback banner */}
      {emailPollStatus === "voted" && (
        <div
          className="mb-5 border px-4 py-3 text-sm font-medium flex items-center gap-2.5"
          style={{
            borderColor: "var(--brand-color, #FA4860)",
            color: "var(--text-primary)",
          }}
        >
          <Check
            className="w-4 h-4 shrink-0"
            style={{ color: "var(--brand-color, #FA4860)" }}
          />
          <span>{t("emailVoteConfirmed")}</span>
        </div>
      )}

      {emailPollStatus === "auth_required" && (
        <div
          className="mb-5 border px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-3"
          style={{
            borderColor: "var(--border-color)",
            color: "var(--text-primary)",
          }}
        >
          <span className="flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0" style={{ color: "var(--text-muted)" }} />
            <span>{t("emailVoteAuthRequired")}</span>
          </span>
          <Link
            href={`/login?callbackUrl=${loginCallbackUrl}`}
            className="inline-flex items-center px-4 py-2 text-xs font-bold uppercase tracking-wider text-white whitespace-nowrap shrink-0 transition-opacity hover:opacity-90"
            style={{ backgroundColor: "var(--brand-color, #FA4860)" }}
          >
            {t("loginToVote")}
          </Link>
        </div>
      )}

      {emailPollStatus === "closed" && (
        <div
          className="mb-5 border px-4 py-3 text-sm"
          style={{
            borderColor: "var(--border-color)",
            color: "var(--text-muted)",
          }}
        >
          {t("emailVoteClosed")}
        </div>
      )}

      {/* Header */}
      <div className="mb-5 space-y-2">
        <div
          className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-bold uppercase tracking-[0.18em]"
          style={{ color: "var(--brand-color, #FA4860)" }}
        >
          <span>{t("kicker")}</span>
          <span aria-hidden="true" style={{ color: "var(--text-muted)" }}>
            ·
          </span>
          <span style={{ color: "var(--text-muted)" }}>
            {poll.isClosed ? t("statusClosed") : t("statusOpen")}
          </span>
        </div>

        <h2
          className="text-xl sm:text-2xl font-extrabold tracking-tight leading-snug [text-wrap:balance]"
          style={{ color: "var(--text-primary)" }}
        >
          {poll.question}
        </h2>

        {poll.description && (
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-muted)" }}>
            {poll.description}
          </p>
        )}

        {/* Unboxed metadata row */}
        <div
          className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs tabular-nums pt-1"
          style={{ color: "var(--text-muted)" }}
        >
          <span>
            {poll.multipleChoice ? t("multipleChoiceHint") : t("singleChoiceHint")}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {poll.accessMode === "authenticated"
              ? t("membersOnlyLabel")
              : t("openToEveryoneLabel")}
          </span>
          {closesFormatted && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                {poll.isClosed
                  ? t("closedOn", { date: closesFormatted })
                  : t("closesOn", { date: closesFormatted })}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Options list */}
      <div className="space-y-2.5" role="group" aria-label={poll.question}>
        {poll.options.map((opt) => {
          const isSelected = selectedIds.includes(opt.id)
          const isVotedChoice =
            poll.viewerVotedOptionIds.includes(opt.id) ||
            (emailPollStatus === "voted" && emailPollChoice === opt.id)

          return (
            <button
              key={opt.id}
              type="button"
              disabled={!canInteract || submitting}
              onClick={() => toggleOption(opt.id)}
              className="group relative w-full text-left border overflow-hidden transition-colors focus-visible:outline-none focus-visible:ring-2 disabled:cursor-default min-h-[48px]"
              style={{
                borderColor:
                  isSelected || isVotedChoice
                    ? "var(--brand-color, #FA4860)"
                    : "var(--border-color)",
                backgroundColor: "var(--global-bg)",
              }}
            >
              {/* Compositor-only progress fill bar */}
              {showResults && (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none transition-transform duration-300 ease-out origin-left"
                  style={{
                    transform: `scaleX(${Math.max(0, Math.min(1, opt.percentage / 100))})`,
                    backgroundColor: isVotedChoice
                      ? "color-mix(in srgb, var(--brand-color, #FA4860) 18%, transparent)"
                      : "color-mix(in srgb, var(--text-primary) 7%, transparent)",
                  }}
                />
              )}

              <div className="relative z-10 flex items-center justify-between gap-4 px-4 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-5 h-5 shrink-0 border flex items-center justify-center transition-colors"
                    style={{
                      borderRadius: poll.multipleChoice ? "2px" : "9999px",
                      borderColor:
                        isSelected || isVotedChoice
                          ? "var(--brand-color, #FA4860)"
                          : "var(--border-color)",
                      backgroundColor:
                        isSelected || isVotedChoice
                          ? "var(--brand-color, #FA4860)"
                          : "transparent",
                    }}
                  >
                    {(isSelected || isVotedChoice) && (
                      <Check className="w-3 h-3 text-white stroke-[3]" />
                    )}
                  </span>
                  <span
                    className="text-sm sm:text-base font-semibold leading-snug"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {opt.label}
                  </span>
                </div>

                {showResults && (
                  <div className="flex items-baseline gap-2 shrink-0 tabular-nums">
                    <span
                      className="text-sm font-bold"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {opt.percentage}%
                    </span>
                    <span
                      className="text-xs hidden sm:inline"
                      style={{ color: "var(--text-muted)" }}
                    >
                      ({formatLocaleNumber(opt.votes, locale)})
                    </span>
                  </div>
                )}
              </div>
            </button>
          )
        })}
      </div>

      {/* Footer actions */}
      <div
        className="mt-5 pt-4 border-t flex flex-wrap items-center justify-between gap-3"
        style={{ borderColor: "var(--border-color)" }}
      >
        <div
          className="flex items-center gap-2 text-xs tabular-nums"
          style={{ color: "var(--text-muted)" }}
        >
          <BarChart3 className="w-3.5 h-3.5 shrink-0" />
          <span>
            {t("totalVotes", {
              count: formatLocaleNumber(poll.totalVotes, locale),
            })}
          </span>
          {hasVoted && !poll.isClosed && (
            <>
              <span aria-hidden="true">·</span>
              <span style={{ color: "var(--text-primary)" }} className="font-medium">
                {t("yourVoteSaved")}
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {poll.multipleChoice && canInteract && (
            <button
              type="button"
              onClick={() => void submitVote()}
              disabled={selectedIds.length === 0 || submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white transition-opacity hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0"
              style={{ backgroundColor: "var(--brand-color, #FA4860)" }}
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {hasVoted ? t("updateVote") : t("submitVote")}
            </button>
          )}

          {requiresLoginToVote && !poll.isClosed && (
            <Link
              href={`/login?callbackUrl=${loginCallbackUrl}`}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
              style={{ backgroundColor: "var(--brand-color, #FA4860)" }}
            >
              <Lock className="w-3.5 h-3.5" />
              {t("loginToVote")}
            </Link>
          )}

          {!showResults && !poll.isClosed && (
            <button
              type="button"
              onClick={() => setShowResults(true)}
              className="text-xs font-semibold underline-offset-4 hover:underline whitespace-nowrap shrink-0"
              style={{ color: "var(--text-muted)" }}
            >
              {t("viewResults")}
            </button>
          )}

          {submitting && !poll.multipleChoice && (
            <span
              className="inline-flex items-center gap-1.5 text-xs"
              style={{ color: "var(--text-muted)" }}
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              {t("savingVote")}
            </span>
          )}
        </div>
      </div>
    </section>
  )
}
