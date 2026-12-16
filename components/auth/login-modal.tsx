"use client"

import * as React from "react"
import { useState } from "react"
import { signIn } from "next-auth/react"
import { useRouter } from "next/navigation"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Loader2, Mail, ArrowLeft } from "lucide-react"
import { getRecaptchaToken, preloadRecaptcha } from "@/lib/recaptcha-client"
import {
  clearStoredSessionActivity,
  markSessionExpiredNotice,
} from "@/lib/session-timeout"
import { useTranslations } from "@/components/locale-provider"

interface LoginModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  defaultView?: "login" | "register" | "forgot-password"
  callbackUrl?: string | null
}

type ModalView = "login" | "register" | "forgot-password" | "forgot-password-success"

const inputStyles = "rounded-none"
const inputStyle = {
  backgroundColor: "var(--form-input-bg)",
  borderColor: "var(--form-input-border)",
  color: "var(--form-input-text)",
}

export function LoginModal({ open, onOpenChange, defaultView = "login", callbackUrl }: LoginModalProps) {
  const router = useRouter()
  const t = useTranslations("auth")
  const [view, setView] = useState<ModalView>(defaultView)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")
  const [forgotPasswordEmail, setForgotPasswordEmail] = useState("")

  const [loginData, setLoginData] = useState({
    email: "",
    password: "",
  })

  const [registerData, setRegisterData] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  })

  React.useEffect(() => {
    if (open) {
      setView(defaultView)
      setError("")
      setSuccess("")
      setForgotPasswordEmail("")
    }
  }, [open, defaultView])

  React.useEffect(() => {
    setError("")
    setSuccess("")
  }, [view])

  React.useEffect(() => {
    if (open && view === "register") {
      void preloadRecaptcha()
    }
  }, [open, view])

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoading(true)
    setError("")

    try {
      const result = await signIn("credentials", {
        email: loginData.email.trim(),
        password: loginData.password,
        redirect: false,
      })

      if (result?.error) {
        if (result.error === "MissingCSRF" || result.error === "Configuration") {
          setError(t("errCookiesBlocked"))
        } else {
          setError(t("errInvalidCredentials"))
        }
        setIsLoading(false)
        return
      }

      clearStoredSessionActivity()
      markSessionExpiredNotice(null)
      setIsLoading(false)
      onOpenChange(false)
      if (callbackUrl) {
        router.push(callbackUrl)
      } else {
        router.refresh()
      }
    } catch {
      setError(t("errLoginFailed"))
      setIsLoading(false)
    }
  }

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoading(true)
    setError("")

    if (registerData.password !== registerData.confirmPassword) {
      setError(t("errPasswordsMismatch"))
      setIsLoading(false)
      return
    }

    if (registerData.password.length < 6) {
      setError(t("errPasswordTooShort"))
      setIsLoading(false)
      return
    }

    try {
      const recaptchaToken = await getRecaptchaToken("REGISTER")

      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: registerData.name,
          email: registerData.email,
          password: registerData.password,
          recaptchaToken,
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        if (data.code === "RECAPTCHA_FAILED") {
          setError(t("errVerificationFailed"))
        } else {
          setError(data.error || t("errCreateFailed"))
        }
        setIsLoading(false)
        return
      }

      setSuccess(t("emailSent"))
      setRegisterData({ name: "", email: "", password: "", confirmPassword: "" })
      setIsLoading(false)

      setTimeout(() => {
        setView("login")
        setSuccess("")
      }, 3000)
    } catch {
      setError(t("errCreateFailed"))
      setIsLoading(false)
    }
  }

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoading(true)
    setError("")

    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: forgotPasswordEmail }),
      })

      const data = await response.json()

      if (!response.ok) {
        setError(data.error || t("errRequestFailed"))
        setIsLoading(false)
        return
      }

      setView("forgot-password-success")
      setIsLoading(false)
    } catch {
      setError(t("errRequestFailed"))
      setIsLoading(false)
    }
  }

  const getTitle = () => {
    switch (view) {
      case "login":
        return t("logIn")
      case "register":
        return t("createAccount")
      case "forgot-password":
        return t("resetPassword")
      case "forgot-password-success":
        return t("emailSent")
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className="sm:max-w-[400px] p-0 gap-0 rounded-none"
        style={{ backgroundColor: "var(--global-bg)", borderColor: "var(--border-color)" }}
      >
        <DialogHeader className="p-6 pb-0">
          <DialogTitle className="text-xl font-bold text-center" style={{ color: "var(--text-primary)" }}>
            {getTitle()}
          </DialogTitle>
        </DialogHeader>

        {(view === "login" || view === "register") && (
          <div className="flex mx-6 mt-4" style={{ borderBottom: "1px solid var(--border-color)" }}>
            <button
              type="button"
              onClick={() => setView("login")}
              className="flex-1 pb-3 text-sm font-medium transition-colors cursor-pointer"
              style={{
                color: view === "login" ? "var(--accent-color)" : "var(--text-muted)",
                borderBottom: view === "login" ? "2px solid var(--accent-color)" : "2px solid transparent",
              }}
            >
              {t("logIn")}
            </button>
            <button
              type="button"
              onClick={() => setView("register")}
              className="flex-1 pb-3 text-sm font-medium transition-colors cursor-pointer"
              style={{
                color: view === "register" ? "var(--accent-color)" : "var(--text-muted)",
                borderBottom: view === "register" ? "2px solid var(--accent-color)" : "2px solid transparent",
              }}
            >
              {t("signUp")}
            </button>
          </div>
        )}

        {view === "login" && (
          <form onSubmit={handleLoginSubmit} className="p-6 space-y-5">
            {error && (
              <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-sm p-3">
                {error}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="login-email" className="text-sm" style={{ color: "var(--text-primary)" }}>
                {t("email")}
              </Label>
              <Input
                id="login-email"
                type="email"
                placeholder={t("emailPlaceholder")}
                value={loginData.email}
                onChange={(e) => setLoginData({ ...loginData, email: e.target.value })}
                required
                disabled={isLoading}
                className={inputStyles}
                style={inputStyle}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="login-password" className="text-sm" style={{ color: "var(--text-primary)" }}>
                {t("password")}
              </Label>
              <Input
                id="login-password"
                type="password"
                placeholder="••••••••"
                value={loginData.password}
                onChange={(e) => setLoginData({ ...loginData, password: e.target.value })}
                required
                disabled={isLoading}
                className={inputStyles}
                style={inputStyle}
              />
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {t("loggingIn")}
                </span>
              ) : (
                t("logIn")
              )}
            </button>

            <div className="text-center">
              <button
                type="button"
                onClick={() => setView("forgot-password")}
                className="text-sm transition-colors cursor-pointer"
                style={{ color: "var(--text-muted)" }}
              >
                {t("forgotPassword")}
              </button>
            </div>
          </form>
        )}

        {view === "register" && (
          <form onSubmit={handleRegisterSubmit} className="p-6 space-y-4">
            {error && (
              <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-sm p-3">
                {error}
              </div>
            )}

            {success && (
              <div className="bg-green-500/10 border border-green-500/20 text-green-400 text-sm p-3">
                {success}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="register-name" className="text-sm" style={{ color: "var(--text-primary)" }}>
                {t("name")}
              </Label>
              <Input
                id="register-name"
                type="text"
                placeholder={t("namePlaceholder")}
                value={registerData.name}
                onChange={(e) => setRegisterData({ ...registerData, name: e.target.value })}
                required
                disabled={isLoading}
                className={inputStyles}
                style={inputStyle}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="register-email" className="text-sm" style={{ color: "var(--text-primary)" }}>
                {t("email")}
              </Label>
              <Input
                id="register-email"
                type="email"
                placeholder={t("emailPlaceholder")}
                value={registerData.email}
                onChange={(e) => setRegisterData({ ...registerData, email: e.target.value })}
                required
                disabled={isLoading}
                className={inputStyles}
                style={inputStyle}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="register-password" className="text-sm" style={{ color: "var(--text-primary)" }}>
                {t("password")}
              </Label>
              <Input
                id="register-password"
                type="password"
                placeholder={t("passwordMinPlaceholder")}
                value={registerData.password}
                onChange={(e) => setRegisterData({ ...registerData, password: e.target.value })}
                required
                disabled={isLoading}
                className={inputStyles}
                style={inputStyle}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="register-confirm" className="text-sm" style={{ color: "var(--text-primary)" }}>
                {t("confirmPassword")}
              </Label>
              <Input
                id="register-confirm"
                type="password"
                placeholder={t("confirmPasswordPlaceholder")}
                value={registerData.confirmPassword}
                onChange={(e) => setRegisterData({ ...registerData, confirmPassword: e.target.value })}
                required
                disabled={isLoading}
                className={inputStyles}
                style={inputStyle}
              />
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {t("creatingAccount")}
                </span>
              ) : (
                t("createAccount")
              )}
            </button>
          </form>
        )}

        {view === "forgot-password" && (
          <div className="p-6 space-y-5">
            <button
              type="button"
              onClick={() => setView("login")}
              className="flex items-center gap-2 text-sm transition-colors"
              style={{ color: "var(--text-muted)" }}
            >
              <ArrowLeft className="w-4 h-4" />
              {t("back")}
            </button>

            <p className="text-sm text-center" style={{ color: "var(--text-muted)" }}>
              {t("forgotInstructions")}
            </p>

            <form onSubmit={handleForgotPasswordSubmit} className="space-y-5">
              {error && (
                <div className="bg-red-500/10 border border-red-500/20 text-red-400 text-sm p-3">
                  {error}
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="forgot-email" className="text-sm" style={{ color: "var(--text-primary)" }}>
                  {t("email")}
                </Label>
                <Input
                  id="forgot-email"
                  type="email"
                  placeholder={t("emailPlaceholder")}
                  value={forgotPasswordEmail}
                  onChange={(e) => setForgotPasswordEmail(e.target.value)}
                  required
                  disabled={isLoading}
                  className={inputStyles}
                  style={inputStyle}
                />
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isLoading ? (
                  <span className="flex items-center justify-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t("sending")}
                  </span>
                ) : (
                  t("sendLink")
                )}
              </button>
            </form>
          </div>
        )}

        {view === "forgot-password-success" && (
          <div className="p-6 space-y-6">
            <div className="flex flex-col items-center gap-4 text-center">
              <div className="w-16 h-16 bg-green-500/20 flex items-center justify-center">
                <Mail className="w-8 h-8 text-green-500" />
              </div>
              <p className="text-sm" style={{ color: "var(--text-primary)" }}>
                {t("sentLinkTo", { email: forgotPasswordEmail })}
              </p>
              <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                {t("resetEmailHint")}
              </p>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                {t("linkExpires")}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setView("login")}
              className="w-full btn-primary"
            >
              {t("backToLogin")}
            </button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
