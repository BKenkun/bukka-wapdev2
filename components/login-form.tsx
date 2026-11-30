"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { signIn, getSession } from "next-auth/react"
import { AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  clearStoredSessionActivity,
  markSessionExpiredNotice,
  writeStoredLastActivity,
} from "@/lib/session-timeout"

interface LoginFormProps extends React.ComponentProps<"form"> {
  showRegisterLink?: boolean
  showForgotPassword?: boolean
  callbackUrl?: string
  heading?: string
  subtitle?: string
}

function getSafeRedirect(target?: string, fallback = "/admin"): string {
  if (!target) return fallback
  if (target.startsWith("/") && !target.startsWith("//")) {
    return target
  }
  return fallback
}

export function LoginForm({
  className,
  showRegisterLink = true,
  showForgotPassword = true,
  callbackUrl,
  heading = "Sign in to your account",
  subtitle = "Enter your email and password to continue",
  ...props
}: LoginFormProps) {
  const router = useRouter()
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsLoading(true)
    setError(null)

    const formData = new FormData(event.currentTarget)
    const email = (formData.get("email") as string)?.trim()
    const password = formData.get("password") as string

    try {
      const result = await signIn("credentials", {
        email,
        password,
        redirect: false,
      })

      if (result?.error) {
        if (result.error === "MissingCSRF" || result.error === "Configuration") {
          setError(
            "Cookies are blocked in this embedded preview. Enable third-party cookies or open the app in a new tab to log in."
          )
        } else {
          setError("Incorrect email or password")
        }
        setIsLoading(false)
        return
      }

      const session = await getSession()

      if (!session?.user) {
        setError(
          "Login succeeded, but your browser blocked saving the session cookie in this embedded frame. Open the app in a new tab to access admin."
        )
        setIsLoading(false)
        return
      }

      clearStoredSessionActivity()
      markSessionExpiredNotice(null)
      writeStoredLastActivity(session.user.id, Date.now())

      if (session.user.isAdmin) {
        router.push(getSafeRedirect(callbackUrl, "/admin"))
      } else {
        router.push("/")
      }
      router.refresh()
    } catch {
      setError("Error logging in")
      setIsLoading(false)
    }
  }

  return (
    <form
      className={cn("flex flex-col gap-6", className)}
      onSubmit={handleSubmit}
      {...props}
    >
      <div className="space-y-2">
        <h1
          className="text-2xl sm:text-[26px] font-bold tracking-tight text-balance"
          style={{ color: "var(--text-primary)", fontFamily: "var(--global-font)" }}
        >
          {heading}
        </h1>
        <p
          className="text-sm leading-relaxed"
          style={{ color: "var(--text-muted)" }}
        >
          {subtitle}
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 border p-3.5 text-sm leading-snug rounded-none"
          style={{
            borderColor: "var(--error-color, #DC2626)",
            backgroundColor: "color-mix(in srgb, var(--error-color, #DC2626) 10%, transparent)",
            color: "var(--error-color, #DC2626)",
          }}
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="space-y-4">
        <div className="space-y-2">
          <Label
            htmlFor="email"
            className="text-xs font-semibold tracking-wide"
            style={{ color: "var(--text-primary)" }}
          >
            Email
          </Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@email.com"
            required
            disabled={isLoading}
            className="h-11 rounded-none px-3.5 text-sm shadow-none transition-colors focus-visible:ring-1 focus-visible:ring-[var(--brand-color)]"
            style={{
              backgroundColor: "var(--form-input-bg)",
              borderColor: "var(--form-input-border)",
              color: "var(--form-input-text)",
            }}
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label
              htmlFor="password"
              className="text-xs font-semibold tracking-wide"
              style={{ color: "var(--text-primary)" }}
            >
              Password
            </Label>
            {showForgotPassword && (
              <a
                href="/?login=true"
                className="text-xs underline-offset-4 hover:underline transition-colors"
                style={{ color: "var(--text-muted)" }}
              >
                Forgot your password?
              </a>
            )}
          </div>
          <div className="relative">
            <Input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="••••••••"
              required
              disabled={isLoading}
              className="h-11 rounded-none pl-3.5 pr-11 text-sm shadow-none transition-colors focus-visible:ring-1 focus-visible:ring-[var(--brand-color)]"
              style={{
                backgroundColor: "var(--form-input-bg)",
                borderColor: "var(--form-input-border)",
                color: "var(--form-input-text)",
              }}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              disabled={isLoading}
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center transition-opacity hover:opacity-80 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--brand-color)]"
              style={{ color: "var(--text-muted)" }}
            >
              {showPassword ? (
                <EyeOff className="size-4" aria-hidden="true" />
              ) : (
                <Eye className="size-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-4 pt-1">
        <button
          type="submit"
          disabled={isLoading}
          className="btn-primary w-full min-h-[44px] flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
        >
          {isLoading ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              <span>Signing in...</span>
            </>
          ) : (
            <span>Sign In</span>
          )}
        </button>

        {showRegisterLink && (
          <p
            className="text-center text-sm"
            style={{ color: "var(--text-muted)" }}
          >
            Don&apos;t have an account?{" "}
            <a
              href="/?register=true"
              className="font-semibold underline underline-offset-4 transition-opacity hover:opacity-80"
              style={{ color: "var(--link-color, var(--brand-color))" }}
            >
              Sign Up
            </a>
          </p>
        )}
      </div>
    </form>
  )
}
