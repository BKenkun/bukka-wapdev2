"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  CalendarClock,
  ChevronDown,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
} from "lucide-react"
import { ForumRichTextEditor } from "@/components/forum/forum-rich-text-editor"
import { useTranslations } from "@/components/locale-provider"
import {
  plainTextToEditorHtml,
  stripForumHtmlToText,
} from "@/lib/forum-rich-text"

interface Category {
  id: string
  slug: string
  name: string
}

export interface EditableForumPoll {
  id: string
  question: string
  multiple: boolean
  endsAt: string | null
  options: {
    id: string
    text: string
    votes: number
  }[]
}

interface EditPostFormProps {
  postId: string
  initialTitle: string
  initialContent: string
  initialCategoryId: string
  categories: Category[]
  initialPoll?: EditableForumPoll | null
  canDeleteVotedPoll?: boolean
}

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`
}

export function EditPostForm({
  postId,
  initialTitle,
  initialContent,
  initialCategoryId,
  categories,
  initialPoll = null,
  canDeleteVotedPoll = false,
}: EditPostFormProps) {
  const router = useRouter()
  const t = useTranslations("forum")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [pollBusy, setPollBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [formData, setFormData] = useState({
    title: initialTitle,
    content: plainTextToEditorHtml(initialContent),
    categoryId: initialCategoryId,
  })

  // Poll management state
  const [existingPoll, setExistingPoll] = useState<EditableForumPoll | null>(initialPoll)
  const [existingEndsAt, setExistingEndsAt] = useState(() =>
    toDatetimeLocalValue(initialPoll?.endsAt ?? null)
  )
  const [confirmDeletePoll, setConfirmDeletePoll] = useState(false)

  // New poll builder state (when no poll attached yet)
  const [showAddPoll, setShowAddPoll] = useState(false)
  const [pollQuestion, setPollQuestion] = useState("")
  const [pollOptions, setPollOptions] = useState<string[]>(["", ""])
  const [pollMultiple, setPollMultiple] = useState(false)
  const [pollEndsAt, setPollEndsAt] = useState("")

  const plainTextLength = stripForumHtmlToText(formData.content).length
  const totalVotes = existingPoll
    ? existingPoll.options.reduce((sum, opt) => sum + opt.votes, 0)
    : 0
  const isPollClosed = Boolean(
    existingPoll?.endsAt && new Date(existingPoll.endsAt).getTime() < Date.now()
  )
  const canDeleteExistingPoll = Boolean(existingPoll && (canDeleteVotedPoll || totalVotes === 0))

  const updatePollOption = (index: number, value: string) => {
    setPollOptions((prev) => prev.map((opt, i) => (i === index ? value : opt)))
  }

  const addPollOption = () => {
    setPollOptions((prev) => (prev.length < 6 ? [...prev, ""] : prev))
  }

  const removePollOption = (index: number) => {
    setPollOptions((prev) => (prev.length > 2 ? prev.filter((_, i) => i !== index) : prev))
  }

  const handleQuickPollAction = async (payload: unknown) => {
    setError(null)
    setPollBusy(true)
    try {
      const response = await fetch(`/api/forum/posts/${postId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ poll: payload }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(data.error || t("updateTopicError"))
      }
      if (!data.poll) {
        setExistingPoll(null)
        setExistingEndsAt("")
        setConfirmDeletePoll(false)
      } else {
        const mapped: EditableForumPoll = {
          id: data.poll.id,
          question: data.poll.question,
          multiple: data.poll.multiple,
          endsAt: data.poll.endsAt,
          options: (data.poll.options || []).map(
            (opt: { id: string; text: string; _count?: { votes: number } }) => ({
              id: opt.id,
              text: opt.text,
              votes: opt._count?.votes ?? 0,
            })
          ),
        }
        setExistingPoll(mapped)
        setExistingEndsAt(toDatetimeLocalValue(mapped.endsAt))
      }
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : t("updateTopicError"))
    } finally {
      setPollBusy(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!formData.title.trim()) {
      setError(t("titleRequiredError"))
      return
    }
    if (formData.title.trim().length < 5) {
      setError(t("titleMinError"))
      return
    }
    if (plainTextLength === 0) {
      setError(t("contentRequiredError"))
      return
    }
    if (plainTextLength < 20) {
      setError(t("contentMinError"))
      return
    }

    let pollPayload: unknown = undefined

    if (!existingPoll && showAddPoll && pollQuestion.trim()) {
      const validOptions = pollOptions.map((o) => o.trim()).filter((o) => o.length > 0)
      if (validOptions.length < 2) {
        setError(t("pollMinOptionsError"))
        return
      }
      let endsAtIso: string | undefined
      if (pollEndsAt.trim()) {
        const parsedDate = new Date(pollEndsAt)
        if (Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() <= Date.now()) {
          setError(t("pollEndsAtFutureError"))
          return
        }
        endsAtIso = parsedDate.toISOString()
      }
      pollPayload = {
        question: pollQuestion.trim(),
        options: validOptions,
        multiple: pollMultiple,
        ...(endsAtIso ? { endsAt: endsAtIso } : {}),
      }
    } else if (existingPoll) {
      const initialEndsAtInput = toDatetimeLocalValue(existingPoll.endsAt)
      if (existingEndsAt !== initialEndsAtInput) {
        if (!existingEndsAt.trim()) {
          pollPayload = { endsAt: null }
        } else {
          const parsedDate = new Date(existingEndsAt)
          if (Number.isNaN(parsedDate.getTime())) {
            setError(t("pollEndsAtInvalidError"))
            return
          }
          pollPayload = { endsAt: parsedDate.toISOString() }
        }
      }
    }

    setIsSubmitting(true)

    try {
      const response = await fetch(`/api/forum/posts/${postId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          pollPayload !== undefined ? { ...formData, poll: pollPayload } : formData
        ),
      })

      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.error || t("updateTopicError"))
      }

      router.push(`/forum/${postId}`)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : t("updateTopicError"))
      setIsSubmitting(false)
    }
  }

  const inputStyle = {
    backgroundColor: "var(--form-input-bg, var(--global-bg))",
    border: "1px solid var(--form-input-border, var(--border-color))",
    color: "var(--form-input-text, var(--text-primary))",
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {error && (
        <div
          className="px-4 py-3 font-montserrat text-sm flex items-center gap-2.5"
          style={{
            backgroundColor: "color-mix(in srgb, var(--error-color) 12%, transparent)",
            border: "1px solid var(--error-color)",
            color: "var(--error-color)",
          }}
        >
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div>
        <label
          htmlFor="edit-category"
          className="block font-montserrat text-[12px] font-bold uppercase tracking-[0.1em] mb-2"
          style={{ color: "var(--text-primary)" }}
        >
          {t("categoryLabel")}
        </label>
        <select
          id="edit-category"
          value={formData.categoryId}
          onChange={(e) => setFormData({ ...formData, categoryId: e.target.value })}
          className="w-full px-4 py-3 font-montserrat text-[15px] focus:outline-none"
          style={inputStyle}
          disabled={isSubmitting}
        >
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label
          htmlFor="edit-title"
          className="block font-montserrat text-[12px] font-bold uppercase tracking-[0.1em] mb-2"
          style={{ color: "var(--text-primary)" }}
        >
          {t("topicTitleLabel")}
        </label>
        <input
          id="edit-title"
          type="text"
          value={formData.title}
          onChange={(e) => setFormData({ ...formData, title: e.target.value })}
          placeholder={t("topicTitlePlaceholder")}
          className="w-full px-4 py-3 font-montserrat text-[15px] focus:outline-none"
          style={inputStyle}
          disabled={isSubmitting}
          maxLength={200}
        />
        <p
          className="mt-1.5 text-xs font-montserrat text-right tabular-nums"
          style={{ color: "var(--text-muted)" }}
        >
          {formData.title.length}/200
        </p>
      </div>

      <div>
        <label
          className="block font-montserrat text-[12px] font-bold uppercase tracking-[0.1em] mb-2"
          style={{ color: "var(--text-primary)" }}
        >
          {t("contentLabel")}
        </label>
        <ForumRichTextEditor
          content={formData.content}
          onChange={(html) => setFormData((prev) => ({ ...prev, content: html }))}
          placeholder={t("contentPlaceholder")}
          disabled={isSubmitting}
        />
        <div className="mt-1.5 flex items-center justify-between font-montserrat text-xs tabular-nums">
          <span style={{ color: "var(--text-muted)" }}>{t("min20Chars")}</span>
          <span
            style={{
              color:
                plainTextLength >= 20 ? "var(--success-color)" : "var(--text-muted)",
            }}
          >
            {t("charactersCount", { count: plainTextLength })}
          </span>
        </div>
      </div>

      {/* Poll section: either manage existing poll or attach a new one */}
      {existingPoll ? (
        <div className="p-4 space-y-4" style={{ border: "1px solid var(--border-color)" }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4" style={{ color: "var(--brand-color)" }} />
              <span
                className="font-montserrat text-[12px] font-bold uppercase tracking-[0.1em]"
                style={{ color: "var(--text-primary)" }}
              >
                {t("communityPoll")}
              </span>
              <span
                className="font-montserrat text-xs tabular-nums"
                style={{ color: "var(--text-muted)" }}
              >
                · {totalVotes === 1 ? t("voteSingular", { count: totalVotes }) : t("votePlural", { count: totalVotes })}
                {isPollClosed ? ` · ${t("pollEnded")}` : ""}
              </span>
            </div>
          </div>

          <p className="font-montserrat text-[15px] font-bold" style={{ color: "var(--text-primary)" }}>
            {existingPoll.question}
          </p>

          <div className="space-y-1.5">
            {existingPoll.options.map((opt) => {
              const pct = totalVotes > 0 ? Math.round((opt.votes / totalVotes) * 100) : 0
              return (
                <div
                  key={opt.id}
                  className="px-3 py-2 flex items-center justify-between gap-3 font-montserrat text-[13px]"
                  style={{
                    border: "1px solid var(--border-color)",
                    backgroundColor: "var(--global-bg)",
                  }}
                >
                  <span style={{ color: "var(--text-primary)" }}>{opt.text}</span>
                  <span className="text-xs tabular-nums" style={{ color: "var(--text-muted)" }}>
                    {opt.votes} ({pct}%)
                  </span>
                </div>
              )
            })}
          </div>

          <div>
            <label
              htmlFor="edit-poll-ends-at"
              className="flex items-center gap-1.5 font-montserrat text-[12px] font-semibold mb-1.5"
              style={{ color: "var(--text-primary)" }}
            >
              <CalendarClock className="w-3.5 h-3.5" style={{ color: "var(--brand-color)" }} />
              {t("pollClosingDateLabel")}
              <span className="font-normal" style={{ color: "var(--text-muted)" }}>
                ({t("optional")})
              </span>
            </label>
            <div className="flex items-center gap-2">
              <input
                id="edit-poll-ends-at"
                type="datetime-local"
                value={existingEndsAt}
                onChange={(e) => setExistingEndsAt(e.target.value)}
                className="flex-1 px-3 py-2 font-montserrat text-[13px] focus:outline-none"
                style={inputStyle}
                disabled={isSubmitting || pollBusy}
              />
              {existingEndsAt && (
                <button
                  type="button"
                  onClick={() => setExistingEndsAt("")}
                  disabled={isSubmitting || pollBusy}
                  className="p-2 transition-opacity hover:opacity-75 cursor-pointer"
                  style={{ color: "var(--text-muted)" }}
                  aria-label={t("clearClosingDate")}
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div
            className="pt-3 flex flex-wrap items-center justify-between gap-3"
            style={{ borderTop: "1px solid var(--border-color)" }}
          >
            <div className="flex flex-wrap items-center gap-3">
              {isPollClosed ? (
                <button
                  type="button"
                  onClick={() => handleQuickPollAction({ reopen: true })}
                  disabled={isSubmitting || pollBusy}
                  className="inline-flex items-center gap-1.5 font-montserrat text-xs font-semibold hover:opacity-75 transition-opacity cursor-pointer disabled:opacity-50"
                  style={{ color: "var(--brand-color)" }}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {t("reopenPoll")}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleQuickPollAction({ closeNow: true })}
                  disabled={isSubmitting || pollBusy}
                  className="inline-flex items-center gap-1.5 font-montserrat text-xs font-semibold hover:opacity-75 transition-opacity cursor-pointer disabled:opacity-50"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <Lock className="w-3.5 h-3.5" />
                  {t("closePollNow")}
                </button>
              )}
            </div>

            {canDeleteExistingPoll && (
              !confirmDeletePoll ? (
                <button
                  type="button"
                  onClick={() => setConfirmDeletePoll(true)}
                  disabled={isSubmitting || pollBusy}
                  className="inline-flex items-center gap-1.5 font-montserrat text-xs font-semibold hover:opacity-75 transition-opacity cursor-pointer disabled:opacity-50"
                  style={{ color: "var(--error-color)" }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t("deletePoll")}
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="font-montserrat text-xs" style={{ color: "var(--error-color)" }}>
                    {t("confirmDeletePoll")}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleQuickPollAction(null)}
                    disabled={isSubmitting || pollBusy}
                    className="px-2.5 py-1 font-montserrat text-xs font-semibold cursor-pointer disabled:opacity-50"
                    style={{
                      backgroundColor: "var(--error-color)",
                      color: "#fff",
                    }}
                  >
                    {t("confirm")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeletePoll(false)}
                    disabled={isSubmitting || pollBusy}
                    className="px-2 py-1 font-montserrat text-xs cursor-pointer"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {t("cancel")}
                  </button>
                </div>
              )
            )}
          </div>
        </div>
      ) : (
        <div style={{ border: "1px solid var(--border-color)" }}>
          <button
            type="button"
            onClick={() => setShowAddPoll(!showAddPoll)}
            disabled={isSubmitting}
            className="w-full px-4 py-3 flex items-center justify-between font-montserrat text-[13px] font-semibold transition-colors cursor-pointer"
            style={{
              color: "var(--text-primary)",
              backgroundColor: showAddPoll
                ? "color-mix(in srgb, var(--brand-color) 8%, transparent)"
                : "transparent",
            }}
          >
            <span className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4" style={{ color: "var(--brand-color)" }} />
              {t("addPoll")}
              <span className="text-xs font-normal" style={{ color: "var(--text-muted)" }}>
                ({t("optional")})
              </span>
            </span>
            <ChevronDown
              className="w-4 h-4 transition-transform"
              style={{
                color: "var(--text-muted)",
                transform: showAddPoll ? "rotate(180deg)" : "rotate(0deg)",
              }}
            />
          </button>

          {showAddPoll && (
            <div
              className="p-4 space-y-4"
              style={{ borderTop: "1px solid var(--border-color)" }}
            >
              <div>
                <label
                  htmlFor="edit-new-poll-question"
                  className="block font-montserrat text-[13px] font-semibold mb-2"
                  style={{ color: "var(--text-primary)" }}
                >
                  {t("pollQuestionLabel")}
                </label>
                <input
                  id="edit-new-poll-question"
                  type="text"
                  value={pollQuestion}
                  onChange={(e) => setPollQuestion(e.target.value)}
                  placeholder={t("pollQuestionPlaceholder")}
                  className="w-full px-4 py-2.5 font-montserrat text-[14px] focus:outline-none"
                  style={inputStyle}
                  disabled={isSubmitting}
                  maxLength={200}
                />
              </div>

              <div>
                <label
                  className="block font-montserrat text-[13px] font-semibold mb-2"
                  style={{ color: "var(--text-primary)" }}
                >
                  {t("pollOptionsLabel")}
                </label>
                <div className="space-y-2">
                  {pollOptions.map((option, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={option}
                        onChange={(e) => updatePollOption(index, e.target.value)}
                        placeholder={t("pollOptionPlaceholder", { number: index + 1 })}
                        className="flex-1 px-4 py-2.5 font-montserrat text-[14px] focus:outline-none"
                        style={inputStyle}
                        disabled={isSubmitting}
                        maxLength={100}
                      />
                      {pollOptions.length > 2 && (
                        <button
                          type="button"
                          onClick={() => removePollOption(index)}
                          disabled={isSubmitting}
                          className="p-2 transition-opacity hover:opacity-75 cursor-pointer"
                          style={{ color: "var(--text-muted)" }}
                          aria-label={t("removeOptionAria", { number: index + 1 })}
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {pollOptions.length < 6 && (
                  <button
                    type="button"
                    onClick={addPollOption}
                    disabled={isSubmitting}
                    className="mt-2.5 inline-flex items-center gap-1.5 font-montserrat text-[13px] font-semibold hover:opacity-75 transition-opacity cursor-pointer"
                    style={{ color: "var(--brand-color)" }}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {t("addOption")}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <label
                  className="flex items-center gap-2 font-montserrat text-[13px] cursor-pointer self-end pb-2.5"
                  style={{ color: "var(--text-primary)" }}
                >
                  <input
                    type="checkbox"
                    checked={pollMultiple}
                    onChange={(e) => setPollMultiple(e.target.checked)}
                    disabled={isSubmitting}
                    className="w-4 h-4"
                    style={{ accentColor: "var(--brand-color)" }}
                  />
                  {t("allowMultipleAnswers")}
                </label>

                <div>
                  <label
                    htmlFor="edit-new-poll-ends-at"
                    className="flex items-center gap-1.5 font-montserrat text-[12px] font-semibold mb-1.5"
                    style={{ color: "var(--text-primary)" }}
                  >
                    <CalendarClock className="w-3.5 h-3.5" style={{ color: "var(--brand-color)" }} />
                    {t("pollClosingDateLabel")}
                    <span className="font-normal" style={{ color: "var(--text-muted)" }}>
                      ({t("optional")})
                    </span>
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="edit-new-poll-ends-at"
                      type="datetime-local"
                      value={pollEndsAt}
                      onChange={(e) => setPollEndsAt(e.target.value)}
                      className="flex-1 px-3 py-2 font-montserrat text-[13px] focus:outline-none"
                      style={inputStyle}
                      disabled={isSubmitting}
                    />
                    {pollEndsAt && (
                      <button
                        type="button"
                        onClick={() => setPollEndsAt("")}
                        disabled={isSubmitting}
                        className="p-2 transition-opacity hover:opacity-75 cursor-pointer"
                        style={{ color: "var(--text-muted)" }}
                        aria-label={t("clearClosingDate")}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  <p className="mt-1 font-montserrat text-[11px]" style={{ color: "var(--text-muted)" }}>
                    {t("pollClosingDateHint")}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <div
        className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-5"
        style={{ borderTop: "1px solid var(--border-color)" }}
      >
        <button
          type="button"
          onClick={() => router.back()}
          className="btn-secondary inline-flex items-center justify-center gap-2 cursor-pointer"
          disabled={isSubmitting || pollBusy}
        >
          <ArrowLeft className="w-4 h-4" />
          {t("cancel")}
        </button>
        <button
          type="submit"
          disabled={isSubmitting || pollBusy}
          className="btn-primary inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              {t("saving")}
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              {t("saveChanges")}
            </>
          )}
        </button>
      </div>
    </form>
  )
}

