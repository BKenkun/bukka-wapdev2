"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react"
import { useRouter } from "next/navigation"
import { useSession } from "next-auth/react"
import {
  DEFAULT_LOCALE,
  LOCALE_META,
  isSupportedLocale,
  type AppLocale,
} from "@/lib/i18n/config"
import { loadMessages } from "@/lib/i18n/messages"
import {
  FALLBACK_MESSAGES,
  createTranslator,
  type MessageNamespace,
  type Messages,
  type Translator,
} from "@/lib/i18n/translate"

interface LocaleContextValue {
  locale: AppLocale
  intlLocale: string
  editorialDateLocale: string
  messages: Messages
  setLocale: (nextLocale: AppLocale) => Promise<void>
  isUpdating: boolean
}

const LocaleContext = createContext<LocaleContextValue | undefined>(undefined)

interface LocaleProviderProps {
  initialLocale?: AppLocale
  initialMessages?: Messages
  children: React.ReactNode
}

export function LocaleProvider({
  initialLocale = DEFAULT_LOCALE,
  initialMessages = FALLBACK_MESSAGES,
  children,
}: LocaleProviderProps) {
  const router = useRouter()
  const { status, update } = useSession()
  const [locale, setLocaleState] = useState<AppLocale>(initialLocale)
  const [messages, setMessagesState] = useState<Messages>(initialMessages)
  const [isUpdating, setIsUpdating] = useState(false)

  useEffect(() => {
    setLocaleState(initialLocale)
  }, [initialLocale])

  useEffect(() => {
    setMessagesState(initialMessages)
  }, [initialMessages])

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = locale
    }
  }, [locale])

  const setLocale = useCallback(
    async (nextLocale: AppLocale) => {
      if (!isSupportedLocale(nextLocale) || nextLocale === locale) return

      const previousLocale = locale
      const previousMessages = messages
      setLocaleState(nextLocale)
      setIsUpdating(true)

      if (typeof document !== "undefined") {
        document.documentElement.lang = nextLocale
      }

      try {
        const [nextMessages, res] = await Promise.all([
          loadMessages(nextLocale),
          fetch("/api/locale", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({ locale: nextLocale }),
          }),
        ])

        if (!res.ok) {
          throw new Error("Failed to update locale")
        }

        setMessagesState(nextMessages)

        if (status === "authenticated") {
          await update().catch(() => {})
        }

        router.refresh()
      } catch (error) {
        console.error("[LocaleProvider] Error changing locale:", error)
        setLocaleState(previousLocale)
        setMessagesState(previousMessages)
        if (typeof document !== "undefined") {
          document.documentElement.lang = previousLocale
        }
      } finally {
        setIsUpdating(false)
      }
    },
    [locale, messages, router, status, update]
  )

  const meta = LOCALE_META[locale] ?? LOCALE_META[DEFAULT_LOCALE]

  return (
    <LocaleContext.Provider
      value={{
        locale,
        intlLocale: meta.intlLocale,
        editorialDateLocale: meta.editorialDateLocale,
        messages,
        setLocale,
        isUpdating,
      }}
    >
      {children}
    </LocaleContext.Provider>
  )
}

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext)
  if (!ctx) {
    const meta = LOCALE_META[DEFAULT_LOCALE]
    return {
      locale: DEFAULT_LOCALE,
      intlLocale: meta.intlLocale,
      editorialDateLocale: meta.editorialDateLocale,
      messages: FALLBACK_MESSAGES,
      setLocale: async () => {},
      isUpdating: false,
    }
  }
  return ctx
}

export function useTranslations(namespace?: MessageNamespace): Translator {
  const { messages } = useLocale()
  return useMemo(
    () => createTranslator(messages, namespace),
    [messages, namespace]
  )
}
