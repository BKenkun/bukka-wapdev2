import { notFound, redirect } from "next/navigation"
import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import { getPublishedLandingBySlug } from "@/lib/campaign-landings"
import { CampaignLandingClient } from "@/components/campaign-landing-client"

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const landing = await getPublishedLandingBySlug(slug)
  if (!landing) {
    return { title: "Oferta no disponible · BUKKAKERY" }
  }
  return {
    title: `${landing.title} · BUKKAKERY`,
    description: landing.subheadline || landing.offerDescription || landing.headline,
    openGraph: {
      title: `${landing.title} · BUKKAKERY`,
      description: landing.subheadline || landing.offerDescription || landing.headline,
      ...(landing.heroImageUrl ? { images: [{ url: landing.heroImageUrl }] } : {}),
    },
  }
}

export default async function CampaignLandingPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ ref?: string }>
}) {
  const [{ slug }, resolvedSearch] = await Promise.all([params, searchParams])
  const landing = await getPublishedLandingBySlug(slug)

  if (!landing) {
    notFound()
  }

  const refParam = resolvedSearch?.ref?.trim() || null
  if (landing.expiresAt) {
    const expiresMs = new Date(landing.expiresAt).getTime()
    if (!Number.isNaN(expiresMs) && expiresMs <= Date.now()) {
      redirect(
        refParam
          ? `/suscripciones?ref=${encodeURIComponent(refParam)}`
          : "/suscripciones"
      )
    }
  }

  let targetProduct: {
    id: string
    name: string
    slug: string
    price: number
    imageUrl: string | null
  } | null = null

  if (landing.ctaMode === "product_checkout" && landing.targetProductId) {
    const prod = await prisma.product.findUnique({
      where: { id: landing.targetProductId },
      select: {
        id: true,
        name: true,
        slug: true,
        price: true,
        images: true,
      },
    })
    if (prod) {
      const firstImage = Array.isArray(prod.images)
        ? (prod.images.find((i): i is string => typeof i === "string") ?? null)
        : null
      targetProduct = {
        id: prod.id,
        name: prod.name,
        slug: prod.slug,
        price: Number(prod.price),
        imageUrl: firstImage,
      }
    }
  }

  return (
    <CampaignLandingClient
      landing={landing}
      targetProduct={targetProduct}
      referralCodeParam={resolvedSearch?.ref?.trim() || null}
    />
  )
}
