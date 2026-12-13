"use client"

import { useEffect, useState } from "react"
import { BarChart3, Check } from "lucide-react"
import { useAuthModal } from "@/components/auth/auth-modal-provider"
import { useLocale, useTranslations } from "@/components/locale-provider"
import { formatLocaleDate, formatLocaleNumber } from "@/lib/i18n/format"

interface PollOption {
  id: string
  text: string
  votes: number
  votedByMe: boolean
}

interface PollWidgetProps {
  pollId: string
  question: string
  multiple: boolean
  endsAt: string | null
  options: PollOption[]
  isLoggedIn: boolean
}

export function PollWidget({
  pollId,
  question,
  multiple,
  endsAt,
  options: initialOptions,
  isLoggedIn,
}: PollWidgetProps) {
  const { openAuthModal } = useAuthModal()
  const { locale } = useLocale()
  const t = useTranslations("forum")
  const [options, setOptions] = useState<PollOption[]>(initialOptions)
  const [isVoting, setIsVoting] = useState(false)
  const [hasEnded, setHasEnded] = useState(false)

  useEffect(() => {
    setHasEnded(endsAt ? new Date(endsAt).getTime() < Date.now() : false)
  }, [endsAt])

  const totalVotes = options.reduce((sum, option) => sum + option.votes, 0)

  const handleVote = async (optionId: string) => {
    if (!isLoggedIn) {
      openAuthModal()
      return
    }
    if (hasEnded || isVoting) return

    const previous = options

    setOptions((current) =>
      current.map((option) => {
        if (option.id === optionId) {
          return option.votedByMe
            ? { ...option, votedByMe: false, votes: Math.max(0, option.votes - 1) }
            : { ...option, votedByMe: true, votes: option.votes + 1 }
        }
        if (!multiple && option.votedByMe) {
          return { ...option, votedByMe: false, votes: Math.max(0, option.votes - 1) }
        }
        return option
      })
    )

    setIsVoting(true)
    try {
      const response = await fetch(`/api/forum/polls/${pollId}/vote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ optionId }),
      })
      if (!response.ok) throw new Error("Vote failed")
      const data = await response.json()
      setOptions(data.options)
    } catch {
      setOptions(previous)
    } finally {
      setIsVoting(false)
    }
  }

  return (
    <div
      className="p-5 md:p-6 mb-4 md:mb-6"
      style={{ border: "1px solid var(--border-color)", backgroundColor: "var(--surface-bg)" }}
    >
      <div className="flex items-start justify-between gap-3 mb-1">
        <div>
          <p
            className="font-montserrat text-[11px] font-bold uppercase tracking-[0.14em] mb-1"
            style={{ color: "var(--brand-color)" }}
          >
            {t("communityPoll")}
          </p>
          <p
            className="font-montserrat text-[15px] md:text-[17px] font-bold leading-[24px]"
            style={{ color: "var(--text-primary)" }}
          >
            {question}
          </p>
        </div>
        <BarChart3
          className="w-5 h-5 flex-shrink-0 mt-0.5"
          style={{ color: "var(--brand-color)" }}
        />
      </div>

      <p className="font-montserrat text-[12px] mb-4" style={{ color: "var(--text-muted)" }}>
        {hasEnded ? t("pollEnded") : multiple ? t("selectMultiple") : t("selectOne")}
      </p>

      <div className="flex flex-col gap-2.5">
        {options.map((option) => {
          const percent = totalVotes > 0 ? Math.round((option.votes / totalVotes) * 100) : 0
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => handleVote(option.id)}
              disabled={hasEnded}
              className="relative w-full text-left px-3.5 py-3 overflow-hidden transition-colors disabled:cursor-default"
              style={{
                border: option.votedByMe
                  ? "1px solid var(--brand-color)"
                  : "1px solid var(--border-color)",
                backgroundColor: "var(--global-bg)",
                cursor: hasEnded ? "default" : "pointer",
              }}
            >
              <div
                className="absolute inset-y-0 left-0 transition-all duration-300"
                style={{
                  width: `${percent}%`,
                  backgroundColor: option.votedByMe
                    ? "color-mix(in srgb, var(--brand-color) 20%, transparent)"
                    : "color-mix(in srgb, var(--brand-color) 10%, transparent)",
                }}
              />
              <div className="relative flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 min-w-0">
                  {option.votedByMe && (
                    <Check
                      className="w-4 h-4 flex-shrink-0"
                      style={{ color: "var(--brand-color)" }}
                    />
                  )}
                  <span
                    className="font-montserrat text-[13px] md:text-[14px] font-medium truncate"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {option.text}
                  </span>
                </span>
                <span className="flex items-baseline gap-2 flex-shrink-0 tabular-nums">
                  <span
                    className="font-montserrat text-[13px] md:text-[14px] font-semibold"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {percent}%
                  </span>
                  <span
                    className="font-montserrat text-[11px] md:text-[12px]"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {option.votes === 1
                      ? t("voteSingular", { count: formatLocaleNumber(option.votes, locale) })
                      : t("votePlural", { count: formatLocaleNumber(option.votes, locale) })}
                  </span>
                </span>
              </div>
            </button>
          )
        })}
      </div>

      <p
        className="font-montserrat text-[12px] mt-3 tabular-nums"
        style={{ color: "var(--text-muted)" }}
      >
        {totalVotes === 1
          ? t("voteSingular", { count: formatLocaleNumber(totalVotes, locale) })
          : t("votePlural", { count: formatLocaleNumber(totalVotes, locale) })}
        {endsAt &&
          !hasEnded &&
          ` · ${t("endsOn", {
            date: formatLocaleDate(endsAt, locale, {
              month: "short",
              day: "numeric",
              year: "numeric",
              timeZone: "UTC",
            }),
          })}`}
      </p>
    </div>
  )
}
