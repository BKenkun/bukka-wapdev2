"use client"

import { signOut } from "next-auth/react"
import {
  clearStoredSessionActivity,
  markSessionExpiredNotice,
} from "@/lib/session-timeout"

interface ClientSignOutOptions {
  redirectTo?: string | null
  preserveExpiredNotice?: boolean
}

function sanitizeRedirectPath(redirectTo?: string | null): string | null {
  if (!redirectTo) return null
  // Only allow safe relative paths within the same origin
  if (redirectTo.startsWith("/") && !redirectTo.startsWith("//")) {
    return redirectTo
  }
  return "/"
}

/**
 * Reliably terminates the user's Auth.js session across both Partitioned (CHIPS/iframe)
 * and unpartitioned browser cookie jars, avoiding CSRF cookie collisions on sign-out.
 */
export async function performClientSignOut(options: ClientSignOutOptions = {}): Promise<void> {
  const { redirectTo = "/", preserveExpiredNotice = false } = options

  clearStoredSessionActivity()
  if (!preserveExpiredNotice) {
    markSessionExpiredNotice(null)
  }

  // 1. Run standard NextAuth signOut without redirect so any server events fire when valid
  try {
    await signOut({ redirect: false })
  } catch {
    // Continue to guaranteed server cookie clearing even if Auth.js CSRF fails
  }

  // 2. Guaranteed server-side clearing of all Auth.js session/CSRF/chunked cookie jars
  try {
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "include",
      headers: {
        "X-Requested-With": "fetch",
      },
    })
  } catch {
    // Best-effort fallback
  }

  // 3. Notify other open tabs & SessionProvider instances immediately
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel("next-auth")
      channel.postMessage({ event: "session", data: { trigger: "signout" } })
      channel.close()
    }
  } catch {
    // Ignore BroadcastChannel errors in restricted contexts
  }

  const safeTarget = sanitizeRedirectPath(redirectTo)
  if (safeTarget && typeof window !== "undefined") {
    window.location.assign(safeTarget)
  }
}
