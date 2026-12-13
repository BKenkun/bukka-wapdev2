export const SUPPORTED_LOCALES = [
  "en",
  "es",
  "fr",
  "de",
  "pt",
  "it",
  "ja",
  "zh",
  "ru",
] as const

export type AppLocale = (typeof SUPPORTED_LOCALES)[number]

export const DEFAULT_LOCALE: AppLocale = "en"
export const LOCALE_COOKIE_NAME = "NEXT_LOCALE"
export const LOCALE_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365 // 1 year

export interface LocaleMeta {
  code: AppLocale
  shortLabel: string
  nativeName: string
  intlLocale: string
  editorialDateLocale: string
}

export const LOCALE_META: Record<AppLocale, LocaleMeta> = {
  en: {
    code: "en",
    shortLabel: "EN",
    nativeName: "English",
    intlLocale: "en-US",
    editorialDateLocale: "en-GB",
  },
  es: {
    code: "es",
    shortLabel: "ES",
    nativeName: "Español",
    intlLocale: "es-ES",
    editorialDateLocale: "es-ES",
  },
  fr: {
    code: "fr",
    shortLabel: "FR",
    nativeName: "Français",
    intlLocale: "fr-FR",
    editorialDateLocale: "fr-FR",
  },
  de: {
    code: "de",
    shortLabel: "DE",
    nativeName: "Deutsch",
    intlLocale: "de-DE",
    editorialDateLocale: "de-DE",
  },
  pt: {
    code: "pt",
    shortLabel: "PT",
    nativeName: "Português",
    intlLocale: "pt-PT",
    editorialDateLocale: "pt-PT",
  },
  it: {
    code: "it",
    shortLabel: "IT",
    nativeName: "Italiano",
    intlLocale: "it-IT",
    editorialDateLocale: "it-IT",
  },
  ja: {
    code: "ja",
    shortLabel: "JA",
    nativeName: "日本語",
    intlLocale: "ja-JP",
    editorialDateLocale: "ja-JP",
  },
  zh: {
    code: "zh",
    shortLabel: "ZH",
    nativeName: "中文",
    intlLocale: "zh-CN",
    editorialDateLocale: "zh-CN",
  },
  ru: {
    code: "ru",
    shortLabel: "RU",
    nativeName: "Русский",
    intlLocale: "ru-RU",
    editorialDateLocale: "ru-RU",
  },
}

export const SUPPORTED_LOCALE_OPTIONS: LocaleMeta[] = SUPPORTED_LOCALES.map(
  (code) => LOCALE_META[code]
)

const LOCALE_SET = new Set<string>(SUPPORTED_LOCALES)

export function isSupportedLocale(value: unknown): value is AppLocale {
  return typeof value === "string" && LOCALE_SET.has(value)
}

/**
 * Normalizes exact locale codes ("es") or BCP-47 language tags ("es-ES", "pt_BR")
 * against the closed SUPPORTED_LOCALES allowlist. Returns null if unsupported.
 */
export function normalizeLocale(value?: string | null): AppLocale | null {
  if (!value || typeof value !== "string") return null
  const trimmed = value.trim().toLowerCase().replace(/_/g, "-")
  if (!trimmed) return null

  if (LOCALE_SET.has(trimmed)) {
    return trimmed as AppLocale
  }

  const base = trimmed.split("-")[0]
  if (base && LOCALE_SET.has(base)) {
    return base as AppLocale
  }

  return null
}

/**
 * Resolves a valid AppLocale from an optional value, falling back to DEFAULT_LOCALE.
 */
export function resolveLocale(value?: string | null): AppLocale {
  return normalizeLocale(value) ?? DEFAULT_LOCALE
}

/**
 * Parses an HTTP Accept-Language header and returns the highest-priority supported locale,
 * or null if none match.
 */
export function parseAcceptLanguage(header?: string | null): AppLocale | null {
  if (!header || typeof header !== "string") return null

  const candidates = header
    .split(",")
    .map((part) => {
      const [tagPart, ...params] = part.trim().split(";")
      let q = 1
      for (const param of params) {
        const [k, v] = param.trim().split("=")
        if (k === "q" && v) {
          const parsed = Number.parseFloat(v)
          if (Number.isFinite(parsed)) q = parsed
        }
      }
      return { tag: tagPart?.trim() ?? "", q }
    })
    .filter((entry) => entry.tag && entry.q > 0)
    .sort((a, b) => b.q - a.q)

  for (const { tag } of candidates) {
    const matched = normalizeLocale(tag)
    if (matched) return matched
  }

  return null
}
