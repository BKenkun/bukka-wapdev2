"use client"

import { useState } from "react"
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
import { IconMail } from "@tabler/icons-react"
import { useTranslations } from "@/components/locale-provider"

const inputThemeStyle: React.CSSProperties = {
  backgroundColor: "var(--form-input-bg)",
  borderColor: "var(--form-input-border)",
  color: "var(--form-input-text)",
}

export function ForgotPasswordForm({
  className,
  ...props
}: React.ComponentProps<"form">) {
  const t = useTranslations("auth")
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isSuccess, setIsSuccess] = useState(false)
  const [email, setEmail] = useState("")

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsLoading(true)
    setError(null)

    const formData = new FormData(event.currentTarget)
    const emailValue = formData.get("email") as string
    setEmail(emailValue)

    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: emailValue }),
      })

      const data = await response.json()

      if (!response.ok) {
        setError(data.error || t("errRequestFailed"))
        setIsLoading(false)
        return
      }

      setIsSuccess(true)
    } catch {
      setError(t("errRequestFailed"))
    } finally {
      setIsLoading(false)
    }
  }

  if (isSuccess) {
    return (
      <div className={cn("flex flex-col gap-6", className)}>
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="w-16 h-16 bg-green-500/20 flex items-center justify-center">
            <IconMail className="w-8 h-8 text-green-500" />
          </div>
          <h1
            className="text-2xl font-bold"
            style={{ color: "var(--text-primary)" }}
          >
            {t("checkYourEmail")}
          </h1>
          <p
            className="text-sm text-balance"
            style={{ color: "var(--text-muted)" }}
          >
            {t("ifAccountExistsPrefix")}{" "}
            <strong style={{ color: "var(--text-primary)" }}>{email}</strong>
            {t("ifAccountExistsSuffix")}
          </p>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            {t("linkExpires")}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <a
            href="/?login=true"
            className="text-sm text-center underline underline-offset-4 transition-opacity hover:opacity-80"
            style={{ color: "var(--link-color, var(--brand-color))" }}
          >
            {t("backToLogin")}
          </a>
        </div>
      </div>
    )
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
            {t("resetPassword")}
          </h1>
          <p
            className="text-sm text-balance"
            style={{ color: "var(--text-muted)" }}
          >
            {t("forgotInstructions")}
          </p>
        </div>

        {error && (
          <FieldError>{error}</FieldError>
        )}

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
          <Button type="submit" disabled={isLoading}>
            {isLoading ? t("sending") : t("sendLink")}
          </Button>
          <FieldDescription
            className="text-center"
            style={{ color: "var(--text-muted)" }}
          >
            {t("rememberedPassword")}{" "}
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
