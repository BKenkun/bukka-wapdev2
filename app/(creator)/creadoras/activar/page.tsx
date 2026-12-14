import { Suspense } from "react"
import { getRandomPerformerGalleryCandidates } from "@/lib/performer-gallery"
import { CreatorActivateForm } from "@/components/creator/creator-activate-form"

export const dynamic = "force-dynamic"
export const revalidate = 0

export default async function CreatorActivatePage() {
  const galleryCandidates = await getRandomPerformerGalleryCandidates(10)

  return (
    <Suspense
      fallback={
        <div
          className="min-h-screen flex items-center justify-center text-sm"
          style={{
            backgroundColor: "var(--global-bg)",
            color: "var(--text-muted)",
          }}
        >
          Loading...
        </div>
      }
    >
      <CreatorActivateForm galleryCandidates={galleryCandidates} />
    </Suspense>
  )
}
