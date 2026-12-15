"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"
import { useTranslations } from "@/components/locale-provider"

export function BlogNewsletterForm() {
  const t = useTranslations("news")
  const [email, setEmail] = useState("")
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle")
  const [message, setMessage] = useState("")

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setStatus("loading")
    setMessage("")
    try {
      const response = await fetch("/api/newsletter/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, source: "blog" }),
      })
      const data = await response.json()
      if (!response.ok) {
        setStatus("error")
        setMessage(data.error || t("subscribeError"))
        return
      }
      setStatus("success")
      setMessage(data.message || t("subscribedSuccess"))
      setEmail("")
    } catch {
      setStatus("error")
      setMessage(t("subscribeError"))
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <input
        type="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder={t("newsletterEmailPlaceholder")}
        disabled={status === "loading"}
        className="w-full border-0 font-['Montserrat'] text-base px-4 py-2 mb-3"
        style={{
          backgroundColor: "var(--form-input-bg, #ffffff)",
          color: "var(--form-input-text, #111111)",
        }}
      />
      <button type="submit" disabled={status === "loading"} className="w-full btn-primary disabled:opacity-50">
        {status === "loading" ? (
          <span className="flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> {t("subscribing")}
          </span>
        ) : (
          t("subscribe")
        )}
      </button>
      {message && (
        <p
          className="mt-2 text-xs font-medium font-['Montserrat']"
          style={{ color: status === "success" ? "var(--success-color, #22c55e)" : "var(--error-color, #ef4444)" }}
        >
          {message}
        </p>
      )}
    </form>
  )
}
