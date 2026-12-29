import type React from "react"
import Image from "next/image"
import Link from "next/link"
import { cookies } from "next/headers"
import { notFound } from "next/navigation"
import { Heart, MessageCircle, ArrowLeft } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { auth } from "@/auth"
import { NewsShareButton } from "./news-share-button"
import { getRequestLocale, getTranslations } from "@/lib/i18n/server"
import { formatLocaleDate, formatLocaleNumber } from "@/lib/i18n/format"
import {
  getEditorialPollBySource,
  getPollPublicState,
  verifyAnonVoterToken,
} from "@/lib/editorial-polls"
import { EditorialPollWidget } from "@/components/editorial-poll-widget"
import {
  getCachedTranslations,
  getCachedTranslationsBatch,
  pickBatchTranslation,
} from "@/lib/i18n/content-translation"
import {
  EntityTranslationProvider,
  TranslatedHtml,
  TranslatedText,
  TranslationStatusToggle,
} from "@/components/i18n/entity-translation-provider"

interface BlogDetailPageProps {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: BlogDetailPageProps) {
  const [{ slug }, locale] = await Promise.all([params, getRequestLocale()])
  const post = await prisma.blogPost.findUnique({
    where: { slug },
    select: { id: true, title: true, excerpt: true, featuredImage: true },
  })

  if (!post) {
    const tNews = await getTranslations("news", locale)
    return { title: tNews("newsNotFound") }
  }

  const cached = await getCachedTranslations("BLOG_POST", post.id, locale, {
    title: post.title,
    excerpt: post.excerpt,
  })
  const title = cached.fields.title || post.title
  const description = cached.fields.excerpt || post.excerpt || undefined

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: post.featuredImage ? [post.featuredImage] : undefined,
    },
  }
}

