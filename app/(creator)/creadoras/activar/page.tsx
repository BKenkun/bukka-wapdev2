import { Suspense } from "react"
import { CreatorActivateForm } from "@/components/creator/creator-activate-form"

export const dynamic = "force-dynamic"

export default function CreatorActivatePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#09090B] text-zinc-400 text-sm">
          Cargando invitación...
        </div>
      }
    >
      <CreatorActivateForm />
    </Suspense>
  )
}
