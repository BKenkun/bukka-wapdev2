import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { ProductsDataTable } from "./products-data-table"
import { Button } from "@/components/ui/button"
import { IconPlus } from "@tabler/icons-react"
import Link from "next/link"
import { releaseDueProducts } from "@/lib/product-release"
import {
  getEffectiveProductStatus,
  getProductReleaseDateIso,
  isProductScheduled,
} from "@/lib/product-status"

interface SearchParams {
  page?: string
  status?: string
  riskLevel?: string
  search?: string
}

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>
}) {
  await releaseDueProducts()

  const params = await searchParams
  const page = Number(params.page) || 1
  const pageSize = 20
  const skip = (page - 1) * pageSize
  const statusFilter = params.status

  const baseWhere: Prisma.ProductWhereInput = {
    ...(params.riskLevel && { riskLevel: params.riskLevel as "LOW_RISK" | "HIGH_RISK" }),
    ...(params.search && {
      OR: [
        { name: { contains: params.search, mode: "insensitive" as const } },
        { slug: { contains: params.search, mode: "insensitive" as const } },
        { sku: { contains: params.search, mode: "insensitive" as const } },
      ],
    }),
  }

  const productInclude = {
    performers: {
      include: {
        performer: {
          select: { id: true, name: true, slug: true },
        },
      },
    },
    ProductToCategory: {
      include: {
        ShopCategory: {
          select: { id: true, name: true, slug: true },
        },
      },
    },
    variants: {
      where: { isActive: true },
      select: { stock: true },
    },
    _count: {
      select: {
        OrderItem: true,
        favorites: true,
      },
    },
  } as const

  const nowMs = Date.now()
  let productsRaw: Array<Prisma.ProductGetPayload<{ include: typeof productInclude }>> = []
  let totalCount = 0

  const categoriesPromise = prisma.shopCategory.findMany({
    orderBy: { name: "asc" },
  })

  if (statusFilter === "SCHEDULED" || statusFilter === "DRAFT") {
    const allDrafts = await prisma.product.findMany({
      where: { ...baseWhere, status: "DRAFT" },
      orderBy: { createdAt: "desc" },
      include: productInclude,
    })
    const filtered = allDrafts.filter((p) =>
      statusFilter === "SCHEDULED"
        ? isProductScheduled(p, nowMs)
        : !isProductScheduled(p, nowMs)
    )
    totalCount = filtered.length
    productsRaw = filtered.slice(skip, skip + pageSize)
  } else {
    const where: Prisma.ProductWhereInput = {
      ...baseWhere,
      ...(statusFilter &&
        ["ACTIVE", "ARCHIVED"].includes(statusFilter) && {
          status: statusFilter as "ACTIVE" | "ARCHIVED",
        }),
    }
    const [rows, count] = await Promise.all([
      prisma.product.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { createdAt: "desc" },
        include: productInclude,
      }),
      prisma.product.count({ where }),
    ])
    productsRaw = rows
    totalCount = count
  }

  const categories = await categoriesPromise

  const products = productsRaw.map((p) => {
    const effectiveStock =
      p.productType === "VARIABLE"
        ? p.variants.reduce((sum, v) => sum + v.stock, 0)
        : p.stock

    return {
      ...p,
      price: Number(p.price),
      compareAtPrice: p.compareAtPrice ? Number(p.compareAtPrice) : null,
      weight: p.weight ? Number(p.weight) : null,
      stock: effectiveStock,
      effectiveStatus: getEffectiveProductStatus(p, nowMs),
      releaseDate: getProductReleaseDateIso(p),
      performers: p.performers.map((pp) => pp.performer),
      categories: p.ProductToCategory.map((ptc) => ({
        category: ptc.ShopCategory,
      })),
      _count: {
        orderItems: p._count.OrderItem,
        favorites: p._count.favorites,
      },
    }
  })

  const totalPages = Math.ceil(totalCount / pageSize)

  return (
    <div className="px-4 lg:px-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-lg font-semibold">Gestión de Productos</h2>
          <p className="text-sm text-muted-foreground">
            {totalCount} productos en total
          </p>
        </div>
        <Button asChild>
          <Link href="/admin/products/new">
            <IconPlus className="mr-2 size-4" />
            Nuevo Producto
          </Link>
        </Button>
      </div>

      <ProductsDataTable
        products={products}
        categories={categories}
        currentPage={page}
        totalPages={totalPages}
        totalCount={totalCount}
      />
    </div>
  )
}
