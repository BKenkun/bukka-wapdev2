"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { AlertCircle, ArrowLeft, Loader2, Save } from "lucide-react"
import { ForumRichTextEditor } from "@/components/forum/forum-rich-text-editor"
import {
  plainTextToEditorHtml,
  stripForumHtmlToText,
} from "@/lib/forum-rich-text"

interface Category {
  id: string
  slug: string
  name: string
}

interface EditPostFormProps {
  postId: string
  initialTitle: string
  initialContent: string
  initialCategoryId: string
  categories: Category[]
}

export function EditPostForm({
  postId,
  initialTitle,
  initialContent,
  initialCategoryId,
  categories,
}: EditPostFormProps) {
  const router = useRouter()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [formData, setFormData] = useState({
    title: initialTitle,
    content: plainTextToEditorHtml(initialContent),
    categoryId: initialCategoryId,
  })

  const plainTextLength = stripForumHtmlToText(formData.content).length

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!formData.title.trim()) {
      setError("Title is required")
      return
    }
    if (formData.title.trim().length < 5) {
      setError("Title must be at least 5 characters")
      return
    }
    if (plainTextLength === 0) {
      setError("Content is required")
      return
    }
    if (plainTextLength < 20) {
      setError("Content must be at least 20 characters")
      return
    }

    setIsSubmitting(true)

    try {
      const response = await fetch(`/api/forum/posts/${postId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      })

      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.error || "Error updating topic")
      }

      router.push(`/forum/${postId}`)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error updating topic")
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
          Category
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
          Topic Title
        </label>
        <input
          id="edit-title"
          type="text"
          value={formData.title}
          onChange={(e) => setFormData({ ...formData, title: e.target.value })}
          placeholder="Write a descriptive title..."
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
          Content
        </label>
        <ForumRichTextEditor
          content={formData.content}
          onChange={(html) => setFormData((prev) => ({ ...prev, content: html }))}
          placeholder="Write your topic content..."
          disabled={isSubmitting}
        />
        <div className="mt-1.5 flex items-center justify-between font-montserrat text-xs tabular-nums">
          <span style={{ color: "var(--text-muted)" }}>Minimum 20 characters</span>
          <span
            style={{
              color:
                plainTextLength >= 20 ? "var(--success-color)" : "var(--text-muted)",
            }}
          >
            {plainTextLength} characters
          </span>
        </div>
      </div>

      <div
        className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-5"
        style={{ borderTop: "1px solid var(--border-color)" }}
      >
        <button
          type="button"
          onClick={() => router.back()}
          className="btn-secondary inline-flex items-center justify-center gap-2 cursor-pointer"
          disabled={isSubmitting}
        >
          <ArrowLeft className="w-4 h-4" />
          Cancel
        </button>
        <button
          type="submit"
          disabled={isSubmitting}
          className="btn-primary inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Saving...
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              Save Changes
            </>
          )}
        </button>
      </div>
    </form>
  )
}