export default async function BlogDetailPage({ params }: BlogDetailPageProps) {
  const [{ slug }, locale] = await Promise.all([params, getRequestLocale()])
  const [tNews, tCommon] = await Promise.all([
    getTranslations("news", locale),
    getTranslations("common", locale),
  ])

  const post = await prisma.blogPost.findUnique({
    where: { slug, status: "PUBLISHED" },
    include: {
      BlogCategory: { select: { id: true, slug: true, name: true } },
    },
  })

  if (!post) {
    notFound()
  }

  // Increment view count, fetch related posts, poll, auth/cookie, and cached translations in parallel
  const [, relatedPosts, cachedPost, postPoll, session, cookieStore] = await Promise.all([
    prisma.blogPost.update({
      where: { id: post.id },
      data: { viewCount: { increment: 1 } },
    }),
    prisma.blogPost.findMany({
      where: {
        status: "PUBLISHED",
        id: { not: post.id },
        ...(post.categoryId ? { categoryId: post.categoryId } : {}),
      },
      orderBy: { publishedAt: "desc" },
      take: 3,
      include: {
        BlogCategory: { select: { id: true, name: true, slug: true } },
      },
    }),
    getCachedTranslations("BLOG_POST", post.id, locale, {
      title: post.title,
      excerpt: post.excerpt,
      content: post.content,
    }),
    getEditorialPollBySource("blog", post.id),
    auth().catch(() => null),
    cookies(),
  ])

  let pollState = null
  if (postPoll) {
    const viewerKeys: string[] = []
    if (session?.user?.id) viewerKeys.push(`user:${session.user.id}`)
    const anonKey = verifyAnonVoterToken(cookieStore.get("bukka_poll_vid")?.value)
    if (anonKey) viewerKeys.push(anonKey)
    pollState = await getPollPublicState(postPoll, viewerKeys)
  }

  const relatedCatIds = Array.from(
    new Set([
      ...(post.BlogCategory ? [post.BlogCategory.id] : []),
      ...relatedPosts.flatMap((p) => (p.BlogCategory ? [p.BlogCategory.id] : [])),
    ])
  )

  const [relatedPostCache, blogCategoryCache] = await Promise.all([
    getCachedTranslationsBatch(
      "BLOG_POST",
      relatedPosts.map((p) => p.id),
      locale,
      ["title"]
    ),
    getCachedTranslationsBatch("BLOG_CATEGORY", relatedCatIds, locale, ["name"]),
  ])

  const localizedPostCategoryName = post.BlogCategory
    ? pickBatchTranslation(blogCategoryCache, post.BlogCategory.id, "name", post.BlogCategory.name)
    : null

  const localizedRelatedPosts = relatedPosts.map((rp) => ({
    ...rp,
    title: pickBatchTranslation(relatedPostCache, rp.id, "title", rp.title),
    BlogCategory: rp.BlogCategory
      ? {
          ...rp.BlogCategory,
          name: pickBatchTranslation(
            blogCategoryCache,
            rp.BlogCategory.id,
            "name",
            rp.BlogCategory.name
          ),
        }
      : null,
  }))

  // Format date helper (locale-aware, preserving European English for 'en')
  const formatDate = (date: Date) => {
    return formatLocaleDate(
      date,
      locale,
      {
        day: "2-digit",
        month: "long",
        year: "numeric",
      },
      true
    )
  }

  // Calculate reading time
  const getReadingTime = (content: string) => {
    const wordsPerMinute = 200
    const plainText = content.replace(/<[^>]+>/g, " ").trim()
    const words = plainText ? plainText.split(/\s+/).length : 1
    const minutes = Math.max(1, Math.ceil(words / wordsPerMinute))
    return tNews("minRead", { minutes })
  }

  const fontStack = "var(--global-font, var(--font-montserrat, Montserrat, sans-serif))"

  const proseStyle: React.CSSProperties = {
    fontFamily: fontStack,
    color: "var(--text-primary)",
    ["--tw-prose-body" as string]: "var(--text-primary)",
    ["--tw-prose-headings" as string]: "var(--text-primary)",
    ["--tw-prose-lead" as string]: "var(--text-muted)",
    ["--tw-prose-links" as string]: "var(--brand-color, #FA4860)",
    ["--tw-prose-bold" as string]: "var(--text-primary)",
    ["--tw-prose-counters" as string]: "var(--text-muted)",
    ["--tw-prose-bullets" as string]: "var(--text-muted)",
    ["--tw-prose-hr" as string]: "var(--border-color)",
    ["--tw-prose-quotes" as string]: "var(--text-muted)",
    ["--tw-prose-quote-borders" as string]: "var(--brand-color, #FA4860)",
    ["--tw-prose-captions" as string]: "var(--text-muted)",
    ["--tw-prose-code" as string]: "var(--brand-color, #FA4860)",
    ["--tw-prose-pre-code" as string]: "var(--text-primary)",
    ["--tw-prose-pre-bg" as string]: "var(--surface-bg)",
    ["--tw-prose-th-borders" as string]: "var(--border-color)",
    ["--tw-prose-td-borders" as string]: "var(--border-color)",
  }

  return (
    <main
      className="flex-1"
      style={{
        backgroundColor: "var(--global-bg)",
        color: "var(--text-primary)",
        fontFamily: fontStack,
      }}
    >
      {/* Back Button */}
      <div className="pt-10 px-4 md:px-8">
        <div className="max-w-4xl mx-auto">
          <Link
            href="/news"
            className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] hover:opacity-75 transition-opacity mb-6"
            style={{ color: "var(--text-muted)" }}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{tNews("backToNews")}</span>
          </Link>
        </div>
      </div>

      {/* Article */}
      <EntityTranslationProvider
        entityType="BLOG_POST"
        entityId={post.id}
        originalFields={{
          title: post.title,
          excerpt: post.excerpt || "",
          content: post.content,
        }}
        cachedFields={cachedPost.fields}
        missingFields={cachedPost.missingFields}
      >
        <article className="px-4 md:px-8 pb-16">
          <div className="max-w-4xl mx-auto">
            {/* Header */}
            <header className="mb-8">
              {/* Category Kicker */}
              {post.BlogCategory && (
                <div className="mb-3">
                  <Link
                    href={`/news?categoria=${post.BlogCategory.slug}`}
                    className="inline-block text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.24em] hover:opacity-80 transition-opacity"
                    style={{ color: "var(--brand-color, #FA4860)" }}
                  >
                    {localizedPostCategoryName}
                  </Link>
                </div>
              )}

              {/* Title */}
              <h1
                className="font-black uppercase tracking-[-0.02em] leading-[1.06] [text-wrap:balance] mb-4"
                style={{
                  color: "var(--text-primary)",
                  fontSize: "clamp(1.75rem, 3.2vw, 2.75rem)",
                  fontFamily: fontStack,
                }}
              >
                <TranslatedText field="title" fallback={post.title} />
              </h1>

              <TranslationStatusToggle className="mb-4" />

              {/* Clean Unboxed Metadata (no legacy author avatar/name) */}
              <div
                className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm mb-6 tabular-nums"
                style={{ color: "var(--text-muted)" }}
              >
                {post.publishedAt && <span>{formatDate(post.publishedAt)}</span>}
                {post.publishedAt && <span aria-hidden="true">·</span>}
                <span>{getReadingTime(post.content)}</span>
                <span aria-hidden="true">·</span>
                <span>{formatLocaleNumber(post.viewCount, locale)} {tCommon("views")}</span>
              </div>

              {/* Stats & Actions */}
              <div
                className="flex items-center justify-between border-t border-b py-4"
                style={{ borderColor: "var(--border-color)" }}
              >
                <div className="flex items-center gap-6">
                  <div
                    className="flex items-center gap-2 text-sm font-semibold tabular-nums"
                    style={{ color: "var(--text-primary)" }}
                  >
                    <Heart className="w-4 h-4" style={{ color: "var(--text-muted)" }} />
                    <span>{post.likeCount}</span>
                  </div>
                  <div
                    className="flex items-center gap-2 text-sm font-semibold tabular-nums"
                    style={{ color: "var(--text-primary)" }}
                  >
                    <MessageCircle className="w-4 h-4" style={{ color: "var(--text-muted)" }} />
                    <span>0</span>
                  </div>
                </div>
                <NewsShareButton title={post.title} />
              </div>
            </header>

            {/* Featured Image */}
            {post.featuredImage && (
              <div
                className="relative w-full h-[360px] md:h-[500px] mb-10 overflow-hidden border"
                style={{
                  backgroundColor: "var(--surface-bg)",
                  borderColor: "var(--border-color)",
                }}
              >
                <Image
                  src={post.featuredImage}
                  alt={post.title}
                  fill
                  referrerPolicy="no-referrer"
                  className="object-cover"
                  priority
                />
              </div>
            )}

            {/* Content (100% theme-variable driven, works on both light and dark themes) */}
            <TranslatedHtml
              field="content"
              fallback={post.content}
              className="prose prose-lg max-w-none
                prose-headings:font-bold prose-headings:tracking-tight
                prose-p:leading-relaxed
                prose-a:font-semibold prose-a:no-underline hover:prose-a:underline
                prose-code:px-1.5 prose-code:py-0.5
                prose-pre:border prose-pre:border-[var(--border-color)]
              "
              style={proseStyle}
            />

            {/* Optional interactive poll attached to this article */}
            {pollState && (
              <EditorialPollWidget
                initialPoll={pollState}
                initialIsAuthenticated={Boolean(session?.user?.id)}
              />
            )}

            {/* Type label */}
            {post.type && (
              <div
                className="mt-10 pt-6 border-t flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em]"
                style={{ borderColor: "var(--border-color)", color: "var(--text-muted)" }}
              >
                <span>{tNews("typeLabel")}</span>
                <span aria-hidden="true">·</span>
                <span style={{ color: "var(--brand-color, #FA4860)" }}>
                  {post.type === "ANNOUNCEMENT"
                    ? tNews("typeAnnouncement")
                    : post.type === "ARTICLE"
                      ? tNews("typeArticle")
                      : post.type === "NEWS"
                        ? tNews("typeNews")
                        : post.type}
                </span>
              </div>
            )}
          </div>
        </article>
      </EntityTranslationProvider>

      {/* Related Posts */}
      {relatedPosts.length > 0 && (
        <section className="px-4 md:px-8 pb-16">
          <div
            className="max-w-6xl mx-auto pt-10 border-t"
            style={{ borderColor: "var(--border-color)" }}
          >
            <h2
              className="font-black uppercase tracking-[-0.02em] text-xl sm:text-2xl mb-8"
              style={{ color: "var(--text-primary)", fontFamily: fontStack }}
            >
              {tNews("relatedNews")}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {localizedRelatedPosts.map((relatedPost) => (
                <Link
                  key={relatedPost.id}
                  href={`/news/${relatedPost.slug}`}
                  className="group block"
                >
                  <article
                    className="overflow-hidden border h-full flex flex-col transition-colors"
                    style={{
                      backgroundColor: "var(--surface-bg)",
                      borderColor: "var(--border-color)",
                    }}
                  >
                    <div className="relative h-48 overflow-hidden">
                      <Image
                        src={relatedPost.featuredImage || "/placeholder-blog.jpg"}
                        alt={relatedPost.title}
                        fill
                        referrerPolicy="no-referrer"
                        className="object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    </div>
                    <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                      <div>
                        {relatedPost.BlogCategory && (
                          <span
                            className="text-[11px] font-extrabold uppercase tracking-[0.2em] mb-2 block"
                            style={{ color: "var(--brand-color, #FA4860)" }}
                          >
                            {relatedPost.BlogCategory.name}
                          </span>
                        )}
                        <h3
                          className="font-bold text-base leading-snug line-clamp-2 transition-colors group-hover:!text-[var(--brand-color)]"
                          style={{ color: "var(--text-primary)" }}
                        >
                          {relatedPost.title}
                        </h3>
                      </div>
                      {relatedPost.publishedAt && (
                        <div
                          className="text-xs tabular-nums"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {formatDate(relatedPost.publishedAt)}
                        </div>
                      )}
                    </div>
                  </article>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}
    </main>
  )
}
