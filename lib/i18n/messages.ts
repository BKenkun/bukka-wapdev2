import { DEFAULT_LOCALE, type AppLocale } from "./config"
import { FALLBACK_MESSAGES, type Messages } from "./translate"

const messageCache = new Map<AppLocale, Messages>([
  [DEFAULT_LOCALE, FALLBACK_MESSAGES],
])

/**
 * Loads the translation dictionary for a given locale on demand.
 * Uses explicit static dynamic imports so Next.js bundles each locale chunk cleanly.
 */
export async function loadMessages(locale: AppLocale): Promise<Messages> {
  const cached = messageCache.get(locale)
  if (cached) return cached

  let loaded: Messages
  try {
    switch (locale) {
      case "es":
        loaded = (await import("@/messages/es.json")).default
        break
      case "fr":
        loaded = (await import("@/messages/fr.json")).default
        break
      case "de":
        loaded = (await import("@/messages/de.json")).default
        break
      case "pt":
        loaded = (await import("@/messages/pt.json")).default
        break
      case "it":
        loaded = (await import("@/messages/it.json")).default
        break
      case "ja":
        loaded = (await import("@/messages/ja.json")).default
        break
      case "zh":
        loaded = (await import("@/messages/zh.json")).default
        break
      case "ru":
        loaded = (await import("@/messages/ru.json")).default
        break
      case "en":
      default:
        loaded = FALLBACK_MESSAGES
        break
    }
  } catch (error) {
    console.error(`[i18n] Failed to load messages for locale "${locale}":`, error)
    loaded = FALLBACK_MESSAGES
  }

  messageCache.set(locale, loaded)
  return loaded
}
