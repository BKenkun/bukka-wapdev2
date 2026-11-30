import type React from "react"
import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Portal de Creadoras",
  description: "Panel privado de métricas, referidos y liquidaciones para creadoras",
  robots: {
    index: false,
    follow: false,
  },
}

export default function CreatorPortalLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="dark min-h-screen bg-[#09090B] text-zinc-100 selection:bg-sky-500/30">
      {children}
    </div>
  )
}
