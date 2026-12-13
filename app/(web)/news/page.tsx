import Image from "next/image"
import Link from "next/link"
import { prisma } from "@/lib/prisma"
import { BlogCategoryFilter } from "./blog-category-filter"
import { BlogNewsletterForm } from "./blog-newsletter-form"
import { getRequestLocale, getTranslations } from "@/lib/i18n/server"
import { formatLocaleDate, formatLocaleNumber } from "@/lib/i18n/format"
import { getCachedTranslationsBatch, pickBatchTranslation } from "@/lib/i18n/content-translation"

interface NewsPageProps {
  searchParams: Promise<{ categoria?: string; page?: string }>
}

export const metadata = {
  title: "News",
  description: "Latest Bukkakery news, content releases, and company updates.",
}

export default async function NewsPage({ searchParams }: NewsPageProps) {
  const [params, locale] = await Promise.all([searchParams, getRequestLocale()])
  const [t, tCommon] = await Promise.all([
    getTranslations("news", locale),
    getTranslations("common", locale),
  ])
  const categorySlug = params.categoria
  const currentPage = Math.max(1, parseInt(params.page || "1"))
  const pageSize = 6

  // Build where clause
  const whereClause: Record<string, unknown> = {
    status: "PUBLISHED",
  }

  if (categorySlug) {
    whereClause.BlogCategory = { slug: categorySlug }
  }

  // Fetch data in parallel
  const [posts, totalCount, categories, featuredPost, popularPosts] = await Promise.all([
    prisma.blogPost.findMany({
      where: whereClause,
      orderBy: { publishedAt: "desc" },
      skip: (currentPage - 1) * pageSize,
      take: pageSize,
      include: {
        user: { select: { id: true, name: true, image: true } },
        BlogCategory: { select: { id: true, slug: true, name: true } },
      },
    }),
    prisma.blogPost.count({ where: whereClause }),
    prisma.blogCategory.findMany({
      orderBy: { order: "asc" },
      include: {
        _count: { select: { BlogPost: { where: { status: "PUBLISHED" } } } },
      },
    }),
    // Get featured post (most recent with highest view count)
    prisma.blogPost.findFirst({
      where: { status: "PUBLISHED" },
      orderBy: [{ viewCount: "desc" }, { publishedAt: "desc" }],
      include: {
        user: { select: { id: true, name: true, image: true } },
        BlogCategory: { select: { id: true, slug: true, name: true } },
      },
    }),
    // Popular posts (for sidebar)
    prisma.blogPost.findMany({
      where: { status: "PUBLISHED" },
      orderBy: { viewCount: "desc" },
      take: 3,
      select: { id: true, title: true, slug: true, viewCount: true },
    }),
  ])

  const postIdsForCache = Array.from(
    new Set([
      ...posts.map((p) => p.id),
      ...(featuredPost ? [featuredPost.id] : []),
      ...popularPosts.map((p) => p.id),
    ])
  )
  const categoryIdsForCache = Array.from(
    new Set([
      ...categories.map((c) => c.id),
      ...posts.flatMap((p) => (p.BlogCategory ? [p.BlogCategory.id] : [])),
      ...(featuredPost?.BlogCategory ? [featuredPost.BlogCategory.id] : []),
    ])
  )

  const [postCache, categoryCache] = await Promise.all([
    getCachedTranslationsBatch("BLOG_POST", postIdsForCache, locale, ["title", "excerpt"]),
    getCachedTranslationsBatch("BLOG_CATEGORY", categoryIdsForCache, locale, ["name"]),
  ])

  const localizedCategories = categories.map((c) => ({
    ...c,
    name: pickBatchTranslation(categoryCache, c.id, "name", c.name),
  }))

  const localizedFeaturedPost = featuredPost
    ? {
        ...featuredPost,
        title: pickBatchTranslation(postCache, featuredPost.id, "title", featuredPost.title),
        excerpt: pickBatchTranslation(postCache, featuredPost.id, "excerpt", featuredPost.excerpt),
        BlogCategory: featuredPost.BlogCategory
          ? {
              ...featuredPost.BlogCategory,
              name: pickBatchTranslation(
                categoryCache,
                featuredPost.BlogCategory.id,
                "name",
                featuredPost.BlogCategory.name
              ),
            }
          : null,
      }
    : null

  const localizedPosts = posts.map((post) => ({
    ...post,
    title: pickBatchTranslation(postCache, post.id, "title", post.title),
    excerpt: pickBatchTranslation(postCache, post.id, "excerpt", post.excerpt),
    BlogCategory: post.BlogCategory
      ? {
          ...post.BlogCategory,
          name: pickBatchTranslation(
            categoryCache,
            post.BlogCategory.id,
            "name",
            post.BlogCategory.name
          ),
        }
      : null,
  }))

  const localizedPopularPosts = popularPosts.map((post) => ({
    ...post,
    title: pickBatchTranslation(postCache, post.id, "title", post.title),
  }))

  const totalPages = Math.ceil(totalCount / pageSize)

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
    return t("minRead", { minutes })
  }

  return (
    <main className="flex-1" style={{ backgroundColor: "var(--global-bg)" }}>
      {/* Hero Banner */}
      <div className="pt-8 px-4 md:px-8">
        <h1
          className="font-black uppercase tracking-[-0.02em] leading-[1.04] [text-wrap:balance] mb-8"
          style={{
            color: "var(--text-primary)",
            fontSize: "clamp(1.75rem, 3.2vw, 2.75rem)",
            fontFamily: "var(--global-font, var(--font-montserrat, Montserrat, sans-serif))",
          }}
        >
          {t("title")}
        </h1>
      </div>

      {/* Content */}
      <div className="px-4 md:px-8 pb-12">
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-8">
          {/* LEFT COLUMN - Blog Posts */}
          <div>
            {/* Hero Featured Post */}
            {localizedFeaturedPost && (
              <Link href={`/news/${localizedFeaturedPost.slug}`}>
                <div className="relative w-full h-[400px] overflow-hidden mb-8 group cursor-pointer">
                  <Image
                    src={localizedFeaturedPost.featuredImage || "/placeholder-blog.jpg"}
                    alt={localizedFeaturedPost.title}
                    fill
                    referrerPolicy="no-referrer"
                    className="object-cover transition-transform group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent" />
                  <div className="absolute bottom-0 left-0 right-0 p-8">
                    <div className="mb-4">
                      <span
                        className="inline-block text-sm font-medium px-3 py-1 font-['Montserrat']"
                        style={{ backgroundColor: "var(--brand-color)", color: "#ffffff" }}
                      >
                        {t("featured")}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-white text-sm mb-3 font-['Montserrat']">
                      {localizedFeaturedPost.BlogCategory && <span>{localizedFeaturedPost.BlogCategory.name}</span>}
                      <span>•</span>
                      <span>{getReadingTime(localizedFeaturedPost.content)}</span>
                    </div>
                    <h2 className="text-white font-['Montserrat'] text-2xl font-bold leading-8 mb-3">
                      {localizedFeaturedPost.title}
                    </h2>
                    {localizedFeaturedPost.excerpt && (
                      <p className="text-white font-['Montserrat'] text-base leading-6 mb-4 line-clamp-2">
                        {localizedFeaturedPost.excerpt}
                      </p>
                    )}
                    <div className="text-white text-sm font-['Montserrat']">
                      {localizedFeaturedPost.publishedAt && formatDate(localizedFeaturedPost.publishedAt)}
                    </div>
                  </div>
                </div>
              </Link>
            )}

            {/* Category Filter Tabs */}
            <BlogCategoryFilter
              categories={localizedCategories.map((c) => ({ slug: c.slug, name: c.name }))}
              currentCategory={categorySlug}
            />

            {/* Blog Posts Grid */}
            <div className="space-y-6 mb-12">
              {localizedPosts.length === 0 ? (
                <div className="text-center py-12">
                  <p className="font-['Montserrat']" style={{ color: "var(--text-muted)" }}>
                    {t("noNewsInCategory")}
                  </p>
                </div>
              ) : (
                localizedPosts.map((post) => (
                  <Link key={post.id} href={`/news/${post.slug}`}>
                    <article className="overflow-hidden flex flex-col md:flex-row hover:shadow-lg transition-all group cursor-pointer">
                      {/* Thumbnail */}
                      <div className="md:w-[250px] h-[200px] relative flex-shrink-0 overflow-hidden">
                        <Image
                          src={post.featuredImage || "/placeholder-blog.jpg"}
                          alt={post.title}
                          fill
                          referrerPolicy="no-referrer"
                          className="object-cover transition-transform group-hover:scale-105"
                        />
                      </div>

                      {/* Content */}
                      <div className="flex-1 p-6 flex flex-col justify-between">
                        <div>
                          {/* Category and Date */}
                          <div className="flex items-center gap-4 mb-3">
                            {post.BlogCategory && (
                              <span
                                className="px-3 py-1 text-sm font-medium font-['Montserrat']"
                                style={{
                                  backgroundColor: "color-mix(in srgb, var(--brand-color) 18%, transparent)",
                                  color: "var(--brand-color)",
                                }}
                              >
                                {post.BlogCategory.name}
                              </span>
                            )}
                            <span className="text-sm font-['Montserrat']" style={{ color: "var(--text-muted)" }}>
                              {post.publishedAt && formatDate(post.publishedAt)}
                            </span>
                          </div>

                          {/* Title */}
                          <h2
                            className="font-['Montserrat'] text-xl font-semibold leading-7 mb-3 line-clamp-2 transition-colors group-hover:!text-[var(--brand-color)]"
                            style={{ color: "var(--text-primary)" }}
                          >
                            {post.title}
                          </h2>

                          {/* Description */}
                          {post.excerpt && (
                            <p className="text-sm font-['Montserrat'] mb-4 line-clamp-2" style={{ color: "var(--text-muted)" }}>
                              {post.excerpt}
                            </p>
                          )}
                        </div>

                      </div>
                    </article>
                  </Link>
                ))
              )}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 mt-12">
                {currentPage > 1 && (
                  <Link
                    href={`/news?${categorySlug ? `categoria=${categorySlug}&` : ""}page=${currentPage - 1}`}
                    className="w-10 h-10 flex items-center justify-center hover:opacity-75 transition-opacity"
                    style={{ color: "var(--text-primary)" }}
                  >
                    ←
                  </Link>
                )}

                {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
                  let pageNum: number
                  if (totalPages <= 5) {
                    pageNum = i + 1
                  } else if (currentPage <= 3) {
                    pageNum = i + 1
                  } else if (currentPage >= totalPages - 2) {
                    pageNum = totalPages - 4 + i
                  } else {
                    pageNum = currentPage - 2 + i
                  }

                  return (
                    <Link
                      key={pageNum}
                      href={`/news?${categorySlug ? `categoria=${categorySlug}&` : ""}page=${pageNum}`}
                      className="w-10 h-10 flex items-center justify-center font-['Montserrat'] font-medium transition-opacity hover:opacity-80"
                      style={
                        currentPage === pageNum
                          ? { backgroundColor: "var(--brand-color)", color: "#ffffff" }
                          : { color: "var(--text-primary)" }
                      }
                    >
                      {pageNum}
                    </Link>
                  )
                })}

                {totalPages > 5 && currentPage < totalPages - 2 && (
                  <span className="font-['Montserrat']" style={{ color: "var(--text-primary)" }}>...</span>
                )}

                {currentPage < totalPages && (
                  <Link
                    href={`/news?${categorySlug ? `categoria=${categorySlug}&` : ""}page=${currentPage + 1}`}
                    className="w-10 h-10 flex items-center justify-center hover:opacity-75 transition-opacity"
                    style={{ color: "var(--text-primary)" }}
                  >
                    →
                  </Link>
                )}
              </div>
            )}
          </div>

          {/* RIGHT COLUMN - Sidebar */}
          <aside className="space-y-[30px]">
            {/* Stay Updated Section */}
            <div className="p-6" style={{ backgroundColor: "color-mix(in srgb, var(--text-primary) 8%, transparent)" }}>
              <h3 className="font-['Montserrat'] text-xl font-bold leading-7 mb-2" style={{ color: "var(--text-primary)" }}>
                {t("stayUpdated")}
              </h3>
              <p className="font-['Montserrat'] text-sm font-normal leading-5 mb-4" style={{ color: "var(--text-muted)" }}>
                {t("stayUpdatedDesc")}
              </p>
              <BlogNewsletterForm />
            </div>

            {/* Popular This Week */}
            <div
              className="shadow-[0_1px_2px_0_rgba(0,0,0,0.05)] p-[25px]"
              style={{ backgroundColor: "var(--global-bg)", border: "1px solid var(--border-color)" }}
            >
              <h3 className="text-lg font-bold mb-4" style={{ color: "var(--text-primary)" }}>
                {t("popularThisWeek")}
              </h3>
              <div className="space-y-4">
                {localizedPopularPosts.map((post, index) => (
                  <Link key={post.id} href={`/news/${post.slug}`} className="flex gap-3 group">
                    <span className="text-2xl font-bold leading-8" style={{ color: "var(--text-primary)" }}>
                      {index + 1}
                    </span>
                    <div className="flex-1">
                      <p
                        className="text-sm font-medium leading-5 mb-1 transition-colors line-clamp-2 group-hover:!text-[var(--brand-color)]"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {post.title}
                      </p>
                      <p className="text-xs leading-4" style={{ color: "var(--text-muted)" }}>
                        {formatLocaleNumber(post.viewCount, locale)} {tCommon("views")}
                      </p>
                    </div>
                  </Link>
                ))}
                {localizedPopularPosts.length === 0 && (
                  <p className="text-sm" style={{ color: "var(--text-muted)" }}>{t("noPopularYet")}</p>
                )}
              </div>
            </div>

            {/* Categories */}
            <div
              className="shadow-[0_1px_2px_0_rgba(0,0,0,0.05)] p-[25px]"
              style={{ backgroundColor: "var(--global-bg)", border: "1px solid var(--border-color)" }}
            >
              <h3 className="text-lg font-bold mb-4" style={{ color: "var(--text-primary)" }}>
                {t("categories")}
              </h3>
              <div className="space-y-3">
                {localizedCategories.map((cat) => (
                  <Link
                    key={cat.id}
                    href={`/news?categoria=${cat.slug}`}
                    className="flex justify-between items-center transition-colors hover:opacity-80"
                  >
                    <span className="text-base leading-6" style={{ color: "var(--text-primary)" }}>{cat.name}</span>
                    <span className="font-['Inter'] text-sm leading-5" style={{ color: "var(--text-muted)" }}>
                      {cat._count.BlogPost}
                    </span>
                  </Link>
                ))}
                {localizedCategories.length === 0 && (
                  <p className="text-sm" style={{ color: "var(--text-muted)" }}>{t("noCategories")}</p>
                )}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </main>
  )
}
