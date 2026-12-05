import type { Metadata } from "next"
import { EmailPreferencesClient } from "@/components/email-preferences-client"

export const metadata: Metadata = {
  title: "Email Preferences",
  description: "Manage your BUKKAKERY email notification preferences or unsubscribe.",
  robots: {
    index: false,
    follow: false,
  },
}

interface UnsubscribePageProps {
  searchParams: Promise<{
    token?: string
    action?: string
  }>
}

export default async function UnsubscribePage({ searchParams }: UnsubscribePageProps) {
  const params = await searchParams
  const token = typeof params.token === "string" ? params.token : null
  const action = typeof params.action === "string" ? params.action : null

  return <EmailPreferencesClient token={token} action={action} />
}
