import { notFound, redirect } from "next/navigation"
import { resolvePublishedPageBySlug } from "@/lib/cms-page-resolver"

interface FallbackCmsSlugPageProps {
  params: Promise<{ slug: string }>
}

/**
 * Fallback route for root-level CMS page links (e.g. /terms-of-service or /politica-privacidad)
 * that omit the `/p/` prefix. Next.js always prioritizes explicit sibling routes
 * (/shop, /videos, /news, /forum, /contact, /casting, etc.) over this dynamic segment.
 */
export default async function FallbackCmsSlugPage({ params }: FallbackCmsSlugPageProps) {
  const { slug } = await params
  const resolved = await resolvePublishedPageBySlug(slug)

  if (!resolved) {
    notFound()
  }

  redirect(`/p/${resolved.page.slug}`)
}
