import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import { isPerformerNew, isPerformerScheduled } from "@/lib/performer-status"
import {
  isProductAvailableInStock,
  normalizeFreshnessRule,
  normalizePerformerMixCount,
  normalizePerformerSource,
  normalizeProductAutoCount,
  normalizeProductSource,
  normalizeSecondaryVideoSource,
} from "@/lib/megamenu-performer"
import Link from "next/link"
import { IconArrowLeft } from "@tabler/icons-react"
import { Button } from "@/components/ui/button"
import { MenuEditor } from "./menu-editor"
import type { MegamenuLink } from "@/types/megamenu"

interface Props {
  params: Promise<{ id: string }>
}

// Menús predefinidos del sistema
const SYSTEM_MENUS: Record<string, { name: string; description: string; defaultTitle?: string }> = {
  "topbar": {
    name: "Top Bar",
    description: "Enlaces con iconos en la barra superior (BUKAKERY, GANGLORY, etc.)",
  },
  "header-main": {
    name: "Menú Principal (Header)",
    description: "Enlaces principales de navegación en el header",
  },
  "header-user": {
    name: "Menú Usuario (Header)",
    description: "Enlaces del menú de usuario logueado",
  },
  "header-guest": {
    name: "Menú Invitado (Header)",
    description: "Dropdown que aparece al pasar el ratón sobre el icono de usuario cuando no está logueado",
  },
  "footer-col-1": {
    name: "Footer - Columna 1 (Servicios)",
    description: "Enlaces de servicios: Cursos, Tienda, News, etc.",
    defaultTitle: "SERVICIOS",
  },
  "footer-col-2": {
    name: "Footer - Columna 2 (Contacto)",
    description: "Enlaces de contacto y soporte",
    defaultTitle: "CONTACTO",
  },
  "footer-col-3": {
    name: "Footer - Columna 3 (Información)",
    description: "Enlaces informativos: Términos, Privacidad, etc.",
    defaultTitle: "INFORMACIÓN",
  },
  "footer-col-4": {
    name: "Footer - Columna 4 (Facturación)",
    description: "Enlaces de facturación y proveedores de pago",
    defaultTitle: "FACTURACIÓN",
  },
}

