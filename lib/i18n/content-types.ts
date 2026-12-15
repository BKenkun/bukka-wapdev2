import { HOME_SECTION_FIELD_SPECS, SHOP_SECTION_FIELD_SPECS } from "./section-fields"

/**
 * Shared types and strict allowlist of translatable database entities and fields.
 * Used across server-side translation services, API endpoints, and client widgets.
 */

export const TRANSLATABLE_ENTITY_TYPES = [
  // Editorial / Catalog content (source language is English by default)
  "VIDEO",
  "PERFORMER",
  "BLOG_POST",
  "PRODUCT",
  "PAGE",
  "VIDEO_CATEGORY",
  "SHOP_CATEGORY",
  "BLOG_CATEGORY",
  "FORUM_CATEGORY",
  // Navigation, Footer & Dynamic Sections (source language is English by default)
  "MENU",
  "MENU_ITEM",
  "MEGAMENU",
  "MEGAMENU_LINK",
  "FOOTER_SETTINGS",
  "HOME_SECTION",
  "SHOP_SECTION",
  // User-Generated Content (can be authored in any language)
  "COMMENT",
  "PHOTO_COMMENT",
  "FORUM_POST",
  "FORUM_REPLY",
] as const

export type TranslatableEntityType = (typeof TRANSLATABLE_ENTITY_TYPES)[number]

export type TranslatableFieldFormat = "plain" | "html"

export interface TranslatableFieldSpec {
  format: TranslatableFieldFormat
  maxLength: number
}

export const ENTITY_FIELD_SPECS: Record<
  TranslatableEntityType,
  Record<string, TranslatableFieldSpec>
> = {
  VIDEO: {
    title: { format: "plain", maxLength: 300 },
    description: { format: "plain", maxLength: 8000 },
  },
  PERFORMER: {
    bio: { format: "plain", maxLength: 8000 },
  },
  BLOG_POST: {
    title: { format: "plain", maxLength: 300 },
    excerpt: { format: "plain", maxLength: 1000 },
    content: { format: "html", maxLength: 40000 },
  },
  PRODUCT: {
    name: { format: "plain", maxLength: 300 },
    description: { format: "html", maxLength: 16000 },
  },
  PAGE: {
    title: { format: "plain", maxLength: 300 },
    excerpt: { format: "plain", maxLength: 1000 },
    content: { format: "html", maxLength: 40000 },
  },
  VIDEO_CATEGORY: {
    name: { format: "plain", maxLength: 200 },
    description: { format: "plain", maxLength: 2000 },
  },
  SHOP_CATEGORY: {
    name: { format: "plain", maxLength: 200 },
    description: { format: "plain", maxLength: 2000 },
  },
  BLOG_CATEGORY: {
    name: { format: "plain", maxLength: 200 },
    description: { format: "plain", maxLength: 2000 },
  },
  FORUM_CATEGORY: {
    name: { format: "plain", maxLength: 200 },
    description: { format: "plain", maxLength: 2000 },
  },
  MENU: {
    title: { format: "plain", maxLength: 200 },
  },
  MENU_ITEM: {
    label: { format: "plain", maxLength: 200 },
  },
  MEGAMENU: {
    linksSectionTitle: { format: "plain", maxLength: 200 },
    secondaryVideoTitle: { format: "plain", maxLength: 200 },
  },
  MEGAMENU_LINK: {
    label: { format: "plain", maxLength: 200 },
  },
  FOOTER_SETTINGS: {
    followUsTitle: { format: "plain", maxLength: 200 },
    newsletterTitle: { format: "plain", maxLength: 200 },
    newsletterPlaceholder: { format: "plain", maxLength: 200 },
    newsletterButtonText: { format: "plain", maxLength: 120 },
    newsletterPrivacyText: { format: "plain", maxLength: 500 },
    newsletterPrivacyLinkText: { format: "plain", maxLength: 200 },
    copyrightText: { format: "plain", maxLength: 500 },
    disclaimerText: { format: "html", maxLength: 8000 },
  },
  HOME_SECTION: HOME_SECTION_FIELD_SPECS,
  SHOP_SECTION: SHOP_SECTION_FIELD_SPECS,
  COMMENT: {
    content: { format: "plain", maxLength: 4000 },
  },
  PHOTO_COMMENT: {
    content: { format: "plain", maxLength: 4000 },
  },
  FORUM_POST: {
    title: { format: "plain", maxLength: 300 },
    content: { format: "html", maxLength: 25000 },
  },
  FORUM_REPLY: {
    content: { format: "plain", maxLength: 8000 },
  },
}

const UGC_ENTITY_SET = new Set<TranslatableEntityType>([
  "COMMENT",
  "PHOTO_COMMENT",
  "FORUM_POST",
  "FORUM_REPLY",
])

const NAVIGATION_ENTITY_SET = new Set<TranslatableEntityType>([
  "MENU",
  "MENU_ITEM",
  "MEGAMENU",
  "MEGAMENU_LINK",
  "FOOTER_SETTINGS",
  "HOME_SECTION",
  "SHOP_SECTION",
  "VIDEO_CATEGORY",
  "SHOP_CATEGORY",
  "BLOG_CATEGORY",
  "FORUM_CATEGORY",
])

export function isTranslatableEntityType(value: unknown): value is TranslatableEntityType {
  return (
    typeof value === "string" &&
    (TRANSLATABLE_ENTITY_TYPES as readonly string[]).includes(value)
  )
}

export function isUgcEntityType(entityType: TranslatableEntityType): boolean {
  return UGC_ENTITY_SET.has(entityType)
}

export function isNavigationEntityType(entityType: TranslatableEntityType): boolean {
  return NAVIGATION_ENTITY_SET.has(entityType)
}

export function getAllowedFieldsForEntity(entityType: TranslatableEntityType): string[] {
  return Object.keys(ENTITY_FIELD_SPECS[entityType])
}

export function getFieldSpec(
  entityType: TranslatableEntityType,
  field: string
): TranslatableFieldSpec | null {
  return ENTITY_FIELD_SPECS[entityType][field] ?? null
}
