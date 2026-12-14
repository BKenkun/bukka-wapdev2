"use client"

import { Suspense, useEffect } from "react"
import type { Session } from "next-auth"
import { SessionProvider } from "next-auth/react"
import { Toaster } from "@/components/ui/sonner"
import { SubscriptionProvider } from "@/components/subscription-provider"
import { AuthModalProvider } from "@/components/auth/auth-modal-provider"
import { SessionTimeoutProvider } from "@/components/auth/session-timeout-provider"
import { SessionTimeoutModal } from "@/components/auth/session-timeout-modal"
import { ReferralAttribution } from "@/components/referral-attribution"
import { LocaleProvider } from "@/components/locale-provider"
import { DEFAULT_LOCALE, type AppLocale } from "@/lib/i18n/config"
import { FALLBACK_MESSAGES, type Messages } from "@/lib/i18n/translate"

interface ProvidersProps {
  children: React.ReactNode
  initialLocale?: AppLocale
  initialMessages?: Messages
  initialSession?: Session | null
}

export function Providers({
  children,
  initialLocale = DEFAULT_LOCALE,
  initialMessages = FALLBACK_MESSAGES,
  initialSession = null,
}: ProvidersProps) {
  useEffect(() => {
    const handleResizeObserverLoopError = (event: ErrorEvent) => {
      if (
        event.message === "ResizeObserver loop completed with undelivered notifications." ||
        event.message === "ResizeObserver loop limit exceeded"
      ) {
        event.stopImmediatePropagation()
        event.preventDefault()
      }
    }

    window.addEventListener("error", handleResizeObserverLoopError, true)
    return () => {
      window.removeEventListener("error", handleResizeObserverLoopError, true)
    }
  }, [])

  return (
    <SessionProvider
      session={initialSession}
      refetchInterval={0}
      refetchOnWindowFocus={false}
      refetchWhenOffline={false}
    >
      <LocaleProvider initialLocale={initialLocale} initialMessages={initialMessages}>
        <SubscriptionProvider>
          <AuthModalProvider>
            <SessionTimeoutProvider>
              <Suspense fallback={null}>
                <ReferralAttribution />
              </Suspense>
              {children}
              <SessionTimeoutModal />
              <Toaster />
            </SessionTimeoutProvider>
          </AuthModalProvider>
        </SubscriptionProvider>
      </LocaleProvider>
    </SessionProvider>
  )
}
