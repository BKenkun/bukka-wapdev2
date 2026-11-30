import { redirect } from "next/navigation"
import { getCreatorSession } from "@/lib/creator-auth"
import { CreatorLoginForm } from "@/components/creator/creator-login-form"

export const dynamic = "force-dynamic"

export default async function CreatorLoginPage() {
  const session = await getCreatorSession()
  if (session) {
    redirect("/creadoras")
  }
  return <CreatorLoginForm />
}
