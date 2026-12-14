import { redirect } from "next/navigation"
import { getCreatorSession } from "@/lib/creator-auth"
import { getRandomPerformerGalleryCandidates } from "@/lib/performer-gallery"
import { CreatorLoginForm } from "@/components/creator/creator-login-form"

export const dynamic = "force-dynamic"
export const revalidate = 0

export default async function CreatorLoginPage() {
  const [session, galleryCandidates] = await Promise.all([
    getCreatorSession(),
    getRandomPerformerGalleryCandidates(10),
  ])

  if (session) {
    redirect("/creadoras")
  }

  return <CreatorLoginForm galleryCandidates={galleryCandidates} />
}
