import { LOCALE_META, resolveLocale, type AppLocale } from "./config"

export function getIntlLocale(locale?: string | null): string {
  const safe = resolveLocale(locale)
  return LOCALE_META[safe].intlLocale
}

export function getEditorialDateLocale(locale?: string | null): string {
  const safe = resolveLocale(locale)
  return LOCALE_META[safe].editorialDateLocale
}

function toValidDate(value: Date | string | number | null | undefined): Date | null {
  if (value === null || value === undefined || value === "") return null
  const d = value instanceof Date ? value : new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

export function formatLocaleDate(
  value: Date | string | number | null | undefined,
  locale?: AppLocale | string | null,
  options: Intl.DateTimeFormatOptions = {
    year: "numeric",
    month: "long",
    day: "numeric",
  },
  useEditorialEnglish = false
): string {
  const d = toValidDate(value)
  if (!d) return ""
  const targetLocale = useEditorialEnglish
    ? getEditorialDateLocale(locale)
    : getIntlLocale(locale)

  try {
    return new Intl.DateTimeFormat(targetLocale, options).format(d)
  } catch {
    return d.toUTCString()
  }
}

export function formatEditorialDateTime(
  value: Date | string | number | null | undefined,
  locale?: AppLocale | string | null
): string {
  const d = toValidDate(value)
  if (!d) return ""
  const targetLocale = getEditorialDateLocale(locale)

  try {
    const datePart = new Intl.DateTimeFormat(targetLocale, {
      day: "2-digit",
      month: "long",
      year: "numeric",
    }).format(d)
    const timePart = new Intl.DateTimeFormat(targetLocale, {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(d)
    return `${datePart} · ${timePart}`
  } catch {
    return d.toUTCString()
  }
}

export function formatLocaleNumber(
  value: number,
  locale?: AppLocale | string | null,
  options?: Intl.NumberFormatOptions
): string {
  if (!Number.isFinite(value)) return "0"
  const targetLocale = getIntlLocale(locale)
  try {
    return new Intl.NumberFormat(targetLocale, options).format(value)
  } catch {
    return String(value)
  }
}

export function formatLocaleCurrency(
  amount: number,
  currency = "USD",
  locale?: AppLocale | string | null
): string {
  if (!Number.isFinite(amount)) return "$0.00"
  const targetLocale = getIntlLocale(locale)
  try {
    return new Intl.NumberFormat(targetLocale, {
      style: "currency",
      currency,
    }).format(amount)
  } catch {
    return `${amount.toFixed(2)} ${currency}`
  }
}
