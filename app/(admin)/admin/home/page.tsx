import { prisma } from "@/lib/prisma"
import { HomeSectionList } from "./home-section-list"
import { IconHome } from "@tabler/icons-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { releaseDueProducts } from "@/lib/product-release"
import { getEffectiveProductStatus } from "@/lib/product-status"

export default async function AdminHomePage() {
  await releaseDueProducts()

  const [sections, pages, tags, categories, shopCategories, productsRaw] =
    await Promise.all([
      prisma.homeSection.findMany({
        orderBy: { order: "asc" },
      }),
      prisma.page.findMany({
        where: { status: "PUBLISHED" },
        select: { id: true, title: true, slug: true },
        orderBy: { title: "asc" },
      }),
      prisma.tag.findMany({
        select: { id: true, name: true, slug: true },
        orderBy: { name: "asc" },
      }),
      prisma.videoCategory.findMany({
        select: { id: true, name: true, slug: true },
        orderBy: { order: "asc" },
      }),
      prisma.shopCategory.findMany({
        select: { id: true, name: true, slug: true },
        orderBy: { order: "asc" },
      }),
      prisma.product.findMany({
        where: { status: { in: ["ACTIVE", "DRAFT"] } },
        select: {
          id: true,
          name: true,
          slug: true,
          images: true,
          status: true,
          metadata: true,
        },
        orderBy: { createdAt: "desc" },
        take: 250,
      }),
    ])

  const nowMs = Date.now()
  const products = productsRaw
    .filter((p) => {
      const eff = getEffectiveProductStatus(p, nowMs)
      return eff === "ACTIVE" || eff === "SCHEDULED"
    })
    .map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      images: p.images,
      effectiveStatus: getEffectiveProductStatus(p, nowMs),
    }))

  const enabledCount = sections.filter((s) => s.enabled).length
  const disabledCount = sections.filter((s) => !s.enabled).length

  return (
    <div className="px-4 lg:px-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <IconHome className="size-5" />
            Configuración de Home
          </h2>
          <p className="text-sm text-muted-foreground">
            Crea, elimina, reordena y configura los componentes de la página principal
          </p>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Total Secciones
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold tabular-nums">{sections.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground text-green-500">
              Activas
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold tabular-nums">{enabledCount}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground text-gray-500">
              Inactivas
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold tabular-nums">{disabledCount}</p>
          </CardContent>
        </Card>
      </div>

      {/* Sections List */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Componentes de la Home</CardTitle>
          <p className="text-sm text-muted-foreground">
            Arrastra o usa las flechas para reorganizar. Añade nuevos bloques (vídeos, tienda, banners, cuenta atrás) o edita cada uno.
          </p>
        </CardHeader>
        <CardContent>
          <HomeSectionList
            sections={sections.map((s) => ({
              ...s,
              config: s.config as Record<string, unknown> | null,
            }))}
            pages={pages}
            tags={tags}
            categories={categories}
            shopCategories={shopCategories}
            products={products}
          />
        </CardContent>
      </Card>
    </div>
  )
}
