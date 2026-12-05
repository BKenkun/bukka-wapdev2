import type { VideoSourceType } from "@prisma/client"

export interface MegamenuLink {
  id: string
  label: string
  url?: string
  pageId?: string
  categoryId?: string
  systemCollectionSlug?: string
  openInNewTab: boolean
}

export type MegamenuPerformerSource = "MANUAL" | "AUTO_RECENT_OR_RANDOM"

export type MegamenuPerformerFreshnessRule =
  | "DAYS_3"
  | "DAYS_7"
  | "DAYS_14"
  | "UNTIL_NEXT_SCHEDULED"
  | "LATEST_VIDEO_3D"
  | "ALWAYS_RANDOM"

export type MegamenuPerformerMode = "manual" | "pinned" | "random"

export interface MegamenuConfigData {
  id: string
  menuItemId: string
  featuredPerformerIds: string[]
  performerSource?: MegamenuPerformerSource
  performerFreshnessRule?: MegamenuPerformerFreshnessRule
  featuredProductIds: string[]
  videoSource: VideoSourceType
  videoIds: string[]
  videoCategoryId: string | null
  links: MegamenuLink[]
  linksSectionTitle: string
}

export interface MegamenuPerformer {
  id: string
  slug: string
  name: string
  profileImage: string | null
  videoCount?: number
  totalViews?: number
  verified?: boolean
  comingSoon?: boolean
  comingSoonDate?: string | null
  releasedAt?: string | null
  isNew?: boolean
}

export interface MegamenuVideo {
  id: string
  slug: string
  title: string
  thumbnailUrl: string
  duration: number
}

export interface MegamenuProduct {
  id: string
  slug: string
  name: string
  price: number
  compareAtPrice: number | null
  images: string[]
}

export interface MegamenuLinkResolved {
  id: string
  label: string
  url: string
  openInNewTab: boolean
}

export interface MegamenuData {
  performers: MegamenuPerformer[]
  performerMode?: MegamenuPerformerMode
  performerPool?: MegamenuPerformer[]
  products: MegamenuProduct[]
  videos: MegamenuVideo[]
  links: MegamenuLinkResolved[]
  linksSectionTitle: string
}

export interface NavItemWithMegamenu {
  id: string
  label: string
  url: string
  openInNewTab?: boolean
  highlight?: boolean
  highlightColor?: string | null
  hasMegamenu: boolean
  megamenu?: MegamenuData | null
}
