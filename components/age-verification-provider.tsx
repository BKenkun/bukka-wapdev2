"use client"

import * as React from "react"
import { AgeVerificationModal } from "./age-verification-modal"

const STORAGE_KEY = "age-verified"
const COOKIE_NAME = "age-verified"

export interface AgeVerificationClientSettings {
  enabled: boolean
  okysafeEnabled: boolean
  title: string
  description: string
  enterButtonText?: string
  exitButtonText: string
  exitUrl: string
}

const DEFAULT_SETTINGS: AgeVerificationClientSettings = {
  enabled: true,
  okysafeEnabled: true,
  title: "This is an Adult Website",
  description:
    "This website contains age-restricted material, including nudity and explicit depictions of sexual activity. By entering, you affirm that you are at least 18 years of age or the age of majority in the jurisdiction from which you are accessing the website, and that you consent to viewing sexually explicit content.",
  enterButtonText: "Yes, I'm older than 18",
  exitButtonText: "I am under 18 - Exit",
  exitUrl: "https://www.google.com",
}

function persistVerificationClient() {
  try {
    sessionStorage.setItem(STORAGE_KEY, "true")
  } catch {
    // Ignore storage access restrictions
  }

  try {
    const isHttps =
      typeof window !== "undefined" && window.location.protocol === "https:"
    document.cookie = `${COOKIE_NAME}=true; path=/; SameSite=Lax${
      isHttps ? "; Secure" : ""
    }`
  } catch {
    // Ignore cookie write errors
  }
}

interface AgeVerificationProviderProps {
  children: React.ReactNode
  initialSettings?: AgeVerificationClientSettings
  initialVerified?: boolean
}

export function AgeVerificationProvider({
  children,
  initialSettings = DEFAULT_SETTINGS,
  initialVerified = false,
}: AgeVerificationProviderProps) {
  const settings = initialSettings
  const [isVerified, setIsVerified] = React.useState<boolean>(
    !settings.enabled || initialVerified
  )
  const [callbackError, setCallbackError] = React.useState<string>("")

  React.useEffect(() => {
    if (!settings.enabled) {
      setIsVerified(true)
      return
    }

    const params = new URLSearchParams(window.location.search)
    const avResult = params.get("av")

    if (avResult === "success") {
      persistVerificationClient()
      params.delete("av")
      const nextSearch = params.toString()
      const cleanUrl = `${window.location.pathname}${
        nextSearch ? `?${nextSearch}` : ""
      }${window.location.hash}`
      window.history.replaceState({}, "", cleanUrl)
      setIsVerified(true)
      return
    }

    if (avResult === "failed") {
      setCallbackError(
        "Verification was not completed successfully. Please try again."
      )
      params.delete("av")
      const nextSearch = params.toString()
      const cleanUrl = `${window.location.pathname}${
        nextSearch ? `?${nextSearch}` : ""
      }${window.location.hash}`
      window.history.replaceState({}, "", cleanUrl)
    } else if (avResult === "error") {
      setCallbackError(
        "There was an error during verification. Please try again."
      )
      params.delete("av")
      const nextSearch = params.toString()
      const cleanUrl = `${window.location.pathname}${
        nextSearch ? `?${nextSearch}` : ""
      }${window.location.hash}`
      window.history.replaceState({}, "", cleanUrl)
    }

    if (isVerified) return

    try {
      if (sessionStorage.getItem(STORAGE_KEY) === "true") {
        persistVerificationClient()
        setIsVerified(true)
      }
    } catch {
      // Ignore storage access errors
    }
  }, [settings.enabled, isVerified])

  const handleVerified = React.useCallback(() => {
    persistVerificationClient()
    setIsVerified(true)
  }, [])

  // Block rendering of all adult content until verification passes
  if (settings.enabled && !isVerified) {
    return (
      <AgeVerificationModal
        enabled={settings.enabled}
        okysafeEnabled={settings.okysafeEnabled}
        title={settings.title}
        description={settings.description}
        enterButtonText={settings.enterButtonText}
        exitButtonText={settings.exitButtonText}
        exitUrl={settings.exitUrl}
        initialError={callbackError}
        onVerified={handleVerified}
      />
    )
  }

  return <>{children}</>
}
