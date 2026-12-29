"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import {
  AlertCircle,
  AlignLeft,
  ArrowLeft,
  BarChart3,
  CalendarClock,
  ChevronDown,
  Folder,
  Info,
  Loader2,
  Plus,
  Send,
  Type,
  X,
} from "lucide-react"
import { ForumRichTextEditor } from "@/components/forum/forum-rich-text-editor"
import { UserBadgeStrip } from "@/components/user-badge-strip"
import { useTranslations } from "@/components/locale-provider"
import { stripForumHtmlToText } from "@/lib/forum-rich-text"
import type { CommunityAuthor } from "@/lib/user-badges"

interface Category {
  id: string
  slug: string
  name: string
  description: string | null
}

interface NewTopicFormProps {
  categories: Category[]
  userName: string
  author?: CommunityAuthor | null
}

export function NewTopicForm({ categories, userName, author }: NewTopicFormProps) {
  const router = useRouter()
  const t = useTranslations("forum")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [formData, setFormData] = useState({
    title: "",
    content: "",
    categoryId: categories[0]?.id || "",
  })
  const [showPoll, setShowPoll] = useState(false)
  const [pollQuestion, setPollQuestion] = useState("")
  const [pollOptions, setPollOptions] = useState<string[]>(["", ""])
  const [pollMultiple, setPollMultiple] = useState(false)
  const [pollEndsAt, setPollEndsAt] = useState("")

  const displayName = author?.name || userName || t("memberFallback")
  const plainTextLength = stripForumHtmlToText(formData.content).length

  const updatePollOption = (index: number, value: string) => {
    setPollOptions((prev) => prev.map((opt, i) => (i === index ? value : opt)))
  }

  const addPollOption = () => {
    setPollOptions((prev) => (prev.length < 6 ? [...prev, ""] : prev))
  }

  const removePollOption = (index: number) => {
    setPollOptions((prev) => (prev.length > 2 ? prev.filter((_, i) => i !== index) : prev))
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
    if (!formData.categoryId) {
      setError(t("categoryRequiredError"))
      return
    }

    let poll:
      | { question: string; options: string[]; multiple: boolean; endsAt?: string }
      | undefined
    if (showPoll && pollQuestion.trim()) {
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
      poll = {
        question: pollQuestion.trim(),
        options: validOptions,
        multiple: pollMultiple,
        ...(endsAtIso ? { endsAt: endsAtIso } : {}),
      }
    }

    setIsSubmitting(true)
    try {
      const response = await fetch("/api/forum/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(poll ? { ...formData, poll } : formData),
      })
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.error || t("createTopicError"))
      }
      const post = await response.json()
      router.push(`/forum/${post.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : t("createTopicError"))
      setIsSubmitting(false)
    }
  }

  const selectedCategory = categories.find((c) => c.id === formData.categoryId)

  const inputStyle = {
    backgroundColor: "var(--form-input-bg, var(--global-bg))",
    border: "1px solid var(--form-input-border, var(--border-color))",
    color: "var(--form-input-text, var(--text-primary))",
  }

  return (
    <form onSubmit={handleSubmit}>
      {/* User Info Header — avatar-free badge identity */}
      <div className="p-5 md:p-6" style={{ borderBottom: "1px solid var(--border-color)" }}>
        <p
          className="font-montserrat text-[11px] font-semibold uppercase tracking-[0.12em] mb-1.5"
          style={{ color: "var(--text-muted)" }}
        >
          {t("postingAs")}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="font-montserrat text-[15px] font-bold"
            style={{
              color: author?.isPerformer ? "var(--brand-color)" : "var(--text-primary)",
            }}
          >
            {displayName}
          </span>
          {author && (
            <UserBadgeStrip
              badges={author.badges}
              size="sm"
              interactive={false}
              showLeadingDot={true}
            />
          )}
        </div>
      </div>

      {/* Form Content */}
      <div className="p-5 md:p-6 space-y-6">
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

        {/* Category */}
        <div>
          <label
            className="flex items-center gap-2 font-montserrat text-[12px] font-bold uppercase tracking-[0.1em] mb-3"
            style={{ color: "var(--text-primary)" }}
          >
            <Folder className="w-4 h-4" style={{ color: "var(--brand-color)" }} />
            {t("categoryLabel")}
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {categories.map((category) => {
              const isSelected = formData.categoryId === category.id
              return (
                <button
                  key={category.id}
                  type="button"
                  onClick={() => setFormData({ ...formData, categoryId: category.id })}
                  disabled={isSubmitting}
                  className="px-3.5 py-2.5 text-left transition-colors cursor-pointer"
                  style={{
                    border: isSelected
                      ? "1px solid var(--brand-color)"
                      : "1px solid var(--border-color)",
                    backgroundColor: isSelected
                      ? "color-mix(in srgb, var(--brand-color) 10%, transparent)"
                      : "var(--global-bg)",
                  }}
                >
                  <span
                    className="font-montserrat text-[13px] font-semibold"
                    style={{
                      color: isSelected ? "var(--brand-color)" : "var(--text-primary)",
                    }}
                  >
                    {category.name}
                  </span>
                </button>
              )
            })}
          </div>
          {selectedCategory?.description && (
            <p
              className="mt-2.5 text-xs font-montserrat flex items-start gap-2"
              style={{ color: "var(--text-muted)" }}
            >
              <Info className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
              <span>{selectedCategory.description}</span>
            </p>
          )}
        </div>

        {/* Title */}
        <div>
          <label
            htmlFor="topic-title"
            className="flex items-center gap-2 font-montserrat text-[12px] font-bold uppercase tracking-[0.1em] mb-2.5"
            style={{ color: "var(--text-primary)" }}
          >
            <Type className="w-4 h-4" style={{ color: "var(--brand-color)" }} />
            {t("topicTitleLabel")}
          </label>
          <input
            id="topic-title"
            type="text"
            value={formData.title}
            onChange={(e) => setFormData({ ...formData, title: e.target.value })}
            placeholder={t("topicTitlePlaceholder")}
            className="w-full px-4 py-3 font-montserrat text-[15px] focus:outline-none transition-colors"
            style={inputStyle}
            disabled={isSubmitting}
            maxLength={200}
          />
          <div className="mt-1.5 flex items-center justify-between font-montserrat text-xs tabular-nums">
            <span style={{ color: "var(--text-muted)" }}>{t("min5Chars")}</span>
            <span
              style={{
                color: formData.title.length > 180 ? "var(--warning-color)" : "var(--text-muted)",
              }}
            >
              {formData.title.length}/200
            </span>
          </div>
        </div>

        {/* Content — Full Rich Text Editor */}
        <div>
          <label
            className="flex items-center gap-2 font-montserrat text-[12px] font-bold uppercase tracking-[0.1em] mb-2.5"
            style={{ color: "var(--text-primary)" }}
          >
            <AlignLeft className="w-4 h-4" style={{ color: "var(--brand-color)" }} />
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

        {/* Poll (optional) */}
        <div style={{ border: "1px solid var(--border-color)" }}>
          <button
            type="button"
            onClick={() => setShowPoll(!showPoll)}
            disabled={isSubmitting}
            className="w-full px-4 py-3 flex items-center justify-between font-montserrat text-[13px] font-semibold transition-colors cursor-pointer"
            style={{
              color: "var(--text-primary)",
              backgroundColor: showPoll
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
                transform: showPoll ? "rotate(180deg)" : "rotate(0deg)",
              }}
            />
          </button>

          {showPoll && (
            <div
              className="p-4 space-y-4"
              style={{ borderTop: "1px solid var(--border-color)" }}
            >
              <div>
                <label
                  htmlFor="poll-question"
                  className="block font-montserrat text-[13px] font-semibold mb-2"
                  style={{ color: "var(--text-primary)" }}
                >
                  {t("pollQuestionLabel")}
                </label>
                <input
                  id="poll-question"
                  type="text"
                  value={pollQuestion}
                  onChange={(e) => setPollQuestion(e.target.value)}
                  placeholder={t("pollQuestionPlaceholder")}
                  className="w-full px-4 py-2.5 font-montserrat text-[14px] focus:outline-none transition-colors"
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
                        className="flex-1 px-4 py-2.5 font-montserrat text-[14px] focus:outline-none transition-colors"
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
                    htmlFor="poll-ends-at"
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
                      id="poll-ends-at"
                      type="datetime-local"
                      value={pollEndsAt}
                      onChange={(e) => setPollEndsAt(e.target.value)}
                      className="flex-1 px-3 py-2 font-montserrat text-[13px] focus:outline-none transition-colors"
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
      </div>

      {/* Footer Actions */}
      <div
        className="p-5 md:p-6"
        style={{
          borderTop: "1px solid var(--border-color)",
          backgroundColor: "var(--global-bg)",
        }}
      >
        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="btn-secondary inline-flex items-center justify-center gap-2 cursor-pointer"
            disabled={isSubmitting}
          >
            <ArrowLeft className="w-4 h-4" />
            {t("cancel")}
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="btn-primary disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {t("publishing")}
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                {t("publishTopic")}
              </>
            )}
          </button>
        </div>
      </div>
    </form>
  )
}

