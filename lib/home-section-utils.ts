import type { HomeSectionType } from "@prisma/client"

export type VirtualHomeSectionType = HomeSectionType | "PRODUCT_GRID"

export interface HomeProductGridConfig {
  componentType: "PRODUCT_GRID"
  source?:
    | "latest"
    | "upcoming"
    | "popular"
    | "offers"
    | "category"
    | "tag"
    | "manual"
  categorySlug?: string
  tagSlug?: string
  productIds?: string[]
  displayMode?: "carousel" | "grid"
  limit?: number
  columns?: 2 | 3 | 4
  includeUpcoming?: boolean
  showViewAllButton?: boolean
  viewAllLabel?: string
  viewAllUrl?: string
}

export function isHomeProductGridSection(section: {
  type: string
  config?: Record<string, unknown> | null
}): boolean {
  if (section.type === "PRODUCT_GRID") return true
  const cfg = section.config
  return Boolean(cfg && typeof cfg === "object" && cfg.componentType === "PRODUCT_GRID")
}

export function getEffectiveHomeSectionType(section: {
  type: string
  config?: Record<string, unknown> | null
}): VirtualHomeSectionType {
  if (isHomeProductGridSection(section)) return "PRODUCT_GRID"
  return section.type as HomeSectionType
}

/**
 * Returns default Prisma `type`, `title`, and `config` when creating a new Home section from Admin.
 * PRODUCT_GRID is stored safely inside `CATEGORY_FEATURED` with `config.componentType = "PRODUCT_GRID"`
 * so zero Prisma schema migrations are required.
 */
export function buildNewHomeSectionPayload(virtualType: VirtualHomeSectionType): {
  type: HomeSectionType
  title: string | null
  config: Record<string, unknown>
} {
  switch (virtualType) {
    case "HERO":
      return {
        type: "HERO",
        title: "Hero Principal",
        config: {
          title: "NUEVA TEMPORADA",
          subtitle: "",
          ctaText: "EXPLORAR",
          ctaUrl: "/videos",
        },
      }
    case "VIDEO_GRID":
      return {
        type: "VIDEO_GRID",
        title: "Últimos Vídeos",
        config: {
          source: "latest",
          displayMode: "carousel",
          limit: 6,
          columns: 3,
        },
      }
    case "PRODUCT_GRID":
      return {
        type: "CATEGORY_FEATURED",
        title: "Tienda Oficial",
        config: {
          componentType: "PRODUCT_GRID",
          source: "latest",
          displayMode: "carousel",
          limit: 8,
          columns: 4,
          includeUpcoming: true,
          showViewAllButton: true,
          viewAllLabel: "",
          viewAllUrl: "/shop",
        },
      }
    case "ACTRESS_GRID":
      return {
        type: "ACTRESS_GRID",
        title: "Modelos",
        config: {
          source: "latest",
          limit: 10,
        },
      }
    case "CTA_BANNER":
      return {
        type: "CTA_BANNER",
        title: "Banner Promocional",
        config: {
          title: "DESCUBRE MÁS",
          subtitle: "",
          ctaText: "VER AHORA",
          ctaUrl: "/shop",
        },
      }
    case "COUNTDOWN":
      return {
        type: "COUNTDOWN",
        title: "Próximo Estreno",
        config: {
          mode: "auto",
          newReleaseWindowDays: 4,
        },
      }
    case "CATEGORY_FEATURED":
    default:
      return {
        type: "CATEGORY_FEATURED",
        title: "Categoría Destacada",
        config: {
          categorySlug: "",
          displayMode: "grid",
          limit: 6,
          columns: 3,
        },
      }
  }
}
