import type React from "react"
import { randomInt } from "crypto"
import Link from "next/link"
import { redirect } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { LoginForm } from "@/components/login-form"
import {
  AdminLoginGallery,
  type AdminLoginGalleryCandidate,
} from "@/components/admin-login-gallery"

export const dynamic = "force-dynamic"
export const revalidate = 0

function getSafeCallbackUrl(raw?: string): string {
  if (raw && raw.startsWith("/") && !raw.startsWith("//")) {
    return raw
  }
  return "/admin"
}

function shuffleWithCrypto<T>(items: T[]): T[] {
  const list = [...items]
  for (let i = list.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    const tmp = list[i]
    list[i] = list[j]
    list[j] = tmp
  }
  return list
}

async function getRandomPerformerGalleryCandidates(
  limit = 8
): Promise<AdminLoginGalleryCandidate[]> {
  try {
    const [photos, performers] = await Promise.all([
      prisma.performerPhoto.findMany({
        select: {
          imageUrl: true,
          caption: true,
          performer: {
            select: {
              name: true,
              slug: true,
            },
          },
        },
      }),
      prisma.performer.findMany({
        select: {
          name: true,
          slug: true,
          galleryImages: true,
          coverImage: true,
          profileImage: true,
        },
      }),
    ])

    const seen = new Set<string>()
    const galleryPool: AdminLoginGalleryCandidate[] = []

    const addUnique = (
      target: AdminLoginGalleryCandidate[],
      candidate: AdminLoginGalleryCandidate
    ) => {
      const url = candidate.imageUrl?.trim()
      if (!url || seen.has(url)) return
      seen.add(url)
      target.push({ ...candidate, imageUrl: url })
    }

    // 1. Primary pool: all performer gallery photos (PerformerPhoto + Performer.galleryImages)
    for (const photo of photos) {
      addUnique(galleryPool, {
        imageUrl: photo.imageUrl,
        performerName: photo.performer.name,
        performerSlug: photo.performer.slug,
        caption: photo.caption,
      })
    }

    for (const performer of performers) {
      if (Array.isArray(performer.galleryImages)) {
        for (const imageUrl of performer.galleryImages) {
          addUnique(galleryPool, {
            imageUrl,
            performerName: performer.name,
            performerSlug: performer.slug,
          })
        }
      }
    }

    if (galleryPool.length > 0) {
      return shuffleWithCrypto(galleryPool).slice(0, limit)
    }

    // 2. Fallback only if no gallery photos exist yet: performer covers/portraits
    const fallbackPool: AdminLoginGalleryCandidate[] = []
    for (const performer of performers) {
      if (performer.coverImage) {
        addUnique(fallbackPool, {
          imageUrl: performer.coverImage,
          performerName: performer.name,
          performerSlug: performer.slug,
        })
      }
      if (performer.profileImage) {
        addUnique(fallbackPool, {
          imageUrl: performer.profileImage,
          performerName: performer.name,
          performerSlug: performer.slug,
        })
      }
    }

    return shuffleWithCrypto(fallbackPool).slice(0, limit)
  } catch (error) {
    console.error("Error loading random performer gallery photos:", error)
    return []
  }
}

interface AdminLoginPageProps {
  searchParams: Promise<{ callbackUrl?: string }>
}

export default async function AdminLoginPage({
  searchParams,
}: AdminLoginPageProps) {
  const [session, resolvedParams, galleryCandidates] = await Promise.all([
    auth(),
    searchParams,
    getRandomPerformerGalleryCandidates(8),
  ])

  const safeCallbackUrl = getSafeCallbackUrl(resolvedParams.callbackUrl)

  if (session?.user?.isAdmin) {
    redirect(safeCallbackUrl)
  }

  const currentYear = new Date().getFullYear()

  return (
    <main
      className="min-h-svh grid grid-cols-1 lg:grid-cols-12 items-stretch"
      style={{
        backgroundColor: "var(--global-bg)",
        color: "var(--text-primary)",
        fontFamily: "var(--global-font)",
      }}
    >
      {/* Mobile / Tablet photographic header strip */}
      <div className="lg:hidden relative h-48 sm:h-60 w-full">
        <AdminLoginGallery
          candidates={galleryCandidates}
          className="h-full w-full"
          showCaption
          sizes="100vw"
          priority={false}
        />
      </div>

      {/* Left Column: Editorial Login Workspace */}
      <section
        className="lg:col-span-5 flex flex-col justify-between px-6 py-8 sm:px-10 sm:py-10 lg:px-14 lg:py-12 lg:border-r"
        style={{
          backgroundColor: "var(--global-bg)",
          borderColor: "var(--border-color)",
        }}
      >
        {/* Top bar: Brand Wordmark + Return Link */}
        <header className="flex items-center justify-between gap-4">
          <Link
            href="/"
            className="text-2xl lg:text-[28px] font-[900] tracking-tight whitespace-nowrap shrink-0 transition-opacity hover:opacity-80"
            style={{
              color: "var(--text-primary)",
              fontFamily: "var(--global-font)",
            }}
          >
            BUKKAKERY
          </Link>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide transition-colors hover:opacity-80 whitespace-nowrap shrink-0"
            style={{ color: "var(--text-muted)" }}
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            <span>Back to site</span>
          </Link>
        </header>

        {/* Center: Signature Section Rule + Login Form */}
        <div className="my-10 lg:my-0 flex flex-1 items-center justify-center">
          <div className="w-full max-w-[380px] space-y-8">
            {/* Bukkakery signature horizontal rule motif */}
            <div className="flex items-center gap-4">
              <div
                className="flex-1"
                style={{
                  height: "var(--sh-line-height, 2px)",
                  backgroundColor: "var(--sh-line-color, #00B1DE)",
                }}
              />
              <span
                className="whitespace-nowrap shrink-0 leading-6"
                style={{
                  color: "var(--sh-text, var(--text-primary))",
                  fontSize: "var(--sh-font-size, 14px)",
                  fontWeight: "var(--sh-font-weight, 700)" as React.CSSProperties["fontWeight"],
                  fontFamily: "var(--global-font)",
                  textTransform: "var(--sh-text-transform, uppercase)" as React.CSSProperties["textTransform"],
                  letterSpacing: "var(--sh-letter-spacing, 0.08em)",
                }}
              >
                Admin Panel
              </span>
              <div
                className="flex-1"
                style={{
                  height: "var(--sh-line-height, 2px)",
                  backgroundColor: "var(--sh-line-color, #00B1DE)",
                }}
              />
            </div>

            <LoginForm
              showRegisterLink={false}
              showForgotPassword={false}
              callbackUrl={safeCallbackUrl}
              heading="Administrator access"
              subtitle="Sign in with your administrator credentials to manage content, members, and settings."
            />
          </div>
        </div>

        {/* Quiet Editorial Footer */}
        <footer
          className="flex items-center justify-between gap-4 pt-6 border-t text-xs"
          style={{
            borderColor: "var(--border-color)",
            color: "var(--text-muted)",
          }}
        >
          <span>© {currentYear} BUKKAKERY</span>
          <span>Restricted Access</span>
        </footer>
      </section>

      {/* Right Column: Full-bleed Random Performer Gallery Showcase */}
      <aside className="hidden lg:block lg:col-span-7 relative min-h-svh">
        <AdminLoginGallery
          candidates={galleryCandidates}
          className="h-full w-full min-h-svh"
          showCaption
          sizes="58vw"
        />
      </aside>
    </main>
  )
}
