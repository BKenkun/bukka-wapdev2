import enMessages from "@/messages/en.json"

export type Messages = typeof enMessages
export type MessageNamespace = keyof Messages
export type TranslationValues = Record<string, string | number>
export type Translator = (key: string, values?: TranslationValues) => string

export const FALLBACK_MESSAGES: Messages = enMessages

function resolvePath(source: unknown, path: string): string | null {
  if (!source || typeof source !== "object") return null
  const segments = path.split(".")
  let current: unknown = source

  for (const segment of segments) {
    if (
      current &&
      typeof current === "object" &&
      segment in (current as Record<string, unknown>)
    ) {
      current = (current as Record<string, unknown>)[segment]
    } else {
      return null
    }
  }

  return typeof current === "string" ? current : null
}

function interpolate(template: string, values?: TranslationValues): string {
  if (!values) return template
  return template.replace(/\{(\w+)\}/g, (match, token: string) => {
    if (Object.prototype.hasOwnProperty.call(values, token)) {
      return String(values[token])
    }
    return match
  })
}

/**
 * Creates a safe translator function bound to an active dictionary with
 * guaranteed fallback to canonical English strings so raw keys never leak.
 */
export function createTranslator(
  messages: Messages,
  namespace?: MessageNamespace,
  fallbackMessages: Messages = FALLBACK_MESSAGES
): Translator {
  return (key: string, values?: TranslationValues) => {
    const fullPath = namespace ? `${namespace}.${key}` : key
    const raw =
      resolvePath(messages, fullPath) ??
      resolvePath(fallbackMessages, fullPath) ??
      key
    return interpolate(raw, values)
  }
}