export default async function EditMenuPage({ params }: Props) {
  await ensureDbSchemaSynced()
  const { id: slug } = await params
  const nowMs = Date.now()

  // Obtener el menú si existe
  const menu = await prisma.menu.findUnique({
    where: { slug },
    include: {
      items: {
        orderBy: { order: "asc" },
        include: {
          megamenuConfig: true,
        },
      },
    },
  })

  // Obtener páginas para el selector
  const pages = await prisma.page.findMany({
    where: { status: "PUBLISHED" },
    select: { id: true, title: true, slug: true },
    orderBy: { title: "asc" },
  })

  // Obtener planes de suscripción para el selector de nivel mínimo
  const subscriptionPlans = await prisma.subscriptionPlan.findMany({
    where: { isActive: true },
    select: { id: true, name: true, level: true, slug: true },
    orderBy: { level: "asc" },
  })

  // Obtener performers para el selector y vista previa de megamenu
  const rawPerformers = await prisma.performer.findMany({
    select: {
      id: true,
      name: true,
      slug: true,
      profileImage: true,
      comingSoon: true,
      comingSoonDate: true,
      releasedAt: true,
    },
    orderBy: { name: "asc" },
  })

  const performers = rawPerformers.map((p) => {
    const comingSoon = isPerformerScheduled(p, nowMs)
    return {
      id: p.id,
      name: p.name,
      slug: p.slug,
      profileImage: p.profileImage,
      comingSoon,
      comingSoonDate: p.comingSoonDate?.toISOString() ?? null,
      releasedAt: p.releasedAt?.toISOString() ?? null,
      isNew: !comingSoon && isPerformerNew(p, nowMs),
    }
  })

  // Última protagonista de vídeo publicado en los últimos 3 días (para vista previa de regla LATEST_VIDEO_3D)
  const threeDaysAgo = new Date(nowMs - 3 * 24 * 60 * 60 * 1000)
  const latestRecentVideo = await prisma.video.findFirst({
    where: {
      status: "PUBLISHED",
      releaseDate: { gte: threeDaysAgo, lte: new Date(nowMs) },
      performers: {
        some: {
          performer: { comingSoon: false },
        },
      },
    },
    orderBy: [{ releaseDate: "desc" }, { publishedAt: { sort: "desc", nulls: "last" } }],
    select: {
      performers: {
        select: {
          performerId: true,
          performer: { select: { comingSoon: true, comingSoonDate: true } },
        },
      },
    },
  })
  const latestRecentVideoPerformerId =
    latestRecentVideo?.performers.find((vp) => !isPerformerScheduled(vp.performer, nowMs))
      ?.performerId ?? null

  // Obtener categorías de video para el selector de megamenu
  const videoCategories = await prisma.videoCategory.findMany({
    select: { id: true, name: true, slug: true },
    orderBy: { name: "asc" },
  })

  // Obtener productos para el selector y vista previa de megamenu
  const rawProducts = await prisma.product.findMany({
    where: { status: "ACTIVE" },
    select: {
      id: true,
      name: true,
      slug: true,
      images: true,
      stock: true,
      trackInventory: true,
      productType: true,
      variants: {
        where: { isActive: true },
        select: { stock: true },
      },
    },
    orderBy: { name: "asc" },
  })

  const products = rawProducts.map((p) => ({
    id: p.id,
    name: p.name,
    slug: p.slug,
    images: p.images,
    inStock: isProductAvailableInStock({
      status: "ACTIVE",
      productType: p.productType,
      trackInventory: p.trackInventory,
      stock: p.stock,
      variants: p.variants,
    }),
  }))

  // Transform menu to properly type megamenuConfig
  const transformedMenu = menu
    ? {
        ...menu,
        items: menu.items.map((item) => ({
          ...item,
          megamenuConfig: item.megamenuConfig
            ? {
                ...item.megamenuConfig,
                performerSource: normalizePerformerSource(item.megamenuConfig.performerSource),
                performerFreshnessRule: normalizeFreshnessRule(
                  item.megamenuConfig.performerFreshnessRule
                ),
                performerMixCount: normalizePerformerMixCount(
                  item.megamenuConfig.performerMixCount
                ),
                productSource: normalizeProductSource(item.megamenuConfig.productSource),
                productAutoCount: normalizeProductAutoCount(
                  item.megamenuConfig.productAutoCount
                ),
                secondaryVideoSource: normalizeSecondaryVideoSource(
                  item.megamenuConfig.secondaryVideoSource
                ),
                secondaryVideoTitle: item.megamenuConfig.secondaryVideoTitle || "",
                secondaryVideoIds: item.megamenuConfig.secondaryVideoIds || [],
                secondaryVideoCategoryId: item.megamenuConfig.secondaryVideoCategoryId ?? null,
                links: (item.megamenuConfig.links as unknown as MegamenuLink[]) || [],
              }
            : null,
        })),
      }
    : null

  // Info del menú del sistema
  const menuInfo = SYSTEM_MENUS[slug]

  if (!menuInfo) {
    return (
      <div className="px-4 lg:px-6">
        <h2 className="text-lg font-semibold">Menú no encontrado</h2>
      </div>
    )
  }

  return (
    <div className="px-4 lg:px-6">
      <div className="mb-6">
        <Button variant="ghost" size="sm" asChild className="mb-4">
          <Link href="/admin/menus">
            <IconArrowLeft className="mr-2 size-4" />
            Volver a Menús
          </Link>
        </Button>
        <h2 className="text-xl font-semibold">{menuInfo.name}</h2>
        <p className="text-sm text-muted-foreground">
          {menuInfo.description}
        </p>
      </div>

      <MenuEditor
        menuSlug={slug}
        menuName={menuInfo.name}
        defaultTitle={menuInfo.defaultTitle}
        existingMenu={transformedMenu}
        pages={pages}
        subscriptionPlans={subscriptionPlans}
        performers={performers}
        latestRecentVideoPerformerId={latestRecentVideoPerformerId}
        products={products}
        videoCategories={videoCategories}
      />
    </div>
  )
}
