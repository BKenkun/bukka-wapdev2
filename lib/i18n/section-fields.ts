import { createHash } from "node:crypto"
import { DEFAULT_LOCALE, type AppLocale } from "./config"
import type { TranslatableFieldSpec } from "./content-types"
import { translateBuiltinContent } from "./builtin-content-translations"

function computeHash(sourceText: string): string {
  return createHash("sha256").update(sourceText.trim(), "utf8").digest("hex").slice(0, 32)
}

export interface BatchTranslatedEntry {
  text: string
  sourceHash: string
  isManualOverride: boolean
}

const HOME_CONFIG_TEXT_FIELDS: Record<string, TranslatableFieldSpec> = {
  "config.eyebrow": { format: "plain", maxLength: 200 },
  "config.kicker": { format: "plain", maxLength: 200 },
  "config.badgeText": { format: "plain", maxLength: 160 },
  "config.title": { format: "plain", maxLength: 300 },
  "config.subtitle": { format: "plain", maxLength: 600 },
  "config.description": { format: "plain", maxLength: 2000 },
  "config.ctaText": { format: "plain", maxLength: 160 },
  "config.primaryCtaText": { format: "plain", maxLength: 160 },
  "config.secondaryCtaText": { format: "plain", maxLength: 160 },
  "config.buttonText": { format: "plain", maxLength: 160 },
  "config.viewAllLabel": { format: "plain", maxLength: 160 },
  "config.customEyebrow": { format: "plain", maxLength: 200 },
  "config.customTitle": { format: "plain", maxLength: 300 },
  "config.customSubtitle": { format: "plain", maxLength: 600 },
  "config.customCtaLabel": { format: "plain", maxLength: 160 },
}

export const HOME_SECTION_FIELD_SPECS: Record<string, TranslatableFieldSpec> = {
  title: { format: "plain", maxLength: 300 },
  ...HOME_CONFIG_TEXT_FIELDS,
}

const SHOP_CONFIG_TEXT_FIELDS: Record<string, TranslatableFieldSpec> = {
  "config.badgeText": { format: "plain", maxLength: 160 },
  "config.kicker": { format: "plain", maxLength: 200 },
  "config.title": { format: "plain", maxLength: 300 },
  "config.subtitle": { format: "plain", maxLength: 600 },
  "config.ctaPrimaryText": { format: "plain", maxLength: 160 },
  "config.ctaSecondaryText": { format: "plain", maxLength: 160 },
  "config.bannerTitle": { format: "plain", maxLength: 300 },
  "config.bannerDescription": { format: "plain", maxLength: 2000 },
  "config.buttonText": { format: "plain", maxLength: 160 },
}

const MAX_TRANSLATABLE_ITEMS = 12
const SHOP_ITEM_FIELD_SPECS: Record<string, TranslatableFieldSpec> = {}
for (let i = 0; i < MAX_TRANSLATABLE_ITEMS; i++) {
  SHOP_ITEM_FIELD_SPECS[`item.${i}.label`] = { format: "plain", maxLength: 200 }
  SHOP_ITEM_FIELD_SPECS[`item.${i}.text`] = { format: "plain", maxLength: 2000 }
  SHOP_ITEM_FIELD_SPECS[`item.${i}.question`] = { format: "plain", maxLength: 400 }
  SHOP_ITEM_FIELD_SPECS[`item.${i}.answer`] = { format: "plain", maxLength: 4000 }
  SHOP_ITEM_FIELD_SPECS[`item.${i}.quote`] = { format: "plain", maxLength: 1000 }
  SHOP_ITEM_FIELD_SPECS[`item.${i}.badge`] = { format: "plain", maxLength: 120 }
}

export const SHOP_SECTION_FIELD_SPECS: Record<string, TranslatableFieldSpec> = {
  title: { format: "plain", maxLength: 300 },
  ...SHOP_CONFIG_TEXT_FIELDS,
  ...SHOP_ITEM_FIELD_SPECS,
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }
  return {}
}

function pickEntry(
  entries: Record<string, BatchTranslatedEntry | string> | undefined,
  field: string,
  original: string,
  locale?: AppLocale
): string {
  if (!original.trim()) return original
  const entry = entries?.[field]
  if (typeof entry === "string") {
    if (entry.trim() && entry !== original) {
      return entry
    }
  } else if (entry && (entry.isManualOverride || entry.sourceHash === computeHash(original))) {
    return entry.text
  }
  if (locale && locale !== DEFAULT_LOCALE) {
    return translateBuiltinContent(original, locale)
  }
  return original
}

export function extractHomeSectionSourceMap(row: {
  title?: string | null
  config?: unknown
}): Record<string, string> {
  const out: Record<string, string> = {}
  if (typeof row.title === "string" && row.title.trim()) {
    out.title = row.title
  }

  const cfg = asRecord(row.config)
  for (const fieldKey of Object.keys(HOME_CONFIG_TEXT_FIELDS)) {
    const prop = fieldKey.slice("config.".length)
    const val = cfg[prop]
    if (typeof val === "string" && val.trim()) {
      out[fieldKey] = val
    }
  }

  return out
}

