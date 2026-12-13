"use client"

import React, { useEffect, useState } from "react"
import { ForumRichContent } from "@/components/forum/forum-rich-content"
import { UgcTranslateButton } from "@/components/i18n/ugc-translate-button"
import { useLocale } from "@/components/locale-provider"

interface TranslatableForumPostProps {
  postId: string
  title: string
  content: string
  kickerSlot: React.ReactNode
  metaActionsSlot: React.ReactNode
}

/**
 * Client wrapper for a forum topic article that enables on-demand translation
 * of both the topic title and rich-text body backed by the persistent PostgreSQL cache.
 */
export function TranslatableForumPost({
  postId,
  title,
  content,
  kickerSlot,
  metaActionsSlot,
}: TranslatableForumPostProps) {
  const { locale } = useLocale()
  const [translated, setTranslated] = useState<{
    title?: string
    content?: string
    showingOriginal: boolean
  } | null>(null)

  useEffect(() => {
    setTranslated(null)
  }, [locale, postId])

  const displayTitle =
    translated && !translated.showingOriginal && translated.title
      ? translated.title
      : title
  const displayContent =
    translated && !translated.showingOriginal && translated.content
      ? translated.content
      : content

  return (
    <article
      style={{
        backgroundColor: "var(--surface-bg)",
        border: "1px solid var(--border-color)",
      }}
    >
      {/* Topic Header */}
      <div
        className="p-5 md:p-7"
        style={{ borderBottom: "1px solid var(--border-color)" }}
      >
        {kickerSlot}

        {/* Title */}
        <h1
          className="font-montserrat text-[20px] md:text-[26px] font-bold leading-snug mb-4"
          style={{ color: "var(--text-primary)" }}
        >
          {displayTitle}
        </h1>

        {metaActionsSlot}
      </div>

      {/* Topic Body */}
      <div className="p-5 md:p-7">
        <ForumRichContent content={displayContent} />

        <div
          className="mt-5 pt-4 flex items-center justify-end"
          style={{ borderTop: "1px solid var(--border-color)" }}
        >
          <UgcTranslateButton
            entityType="FORUM_POST"
            entityId={postId}
            fields={["title", "content"]}
            isTranslated={Boolean(translated)}
            showingOriginal={Boolean(translated?.showingOriginal)}
            onTranslated={(fields) =>
              setTranslated({
                title: fields.title,
                content: fields.content,
                showingOriginal: false,
              })
            }
            onToggleOriginal={() =>
              setTranslated((prev) =>
                prev ? { ...prev, showingOriginal: !prev.showingOriginal } : null
              )
            }
          />
        </div>
      </div>
    </article>
  )
}
