"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldError,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { getRecaptchaToken, preloadRecaptcha } from "@/lib/recaptcha-client"
import { useTranslations } from "@/components/locale-provider"

const inputThemeStyle: React.CSSProperties = {
  backgroundColor: "var(--form-input-bg)",
  borderColor: "var(--form-input-border)",
  color: "var(--form-input-text)",
}

export function RegisterForm({
  className,
  ...props
}: React.ComponentProps<"form">) {
  const router = useRouter()
  const t = useTranslations("auth")
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  useEffect(() => {
    void preloadRecaptcha()
  }, [])

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsLoading(true)
    setError(null)

    const formData = new FormData(event.currentTarget)
    const name = formData.get("name") as string
    const email = formData.get("email") as string
    const password = formData.get("password") as string
    const confirmPassword = formData.get("confirmPassword") as string

    if (password !== confirmPassword) {
      setError(t("errPasswordsMismatch"))
      setIsLoading(false)
      return
    }

    if (password.length < 6) {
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
        body: JSON.stringify({ name, email, password, recaptchaToken }),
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

      router.push("/?registered=true")
    } catch {
      setError(t("errCreateFailed"))
      setIsLoading(false)
    }
  }

  return (
    <form
      className={cn("flex flex-col gap-6", className)}
      onSubmit={handleSubmit}
      {...props}
    >
      <FieldGroup>
        <div className="flex flex-col items-center gap-1 text-center">
          <h1
            className="text-2xl font-bold"
            style={{ color: "var(--text-primary)" }}
          >
            {t("createAccountHeading")}
          </h1>
          <p
            className="text-sm text-balance"
            style={{ color: "var(--text-muted)" }}
          >
            {t("createAccountSubtitle")}
          </p>
        </div>

        {error && (
          <FieldError>{error}</FieldError>
        )}

        <Field>
          <FieldLabel htmlFor="name">{t("name")}</FieldLabel>
          <Input
            id="name"
            name="name"
            type="text"
            placeholder={t("namePlaceholder")}
            required
            disabled={isLoading}
            style={inputThemeStyle}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="email">{t("email")}</FieldLabel>
          <Input
            id="email"
            name="email"
            type="email"
            placeholder={t("emailPlaceholder")}
            required
            disabled={isLoading}
            style={inputThemeStyle}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="password">{t("password")}</FieldLabel>
          <Input
            id="password"
            name="password"
            type="password"
            placeholder={t("passwordMinPlaceholder")}
            required
            disabled={isLoading}
            style={inputThemeStyle}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="confirmPassword">{t("confirmPassword")}</FieldLabel>
          <Input
            id="confirmPassword"
            name="confirmPassword"
            type="password"
            placeholder={t("confirmPasswordPlaceholder")}
            required
            disabled={isLoading}
            style={inputThemeStyle}
          />
        </Field>

        <Field>
          <Button type="submit" disabled={isLoading}>
            {isLoading ? t("creatingAccount") : t("createAccount")}
          </Button>
          <FieldDescription
            className="text-center"
            style={{ color: "var(--text-muted)" }}
          >
            {t("alreadyHaveAccount")}{" "}
            <a
              href="/?login=true"
              className="underline underline-offset-4 transition-opacity hover:opacity-80"
              style={{ color: "var(--link-color, var(--brand-color))" }}
            >
              {t("logIn")}
            </a>
          </FieldDescription>
        </Field>
      </FieldGroup>
    </form>
  )
}
