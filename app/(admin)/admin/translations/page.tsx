import { TranslationsAdminClient } from "./translations-client"

export const dynamic = "force-dynamic"

export default function AdminTranslationsPage() {
  return (
    <div className="px-4 lg:px-6 space-y-6">
      <TranslationsAdminClient />
    </div>
  )
}
