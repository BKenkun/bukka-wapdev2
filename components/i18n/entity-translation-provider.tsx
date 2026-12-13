"use client"

import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from "react"
import { Languages, Loader2 } from "lucide-react"
import { useLocale, useTranslations } from "@/components/locale-provider"
import { ForumRichContent } from "@/components/forum/forum-rich-content"
import { DEFAULT_LOCALE } from "@/lib/i18n/config"
import type { TranslatableEntityType } from "@/lib/i18n/content-types"

interface EntityTranslationContextValue {
  fields: Record<string, string>
  originalFields: Record<string, string>
  isTranslated: boolean
  showingOriginal: boolean
  isTranslating: boolean
  toggleOriginal: () => void
}

const EntityTranslationContext = createContext<EntityTranslationContextValue | null>(null)

interface EntityTranslationProviderProps {
  entityType: TranslatableEntityType
  entityId: string
  originalFields: Record<string, string>
  cachedFields: Record<string, string>
  missingFields: string[]
  autoTranslate?: boolean
  children: React.ReactNode
}

/**
 * Coordinates SSR-cached translations and single-request client background hydration
 * for multi-field editorial entities (Video, Performer, News Article, Product).
 */
export function EntityTranslationProvider({
  entityType,
  entityId,
  originalFields,
  cachedFields,
  missingFields,
  autoTranslate = true,
  children,
}: EntityTranslationProviderProps) {
  const { locale } = useLocale()
  const missingFieldsKey = missingFields.join(",")
  const cachedFieldsKey = useMemo(() => JSON.stringify(cachedFields), [cachedFields])

  const [translatedFields, setTranslatedFields] = useState<Record<string, string>>(() => ({
    ...originalFields,
    ...cachedFields,
  }))
  const [hasTranslation, setHasTranslation] = useState<boolean>(
    () =>
      locale !== DEFAULT_LOCALE &&
      Object.keys(cachedFields).some(
        (key) => Boolean(cachedFields[key]) && cachedFields[key] !== originalFields[key]
      )
  )
  const [showingOriginal, setShowingOriginal] = useState(false)
  const [isTranslating, setIsTranslating] = useState(false)
  const attemptedKeyRef = useRef<string | null>(null)

  useEffect(() => {
    setTranslatedFields({ ...originalFields, ...cachedFields })
    setHasTranslation(
      locale !== DEFAULT_LOCALE &&
        Object.keys(cachedFields).some(
          (key) => Boolean(cachedFields[key]) && cachedFields[key] !== originalFields[key]
        )
    )
    setShowingOriginal(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entityId, locale, cachedFieldsKey])

  useEffect(() => {
    if (!autoTranslate) return
    if (locale === DEFAULT_LOCALE) return
    if (!missingFieldsKey) return

    const fieldsToFetch = missingFieldsKey.split(",").filter(Boolean)
    if (fieldsToFetch.length === 0) return

    const attemptKey = `${entityType}:${entityId}:${locale}:${missingFieldsKey}`
    if (attemptedKeyRef.current === attemptKey) return
    attemptedKeyRef.current = attemptKey

    let cancelled = false
    setIsTranslating(true)

    fetch("/api/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        entityType,
        entityId,
        targetLocale: locale,
        fields: fieldsToFetch,
      }),
    })
      .then(async (res) => {
        if (!res.ok) return null
        return (await res.json()) as { fields?: Record<string, string> }
      })
      .then((data) => {
        if (cancelled || !data?.fields) return
        setTranslatedFields((prev) => ({
          ...prev,
          ...data.fields,
        }))
        setHasTranslation(true)
      })
      .catch(() => {
        // Silently keep original text if provider is unconfigured or offline
      })
      .finally(() => {
        if (!cancelled) {
          setIsTranslating(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [autoTranslate, entityType, entityId, locale, missingFieldsKey])

  const value = useMemo<EntityTranslationContextValue>(
    () => ({
      fields: showingOriginal ? originalFields : translatedFields,
      originalFields,
      isTranslated: hasTranslation,
      showingOriginal,
      isTranslating,
      toggleOriginal: () => setShowingOriginal((prev) => !prev),
    }),
    [showingOriginal, originalFields, translatedFields, hasTranslation, isTranslating]
  )

  return (
    <EntityTranslationContext.Provider value={value}>
      {children}
    </EntityTranslationContext.Provider>
  )
}

export function useEntityTranslation() {
  return useContext(EntityTranslationContext)
}

export function TranslatedText({
  field,
  fallback,
  as: Tag = "span",
  className,
  style,
}: {
  field: string
  fallback: string
  as?: "span" | "p" | "h1" | "h2" | "div"
  className?: string
  style?: React.CSSProperties
}) {
  const ctx = useEntityTranslation()
  const text = ctx?.fields[field] ?? fallback
  return (
    <Tag className={className} style={style}>
      {text}
    </Tag>
  )
}

export function TranslatedHtml({
  field,
  fallback,
  className,
  style,
}: {
  field: string
  fallback: string
  className?: string
  style?: React.CSSProperties
}) {
  const ctx = useEntityTranslation()
  const showingTranslated = Boolean(ctx?.isTranslated && !ctx?.showingOriginal && ctx?.fields[field])

  if (showingTranslated && ctx) {
    return (
      <div className={className} style={style}>
        <ForumRichContent content={ctx.fields[field]} />
      </div>
    )
  }

  return (
    <div
      className={className}
      style={style}
      dangerouslySetInnerHTML={{ __html: fallback }}
    />
  )
}

export function TranslationStatusToggle({ className = "" }: { className?: string }) {
  const ctx = useEntityTranslation()
  const t = useTranslations("translation")

  if (!ctx) return null
  if (!ctx.isTranslated && !ctx.isTranslating) return null

  return (
    <div
      className={`inline-flex items-center gap-2 text-xs font-medium ${className}`}
      style={{ color: "var(--text-muted)" }}
    >
      {ctx.isTranslating ? (
        <span className="inline-flex items-center gap-1.5">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>{t("translating")}</span>
        </span>
      ) : (
        <>
          <span className="inline-flex items-center gap-1">
            <Languages className="w-3.5 h-3.5" />
            <span>{t("translatedLabel")}</span>
          </span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={ctx.toggleOriginal}
            className="hover:underline cursor-pointer bg-transparent border-none p-0 text-xs font-medium"
            style={{ color: "var(--link-color, var(--brand-color))" }}
          >
            {ctx.showingOriginal ? t("showTranslation") : t("showOriginal")}
          </button>
        </>
      )}
    </div>
  )
}
