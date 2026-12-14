import { Suspense } from "react"
import { ResetPasswordForm } from "@/components/reset-password-form"
import { getRequestLocale, getTranslations } from "@/lib/i18n/server"
import Link from "next/link"

function ResetPasswordContent() {
  return <ResetPasswordForm />
}

export default async function ResetPasswordPage() {
  const locale = await getRequestLocale()
  const tCommon = await getTranslations("common", locale)

  return (
    <div
      className="grid min-h-svh lg:grid-cols-2"
      style={{
        backgroundColor: "var(--global-bg)",
        color: "var(--text-primary)",
      }}
    >
      <div className="flex flex-col gap-4 p-6 md:p-10">
        <div className="flex justify-center gap-2 md:justify-start">
          <Link href="/" className="flex items-center gap-2">
            <span
              className="text-2xl lg:text-3xl font-[900] tracking-tight font-['Montserrat']"
              style={{ color: "var(--text-primary)" }}
            >
              Bukkakery
            </span>
          </Link>
        </div>
        <div className="flex flex-1 items-center justify-center">
          <div className="w-full max-w-xs">
            <Suspense
              fallback={
                <div
                  className="text-center text-sm"
                  style={{ color: "var(--text-muted)" }}
                >
                  {tCommon("loading")}
                </div>
              }
            >
              <ResetPasswordContent />
            </Suspense>
          </div>
        </div>
      </div>
      <div className="bg-muted relative hidden lg:block">
        <img
          src="/images/background.png"
          alt="Bukkakery"
          className="absolute inset-0 h-full w-full object-cover dark:brightness-[0.2] dark:grayscale"
        />
      </div>
    </div>
  )
}