export function applyHomeSectionTranslations<
  T extends { title: string | null; config: unknown },
>(
  section: T,
  entries: Record<string, BatchTranslatedEntry | string> | undefined,
  locale?: AppLocale
): T {
  const hasEntries = Boolean(entries && Object.keys(entries).length > 0)
  const hasBuiltinFallback = Boolean(locale && locale !== DEFAULT_LOCALE)
  if (!hasEntries && !hasBuiltinFallback) return section

  const nextTitle =
    typeof section.title === "string" && section.title.trim()
      ? pickEntry(entries, "title", section.title, locale)
      : section.title

  const cfg = asRecord(section.config)
  let configChanged = false
  const nextCfg: Record<string, unknown> = { ...cfg }

  for (const fieldKey of Object.keys(HOME_CONFIG_TEXT_FIELDS)) {
    const prop = fieldKey.slice("config.".length)
    const val = cfg[prop]
    if (typeof val === "string" && val.trim()) {
      const translated = pickEntry(entries, fieldKey, val, locale)
      if (translated !== val) {
        nextCfg[prop] = translated
        configChanged = true
      }
    }
  }

  if (nextTitle === section.title && !configChanged) return section

  return {
    ...section,
    title: nextTitle,
    config: configChanged ? nextCfg : section.config,
  }
}

export function extractShopSectionSourceMap(row: {
  type?: string
  title?: string | null
  config?: unknown
}): Record<string, string> {
  const out: Record<string, string> = {}
  if (typeof row.title === "string" && row.title.trim()) {
    out.title = row.title
  }

  const cfg = asRecord(row.config)
  for (const fieldKey of Object.keys(SHOP_CONFIG_TEXT_FIELDS)) {
    const prop = fieldKey.slice("config.".length)
    const val = cfg[prop]
    if (typeof val === "string" && val.trim()) {
      out[fieldKey] = val
    }
  }

  if (Array.isArray(cfg.items)) {
    const itemProps = ["label", "text", "question", "answer", "quote", "badge"] as const
    cfg.items.slice(0, MAX_TRANSLATABLE_ITEMS).forEach((rawItem, idx) => {
      const item = asRecord(rawItem)
      for (const prop of itemProps) {
        const val = item[prop]
        if (typeof val === "string" && val.trim()) {
          out[`item.${idx}.${prop}`] = val
        }
      }
    })
  }

  return out
}

export function applyShopSectionTranslations<
  T extends { type?: string; title: string | null; config: unknown },
>(
  section: T,
  entries: Record<string, BatchTranslatedEntry | string> | undefined,
  locale?: AppLocale
): T {
  const hasEntries = Boolean(entries && Object.keys(entries).length > 0)
  const hasBuiltinFallback = Boolean(locale && locale !== DEFAULT_LOCALE)
  if (!hasEntries && !hasBuiltinFallback) return section

  const nextTitle =
    typeof section.title === "string" && section.title.trim()
      ? pickEntry(entries, "title", section.title, locale)
      : section.title

  const cfg = asRecord(section.config)
  let configChanged = false
  const nextCfg: Record<string, unknown> = { ...cfg }

  for (const fieldKey of Object.keys(SHOP_CONFIG_TEXT_FIELDS)) {
    const prop = fieldKey.slice("config.".length)
    const val = cfg[prop]
    if (typeof val === "string" && val.trim()) {
      const translated = pickEntry(entries, fieldKey, val, locale)
      if (translated !== val) {
        nextCfg[prop] = translated
        configChanged = true
      }
    }
  }

  if (Array.isArray(cfg.items)) {
    const itemProps = ["label", "text", "question", "answer", "quote", "badge"] as const
    let itemsChanged = false
    const nextItems = cfg.items.map((rawItem, idx) => {
      if (idx >= MAX_TRANSLATABLE_ITEMS) return rawItem
      const item = asRecord(rawItem)
      let itemChanged = false
      const cloned: Record<string, unknown> = { ...item }
      for (const prop of itemProps) {
        const val = item[prop]
        if (typeof val === "string" && val.trim()) {
          const translated = pickEntry(entries, `item.${idx}.${prop}`, val, locale)
          if (translated !== val) {
            cloned[prop] = translated
            itemChanged = true
          }
        }
      }
      if (itemChanged) {
        itemsChanged = true
        return cloned
      }
      return rawItem
    })

    if (itemsChanged) {
      nextCfg.items = nextItems
      configChanged = true
    }
  }

  if (nextTitle === section.title && !configChanged) return section

  return {
    ...section,
    title: nextTitle,
    config: configChanged ? nextCfg : section.config,
  }
}
