import { prisma } from "@/lib/prisma"

/**
 * Bidirectional slug alias groups for CMS pages.
 * Ensures that both English and Spanish (and common AI-translated) slugs
 * resolve cleanly to whichever published Page slug exists in PostgreSQL.
 */
const SLUG_ALIAS_GROUPS: readonly (readonly string[])[] = [
  [
    "terms-of-service",
    "terms",
    "tos",
    "terms-and-conditions",
    "terminos-servicio",
    "terminos-de-servicio",
    "terminos-y-condiciones",
    "terminos",
    "conditions-generales",
    "nutzungsbedingungen",
    "termini-di-servizio",
    "termos-de-servico",
  ],
  [
    "privacy-policy",
    "privacy",
    "politica-privacidad",
    "politica-de-privacidad",
    "privacidad",
    "politique-de-confidentialite",
    "datenschutz",
    "datenschutzerklaerung",
    "informativa-sulla-privacy",
    "politica-de-privacidade",
  ],
  [
    "trust-safety",
    "trust-and-safety",
    "confianza-seguridad",
    "confianza-y-seguridad",
    "seguridad-y-confianza",
    "confiance-et-securite",
    "vertrauen-und-sicherheit",
    "fiducia-e-sicurezza",
    "confianca-e-seguranca",
  ],
  [
    "deletion-policy",
    "content-removal-policy",
    "content-removal",
    "removal-policy",
    "dmca",
    "dmca-policy",
    "politica-eliminacion",
    "politica-de-eliminacion",
    "politica-de-retirada",
    "retirada-de-contenido",
    "eliminacion-de-contenido",
  ],
  [
    "legal-notice",
    "legal",
    "aviso-legal",
    "mentions-legales",
    "impressum",
    "note-legali",
    "aviso-legal-pt",
  ],
  [
    "cookie-policy",
    "cookies",
    "politica-cookies",
    "politica-de-cookies",
    "politique-de-cookies",
    "cookie-richtlinie",
  ],
  [
    "refund-policy",
    "billing-policy",
    "politica-reembolsos",
    "politica-de-reembolso",
    "politica-de-reembolsos",
  ],
  [
    "2257",
    "usc-2257",
    "18-usc-2257",
    "2257-compliance",
    "compliance-2257",
  ],
  [
    "webmaster",
    "webmasters",
    "affiliates",
    "afiliados",
  ],
]

const ALIAS_LOOKUP = new Map<string, readonly string[]>()
for (const group of SLUG_ALIAS_GROUPS) {
  for (const alias of group) {
    ALIAS_LOOKUP.set(alias, group)
  }
}

export function normalizeSlugCandidate(raw: string): string {
  try {
    return decodeURIComponent(raw)
      .trim()
      .replace(/^\/+|\/+$/g, "")
      .toLowerCase()
  } catch {
    return raw
      .trim()
      .replace(/^\/+|\/+$/g, "")
      .toLowerCase()
  }
}

export function getSlugAliasCandidates(rawSlug: string): string[] {
  const normalized = normalizeSlugCandidate(rawSlug)
  if (!normalized) return []
  const group = ALIAS_LOOKUP.get(normalized)
  if (!group) return [normalized]
  return Array.from(new Set([normalized, ...group]))
}

export interface PublishedPageRecord {
  id: string
  title: string
  slug: string
  content: string
  metaTitle: string | null
  metaDescription: string | null
  updatedAt: Date
}

export interface ResolvedCmsPage {
  page: PublishedPageRecord
  matchedByAlias: boolean
}

/**
 * Resolves a published CMS Page by exact slug first (case-insensitive),
 * then falls back to bidirectional ES/EN/localized alias candidates.
 */
export async function resolvePublishedPageBySlug(
  rawSlug: string
): Promise<ResolvedCmsPage | null> {
  const normalized = normalizeSlugCandidate(rawSlug)
  if (!normalized) return null

  try {
    const exact = await prisma.page.findFirst({
      where: {
        slug: { equals: normalized, mode: "insensitive" },
        status: "PUBLISHED",
      },
      select: {
        id: true,
        title: true,
        slug: true,
        content: true,
        metaTitle: true,
        metaDescription: true,
        updatedAt: true,
      },
    })

    if (exact) {
      return { page: exact, matchedByAlias: false }
    }

    const candidates = getSlugAliasCandidates(normalized).filter((c) => c !== normalized)
    if (candidates.length > 0) {
      const aliasMatches = await prisma.page.findMany({
        where: {
          status: "PUBLISHED",
          OR: candidates.map((candidate) => ({
            slug: { equals: candidate, mode: "insensitive" as const },
          })),
        },
        select: {
          id: true,
          title: true,
          slug: true,
          content: true,
          metaTitle: true,
          metaDescription: true,
          updatedAt: true,
        },
      })

      if (aliasMatches.length > 0) {
        // Prefer order in candidates array for deterministic resolution
        const matchBySlug = new Map(aliasMatches.map((m) => [m.slug.toLowerCase(), m]))
        for (const candidate of candidates) {
          const hit = matchBySlug.get(candidate)
          if (hit) {
            return { page: hit, matchedByAlias: true }
          }
        }
        return { page: aliasMatches[0], matchedByAlias: true }
      }
    }

    return null
  } catch (error) {
    console.error("[cms-page-resolver] Error resolving page slug:", rawSlug, error)
    return null
  }
}

export interface PublishedPageSummary {
  id: string
  slug: string
}

/**
 * Normalizes a footer/menu URL so internal CMS page links always point to `/p/<actual-db-slug>`,
 * whether configured via `pageId`, `/p/<slug>`, `/p/<alias>`, or bare `/<slug>`.
 */
export function resolveFooterLinkUrl(
  rawUrl: string | null | undefined,
  pageId: string | null | undefined,
  publishedPages: PublishedPageSummary[]
): string {
  const byId = new Map(publishedPages.map((p) => [p.id, p]))
  const bySlug = new Map(publishedPages.map((p) => [p.slug.toLowerCase(), p]))

  if (pageId) {
    const linked = byId.get(pageId)
    if (linked) return `/p/${linked.slug}`
  }

  const trimmed = (rawUrl || "").trim()
  if (!trimmed || trimmed === "#") return "#"

  // Keep external URLs, mailto, tel, hash anchors intact
  if (/^(https?:\/\/|mailto:|tel:|#)/i.test(trimmed)) {
    return trimmed
  }

  // Split path from optional query/hash
  const match = trimmed.match(/^([^?#]+)([?#].*)?$/)
  const pathname = match ? match[1] : trimmed
  const suffix = match && match[2] ? match[2] : ""

  // Handle `/p/<slug>` or `/<single-segment-slug>`
  const pMatch = pathname.match(/^\/p\/([^/]+)\/?$/i)
  const rootMatch = !pMatch ? pathname.match(/^\/([^/]+)\/?$/) : null
  const candidateSlug = pMatch ? pMatch[1] : rootMatch ? rootMatch[1] : null

  if (candidateSlug) {
    const candidates = getSlugAliasCandidates(candidateSlug)
    for (const candidate of candidates) {
      const found = bySlug.get(candidate)
      if (found) {
        return `/p/${found.slug}${suffix}`
      }
    }
  }

  return trimmed
}
