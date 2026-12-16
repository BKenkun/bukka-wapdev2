import { Suspense } from "react"
import { getRandomPerformerGalleryCandidates } from "@/lib/performer-gallery"
import { getRequestLocale, getTranslations } from "@/lib/i18n/server"
import { ResetPasswordForm } from "@/components/reset-password-form"

export const dynamic = "force-dynamic"
export const revalidate = 0

export default async function ResetPasswordPage() {
  const [galleryCandidates, locale] = await Promise.all([
    getRandomPerformerGalleryCandidates(10),
    getRequestLocale(),
  ])
  const tCommon = await getTranslations("common", locale)

  return (
    <Suspense
      fallback={
        <div
          className="min-h-svh flex items-center justify-center text-sm"
          style={{
            backgroundColor: "var(--global-bg)",
            color: "var(--text-muted)",
            fontFamily: "var(--global-font)",
          }}
        >
          {tCommon("loading")}
        </div>
      }
    >
      <ResetPasswordForm galleryCandidates={galleryCandidates} />
    </Suspense>
  )
}
