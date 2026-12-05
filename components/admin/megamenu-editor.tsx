"use client"

import * as React from "react"
import { IconLoader2, IconDeviceFloppy, IconUsers, IconVideo, IconLink, IconShoppingBag } from "@tabler/icons-react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { PerformerSearch } from "@/components/admin/performer-search"
import { ProductSearch } from "@/components/admin/product-search"
import { VideoSelector } from "@/components/admin/video-selector"
import { MegamenuLinksEditor } from "@/components/admin/megamenu-links-editor"
import { toast } from "sonner"
import type { VideoSourceType } from "@prisma/client"
import type {
  MegamenuLink,
  MegamenuPerformerFreshnessRule,
  MegamenuPerformerSource,
  MegamenuProductSource,
  MegamenuSecondaryVideoSource,
} from "@/types/megamenu"
import {
  FRESHNESS_RULE_OPTIONS,
  getDefaultSecondaryVideoTitle,
  isPerformersMegamenuItem,
  isShopMegamenuItem,
  isVideosMegamenuItem,
  normalizeFreshnessRule,
  normalizePerformerMixCount,
  normalizePerformerSource,
  normalizeProductAutoCount,
  normalizeProductSource,
  normalizeSecondaryVideoSource,
  resolveAutoMegamenuPerformer,
} from "@/lib/megamenu-performer"

interface Performer {
  id: string
  name: string
  slug: string
  profileImage?: string | null
  comingSoon?: boolean
  comingSoonDate?: string | null
  releasedAt?: string | null
  isNew?: boolean
}

interface Product {
  id: string
  name: string
  slug: string
  images?: string[]
  inStock?: boolean
}

interface VideoCategory {
  id: string
  name: string
  slug: string
}

interface Page {
  id: string
  title: string
  slug: string
}

interface SystemCollection {
  type: string
  slug: string
  name: string
}

interface MegamenuConfig {
  id?: string
  featuredPerformerIds: string[]
  performerSource?: MegamenuPerformerSource
  performerFreshnessRule?: MegamenuPerformerFreshnessRule
  performerMixCount?: number
  featuredProductIds: string[]
  productSource?: MegamenuProductSource
  productAutoCount?: number
  videoSource: VideoSourceType
  videoIds: string[]
  videoCategoryId: string | null
  secondaryVideoSource?: MegamenuSecondaryVideoSource
  secondaryVideoTitle?: string
  secondaryVideoIds?: string[]
  secondaryVideoCategoryId?: string | null
  links: MegamenuLink[]
  linksSectionTitle: string
}

interface MegamenuEditorProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  menuItemId: string
  menuItemLabel: string
  menuItemUrl?: string | null
  initialConfig?: MegamenuConfig | null
  performers: Performer[]
  latestRecentVideoPerformerId?: string | null
  products: Product[]
  videoCategories: VideoCategory[]
  pages: Page[]
  onSave: (config: MegamenuConfig) => Promise<void>
}

function formatPreviewDate(ms: number): string {
  try {
    return new Intl.DateTimeFormat("es-ES", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(ms))
  } catch {
    return new Date(ms).toLocaleDateString("es-ES")
  }
}

export function MegamenuEditor({
  open,
  onOpenChange,
  menuItemId,
  menuItemLabel,
  menuItemUrl,
  initialConfig,
  performers,
  latestRecentVideoPerformerId,
  products,
  videoCategories,
  pages,
  onSave,
}: MegamenuEditorProps) {
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const [systemCollections, setSystemCollections] = React.useState<SystemCollection[]>([])

  const isVideosItem = React.useMemo(
    () => isVideosMegamenuItem({ label: menuItemLabel, url: menuItemUrl }),
    [menuItemLabel, menuItemUrl]
  )
  const isPerformersItem = React.useMemo(
    () => !isVideosItem && isPerformersMegamenuItem({ label: menuItemLabel, url: menuItemUrl }),
    [isVideosItem, menuItemLabel, menuItemUrl]
  )
  const isShopItem = React.useMemo(
    () =>
      !isVideosItem &&
      !isPerformersItem &&
      isShopMegamenuItem({ label: menuItemLabel, url: menuItemUrl }),
    [isPerformersItem, isVideosItem, menuItemLabel, menuItemUrl]
  )

  const resolveInitialSource = React.useCallback((): MegamenuPerformerSource => {
    if (isVideosItem) {
      if (!initialConfig?.performerSource) return "AUTO_RECENT_OR_RANDOM"
      const normalized = normalizePerformerSource(initialConfig.performerSource)
      return normalized === "AUTO_RECENT_OR_RANDOM" ? "AUTO_RECENT_OR_RANDOM" : "MANUAL"
    }
    if (isPerformersItem) {
      if (!initialConfig?.performerSource) return "AUTO_PERFORMERS_MIX"
      const normalized = normalizePerformerSource(initialConfig.performerSource)
      return normalized === "AUTO_PERFORMERS_MIX" ? "AUTO_PERFORMERS_MIX" : "MANUAL"
    }
    return "MANUAL"
  }, [initialConfig?.performerSource, isPerformersItem, isVideosItem])

  const resolveInitialProductSource = React.useCallback((): MegamenuProductSource => {
    if (isShopItem) {
      if (!initialConfig?.productSource) return "AUTO_IN_STOCK_RANDOM"
      return normalizeProductSource(initialConfig.productSource)
    }
    return "MANUAL"
  }, [initialConfig?.productSource, isShopItem])

  const resolveInitialSecondaryVideoSource = React.useCallback((): MegamenuSecondaryVideoSource => {
    if (isVideosItem) {
      if (!initialConfig?.secondaryVideoSource) return "RANDOM"
      return normalizeSecondaryVideoSource(initialConfig.secondaryVideoSource)
    }
    return "NONE"
  }, [initialConfig?.secondaryVideoSource, isVideosItem])

  // Fetch system collections when dialog opens
  React.useEffect(() => {
    if (open) {
      fetch("/api/system-collections")
        .then((res) => res.json())
        .then((data) => setSystemCollections(data))
        .catch(() => setSystemCollections([]))
    }
  }, [open])

  const [config, setConfig] = React.useState<MegamenuConfig>(() => ({
    featuredPerformerIds: initialConfig?.featuredPerformerIds || [],
    performerSource: resolveInitialSource(),
    performerFreshnessRule: normalizeFreshnessRule(initialConfig?.performerFreshnessRule),
    performerMixCount: normalizePerformerMixCount(initialConfig?.performerMixCount),
    featuredProductIds: initialConfig?.featuredProductIds || [],
    productSource: resolveInitialProductSource(),
    productAutoCount: normalizeProductAutoCount(initialConfig?.productAutoCount),
    videoSource: initialConfig?.videoSource || "MANUAL",
    videoIds: initialConfig?.videoIds || [],
    videoCategoryId: initialConfig?.videoCategoryId || null,
    secondaryVideoSource: resolveInitialSecondaryVideoSource(),
    secondaryVideoTitle: initialConfig?.secondaryVideoTitle || "",
    secondaryVideoIds: initialConfig?.secondaryVideoIds || [],
    secondaryVideoCategoryId: initialConfig?.secondaryVideoCategoryId || null,
    links: initialConfig?.links || [],
    linksSectionTitle: initialConfig?.linksSectionTitle || "Descubre",
  }))

  React.useEffect(() => {
    setConfig({
      featuredPerformerIds: initialConfig?.featuredPerformerIds || [],
      performerSource: resolveInitialSource(),
      performerFreshnessRule: normalizeFreshnessRule(initialConfig?.performerFreshnessRule),
      performerMixCount: normalizePerformerMixCount(initialConfig?.performerMixCount),
      featuredProductIds: initialConfig?.featuredProductIds || [],
      productSource: resolveInitialProductSource(),
      productAutoCount: normalizeProductAutoCount(initialConfig?.productAutoCount),
      videoSource: initialConfig?.videoSource || "MANUAL",
      videoIds: initialConfig?.videoIds || [],
      videoCategoryId: initialConfig?.videoCategoryId || null,
      secondaryVideoSource: resolveInitialSecondaryVideoSource(),
      secondaryVideoTitle: initialConfig?.secondaryVideoTitle || "",
      secondaryVideoIds: initialConfig?.secondaryVideoIds || [],
      secondaryVideoCategoryId: initialConfig?.secondaryVideoCategoryId || null,
      links: initialConfig?.links || [],
      linksSectionTitle: initialConfig?.linksSectionTitle || "Descubre",
    })
  }, [
    initialConfig,
    menuItemId,
    resolveInitialProductSource,
    resolveInitialSecondaryVideoSource,
    resolveInitialSource,
  ])

  const activePerformerSource: MegamenuPerformerSource = isVideosItem
    ? config.performerSource === "AUTO_RECENT_OR_RANDOM"
      ? "AUTO_RECENT_OR_RANDOM"
      : "MANUAL"
    : isPerformersItem
      ? config.performerSource === "AUTO_PERFORMERS_MIX"
        ? "AUTO_PERFORMERS_MIX"
        : "MANUAL"
      : "MANUAL"
  const activeFreshnessRule = normalizeFreshnessRule(config.performerFreshnessRule)
  const activeMixCount = normalizePerformerMixCount(config.performerMixCount)
  const activeProductSource: MegamenuProductSource = isShopItem
    ? config.productSource === "AUTO_IN_STOCK_RANDOM"
      ? "AUTO_IN_STOCK_RANDOM"
      : "MANUAL"
    : "MANUAL"
  const activeProductAutoCount = normalizeProductAutoCount(config.productAutoCount)
  const activeSecondaryVideoSource: MegamenuSecondaryVideoSource = isVideosItem
    ? normalizeSecondaryVideoSource(config.secondaryVideoSource)
    : "NONE"
  const selectedSecondaryCategoryName = React.useMemo(
    () =>
      videoCategories.find((c) => c.id === config.secondaryVideoCategoryId)?.name ?? null,
    [config.secondaryVideoCategoryId, videoCategories]
  )
  const defaultSecondaryTitlePlaceholder = getDefaultSecondaryVideoTitle(
    activeSecondaryVideoSource,
    selectedSecondaryCategoryName
  )
  const selectedRuleMeta =
    FRESHNESS_RULE_OPTIONS.find((opt) => opt.value === activeFreshnessRule) ||
    FRESHNESS_RULE_OPTIONS[0]

  const autoPreview = React.useMemo(() => {
    if (!isVideosItem || activePerformerSource !== "AUTO_RECENT_OR_RANDOM") {
      return null
    }
    const publishedPerformers = performers
      .filter((p) => !p.comingSoon)
      .map((p) => ({
        id: p.id,
        slug: p.slug,
        name: p.name,
        profileImage: p.profileImage ?? null,
        comingSoon: false,
        comingSoonDate: p.comingSoonDate ?? null,
        releasedAt: p.releasedAt ?? null,
      }))
    const hasUpcomingScheduledPerformer = performers.some((p) => Boolean(p.comingSoon))

    return resolveAutoMegamenuPerformer({
      publishedPerformers,
      hasUpcomingScheduledPerformer,
      latestRecentVideoPerformerId: latestRecentVideoPerformerId ?? null,
      rule: activeFreshnessRule,
    })
  }, [
    isVideosItem,
    activePerformerSource,
    performers,
    latestRecentVideoPerformerId,
    activeFreshnessRule,
  ])

  const mixPreview = React.useMemo(() => {
    if (!isPerformersItem || activePerformerSource !== "AUTO_PERFORMERS_MIX") {
      return null
    }
    const scheduledCount = performers.filter((p) => Boolean(p.comingSoon)).length
    const newCount = performers.filter((p) => !p.comingSoon && Boolean(p.isNew)).length
    const publishedCount = performers.filter((p) => !p.comingSoon && !p.isNew).length
    return {
      scheduledCount,
      newCount,
      publishedCount,
      total: scheduledCount + newCount + publishedCount,
    }
  }, [isPerformersItem, activePerformerSource, performers])

  const shopPreview = React.useMemo(() => {
    if (!isShopItem || activeProductSource !== "AUTO_IN_STOCK_RANDOM") {
      return null
    }
    const inStockCount = products.filter((p) => p.inStock !== false).length
    const outOfStockCount = Math.max(0, products.length - inStockCount)
    return {
      inStockCount,
      outOfStockCount,
      totalActive: products.length,
    }
  }, [isShopItem, activeProductSource, products])

  const handleSave = async () => {
    setIsSubmitting(true)
    try {
      await onSave({
        ...config,
        performerSource: activePerformerSource,
        performerFreshnessRule: activeFreshnessRule,
        performerMixCount: activeMixCount,
        productSource: activeProductSource,
        productAutoCount: activeProductAutoCount,
        secondaryVideoSource: activeSecondaryVideoSource,
        secondaryVideoTitle:
          activeSecondaryVideoSource === "NONE" ? "" : (config.secondaryVideoTitle || "").trim(),
        secondaryVideoIds:
          activeSecondaryVideoSource === "MANUAL" ? config.secondaryVideoIds || [] : [],
        secondaryVideoCategoryId:
          activeSecondaryVideoSource === "CATEGORY" ? config.secondaryVideoCategoryId || null : null,
      })
      toast.success("Megamenu guardado correctamente")
      onOpenChange(false)
    } catch {
      toast.error("Error al guardar el megamenu")
    } finally {
      setIsSubmitting(false)
    }
  }

  const handlePerformerChange = (ids: string[]) => {
    const limitedIds = ids.slice(0, 6)
    setConfig((prev) => ({ ...prev, featuredPerformerIds: limitedIds }))
  }

  const handleProductChange = (ids: string[]) => {
    const limitedIds = ids.slice(0, 6)
    setConfig((prev) => ({ ...prev, featuredProductIds: limitedIds }))
  }

  const handleVideoSourceChange = (source: VideoSourceType) => {
    setConfig((prev) => ({
      ...prev,
      videoSource: source,
      // Clear related fields when changing source
      videoIds: source === "MANUAL" ? prev.videoIds : [],
      videoCategoryId: source === "CATEGORY" ? prev.videoCategoryId : null,
    }))
  }

  const handleSecondaryVideoSourceChange = (source: MegamenuSecondaryVideoSource) => {
    setConfig((prev) => ({
      ...prev,
      secondaryVideoSource: source,
      secondaryVideoIds: source === "MANUAL" ? prev.secondaryVideoIds || [] : [],
      secondaryVideoCategoryId: source === "CATEGORY" ? prev.secondaryVideoCategoryId || null : null,
    }))
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[700px] max-h-[90vh] overflow-y-auto text-foreground">
        <DialogHeader>
          <DialogTitle>Configurar Megamenu</DialogTitle>
          <DialogDescription>
            Configura el megamenu para "{menuItemLabel}"
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="performers" className="w-full">
          <TabsList className="w-full grid grid-cols-4">
            <TabsTrigger value="performers" className="flex items-center gap-2">
              <IconUsers className="size-4" />
              Modelos
            </TabsTrigger>
            <TabsTrigger value="products" className="flex items-center gap-2">
              <IconShoppingBag className="size-4" />
              Productos
            </TabsTrigger>
            <TabsTrigger value="videos" className="flex items-center gap-2">
              <IconVideo className="size-4" />
              Videos
            </TabsTrigger>
            <TabsTrigger value="links" className="flex items-center gap-2">
              <IconLink className="size-4" />
              Enlaces
            </TabsTrigger>
          </TabsList>

          <TabsContent value="performers" className="mt-4 space-y-4">
            {isVideosItem && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Modo de actriz destacada</Label>
                  <Select
                    value={activePerformerSource}
                    onValueChange={(value) =>
                      setConfig((prev) => ({
                        ...prev,
                        performerSource: value as MegamenuPerformerSource,
                      }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="AUTO_RECENT_OR_RANDOM">
                        Automático (novedad reciente o aleatoria)
                      </SelectItem>
                      <SelectItem value="MANUAL">Selección manual</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    {activePerformerSource === "AUTO_RECENT_OR_RANDOM"
                      ? "Muestra 1 actriz publicada: fija la última novedad durante la ventana elegida y, fuera de ese plazo, rota al azar sin repetir en cada apertura."
                      : "Elige manualmente las actrices concretas que aparecerán en el megamenu."}
                  </p>
                </div>

                {activePerformerSource === "AUTO_RECENT_OR_RANDOM" && (
                  <>
                    <div className="space-y-2">
                      <Label>Ventana de novedad</Label>
                      <Select
                        value={activeFreshnessRule}
                        onValueChange={(value) =>
                          setConfig((prev) => ({
                            ...prev,
                            performerFreshnessRule: value as MegamenuPerformerFreshnessRule,
                          }))
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {FRESHNESS_RULE_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        {selectedRuleMeta.description}
                      </p>
                    </div>

                    {autoPreview && (
                      <div className="rounded-md border border-border bg-muted/30 p-3.5 space-y-1">
                        <p className="text-xs font-medium text-muted-foreground">
                          Vista previa del comportamiento actual
                        </p>
                        {autoPreview.mode === "pinned" && autoPreview.pinnedPerformer ? (
                          <p className="text-sm text-foreground tabular-nums">
                            Actriz fijada:{" "}
                            <span className="font-semibold">
                              {autoPreview.pinnedPerformer.name}
                            </span>
                            {" · "}
                            {autoPreview.reason === "until_next_scheduled"
                              ? "fijada hasta el próximo estreno programado"
                              : autoPreview.reason === "recent_video"
                                ? "protagonista de vídeo reciente (últimos 3 días)"
                                : autoPreview.pinnedUntilMs
                                  ? `fijada hasta el ${formatPreviewDate(autoPreview.pinnedUntilMs)}`
                                  : "novedad activa"}
                          </p>
                        ) : autoPreview.pool.length > 0 ? (
                          <p className="text-sm text-foreground tabular-nums">
                            Rotación aleatoria activa ·{" "}
                            <span className="font-semibold">{autoPreview.pool.length}</span>{" "}
                            {autoPreview.pool.length === 1
                              ? "actriz publicada elegible"
                              : "actrices publicadas elegibles"}{" "}
                            (excluye Coming Soon)
                          </p>
                        ) : (
                          <p className="text-sm text-muted-foreground">
                            No hay actrices publicadas disponibles todavía.
                          </p>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {isPerformersItem && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Modo de actrices destacadas</Label>
                  <Select
                    value={activePerformerSource}
                    onValueChange={(value) =>
                      setConfig((prev) => ({
                        ...prev,
                        performerSource: value as MegamenuPerformerSource,
                      }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="AUTO_PERFORMERS_MIX">
                        Automático (mezcla rotativa en cada apertura)
                      </SelectItem>
                      <SelectItem value="MANUAL">Selección manual</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    {activePerformerSource === "AUTO_PERFORMERS_MIX"
                      ? "Cada vez que se abre el menú muestra actrices distintas combinando programadas (Coming Soon) y publicadas; si no hay programadas, combina actrices con etiqueta NEW y publicadas."
                      : "Elige manualmente las actrices concretas que aparecerán en el megamenu."}
                  </p>
                </div>

                {activePerformerSource === "AUTO_PERFORMERS_MIX" && (
                  <>
                    <div className="space-y-2">
                      <Label>Actrices en el carrusel</Label>
                      <Select
                        value={String(activeMixCount)}
                        onValueChange={(value) =>
                          setConfig((prev) => ({
                            ...prev,
                            performerMixCount: normalizePerformerMixCount(Number(value)),
                          }))
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="0">Todas las actrices (carrusel infinito completo)</SelectItem>
                          <SelectItem value="3">3 actrices (sin flechas)</SelectItem>
                          <SelectItem value="4">4 actrices (bucle infinito)</SelectItem>
                          <SelectItem value="6">6 actrices (bucle infinito)</SelectItem>
                          <SelectItem value="9">9 actrices (bucle infinito)</SelectItem>
                          <SelectItem value="12">12 actrices (bucle infinito)</SelectItem>
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        Se muestran 3 tarjetas visibles a la vez con deslizamiento infinito hacia ambos lados.
                      </p>
                    </div>

                    {mixPreview && (
                      <div className="rounded-md border border-border bg-muted/30 p-3.5 space-y-1">
                        <p className="text-xs font-medium text-muted-foreground">
                          Vista previa del comportamiento actual
                        </p>
                        {mixPreview.total === 0 ? (
                          <p className="text-sm text-muted-foreground">
                            No hay actrices disponibles todavía.
                          </p>
                        ) : (
                          <>
                            <p className="text-sm text-foreground tabular-nums">
                              {mixPreview.scheduledCount > 0
                                ? "Mezcla activa: programadas (Coming Soon) + publicadas en cada apertura"
                                : mixPreview.newCount > 0
                                  ? "Sin programadas: mezcla de actrices NEW + publicadas en cada apertura"
                                  : "Rotación aleatoria entre actrices publicadas en cada apertura"}
                            </p>
                            <p className="text-xs text-muted-foreground tabular-nums">
                              {mixPreview.scheduledCount} programadas · {mixPreview.newCount} con etiqueta NEW · {mixPreview.publishedCount} publicadas
                            </p>
                          </>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {activePerformerSource === "MANUAL" && (
              <>
                <div className="space-y-2">
                  <Label>Featured Performers (max. 6)</Label>
                  <p className="text-xs text-muted-foreground">
                    Select up to 6 performers to show in the megamenu
                  </p>
                </div>
                <PerformerSearch
                  performers={performers}
                  selectedIds={config.featuredPerformerIds}
                  onChange={handlePerformerChange}
                />
                <p className="text-xs text-muted-foreground tabular-nums">
                  {config.featuredPerformerIds.length}/6 selected
                </p>
              </>
            )}
          </TabsContent>

          <TabsContent value="products" className="mt-4 space-y-4">
            {isShopItem && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Modo de productos destacados</Label>
                  <Select
                    value={activeProductSource}
                    onValueChange={(value) =>
                      setConfig((prev) => ({
                        ...prev,
                        productSource: value as MegamenuProductSource,
                      }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="AUTO_IN_STOCK_RANDOM">
                        Automático (rotación entre productos disponibles en stock)
                      </SelectItem>
                      <SelectItem value="MANUAL">Selección manual</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    {activeProductSource === "AUTO_IN_STOCK_RANDOM"
                      ? "Cada vez que se abre el menú muestra productos activos y con stock distintos sin repetir hasta recorrer el catálogo disponible."
                      : "Elige manualmente los productos concretos que aparecerán en el megamenu."}
                  </p>
                </div>

                {activeProductSource === "AUTO_IN_STOCK_RANDOM" && (
                  <>
                    <div className="space-y-2">
                      <Label>Productos en el carrusel</Label>
                      <Select
                        value={String(activeProductAutoCount)}
                        onValueChange={(value) =>
                          setConfig((prev) => ({
                            ...prev,
                            productAutoCount: normalizeProductAutoCount(Number(value)),
                          }))
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="0">Todos los productos en stock (carrusel infinito completo)</SelectItem>
                          <SelectItem value="3">3 productos (sin flechas)</SelectItem>
                          <SelectItem value="4">4 productos (bucle infinito)</SelectItem>
                          <SelectItem value="6">6 productos (bucle infinito)</SelectItem>
                          <SelectItem value="9">9 productos (bucle infinito)</SelectItem>
                          <SelectItem value="12">12 productos (bucle infinito)</SelectItem>
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        Se muestran 3 tarjetas visibles a la vez con deslizamiento infinito hacia ambos lados.
                      </p>
                    </div>

                    {shopPreview && (
                      <div className="rounded-md border border-border bg-muted/30 p-3.5 space-y-1">
                        <p className="text-xs font-medium text-muted-foreground">
                          Vista previa del comportamiento actual
                        </p>
                        {shopPreview.inStockCount === 0 ? (
                          <p className="text-sm text-muted-foreground">
                            No hay productos activos con stock disponible ahora mismo.
                          </p>
                        ) : (
                          <>
                            <p className="text-sm text-foreground tabular-nums">
                              Rotación automática activa ·{" "}
                              <span className="font-semibold">{shopPreview.inStockCount}</span>{" "}
                              {shopPreview.inStockCount === 1
                                ? "producto disponible en stock"
                                : "productos disponibles en stock"}
                            </p>
                            <p className="text-xs text-muted-foreground tabular-nums">
                              Solo productos activos con existencias
                              {shopPreview.outOfStockCount > 0
                                ? ` · ${shopPreview.outOfStockCount} agotados excluidos automáticamente`
                                : ""}
                            </p>
                          </>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {activeProductSource === "MANUAL" && (
              <>
                <div className="space-y-2">
                  <Label>Featured Products (max. 6)</Label>
                  <p className="text-xs text-muted-foreground">
                    Select up to 6 products to show in the megamenu
                  </p>
                </div>
                <ProductSearch
                  products={products}
                  selectedIds={config.featuredProductIds}
                  onChange={handleProductChange}
                />
                <p className="text-xs text-muted-foreground tabular-nums">
                  {config.featuredProductIds.length}/6 selected
                </p>
              </>
            )}
          </TabsContent>

          <TabsContent value="videos" className="mt-4 space-y-5">
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>{isVideosItem ? "Fila superior (fuente de videos)" : "Fuente de videos"}</Label>
                <Select
                  value={config.videoSource}
                  onValueChange={(value) => handleVideoSourceChange(value as VideoSourceType)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="MANUAL">Selección manual</SelectItem>
                    <SelectItem value="CATEGORY">Por categoría</SelectItem>
                    <SelectItem value="LATEST">Más recientes</SelectItem>
                    <SelectItem value="POPULAR">Más populares</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  {config.videoSource === "MANUAL" && "Selecciona hasta 8 videos específicos para el carrusel infinito"}
                  {config.videoSource === "CATEGORY" && "Se mostrarán los 12 videos más recientes de la categoría en carrusel infinito"}
                  {config.videoSource === "LATEST" && "Se mostrarán los 12 videos más recientes en carrusel infinito"}
                  {config.videoSource === "POPULAR" && "Se mostrarán los 12 videos más populares en carrusel infinito"}
                </p>
              </div>

              {config.videoSource === "MANUAL" && (
                <div className="space-y-2">
                  <Label>Videos seleccionados (máx. 8)</Label>
                  <VideoSelector
                    value={config.videoIds.slice(0, 8)}
                    onChange={(ids) => setConfig((prev) => ({ ...prev, videoIds: ids.slice(0, 8) }))}
                    placeholder="Buscar videos..."
                  />
                  {config.videoIds.length >= 8 && (
                    <p className="text-xs text-amber-500">
                      Has alcanzado el máximo de 8 videos
                    </p>
                  )}
                </div>
              )}

              {config.videoSource === "CATEGORY" && (
                <div className="space-y-2">
                  <Label>Categoría</Label>
                  <Select
                    value={config.videoCategoryId || ""}
                    onValueChange={(value) => setConfig((prev) => ({ ...prev, videoCategoryId: value || null }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecciona una categoría" />
                    </SelectTrigger>
                    <SelectContent>
                      {videoCategories.map((category) => (
                        <SelectItem key={category.id} value={category.id}>
                          {category.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            {isVideosItem && (
              <div className="space-y-4 pt-4 border-t border-border">
                <div className="space-y-2">
                  <Label>Fila inferior (segundo carrusel de videos)</Label>
                  <Select
                    value={activeSecondaryVideoSource}
                    onValueChange={(value) =>
                      handleSecondaryVideoSourceChange(value as MegamenuSecondaryVideoSource)
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="RANDOM">
                        Aleatorios rotativos en cada apertura (Recomendado)
                      </SelectItem>
                      <SelectItem value="POPULAR">Más populares</SelectItem>
                      <SelectItem value="LATEST">Más recientes</SelectItem>
                      <SelectItem value="CATEGORY">Por categoría</SelectItem>
                      <SelectItem value="MANUAL">Selección manual</SelectItem>
                      <SelectItem value="NONE">Desactivada (solo 1 fila)</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    {activeSecondaryVideoSource === "RANDOM" &&
                      "Rota 12 videos distintos en cada apertura en bucle infinito, evitando repetir los 3 visibles de la fila superior."}
                    {activeSecondaryVideoSource === "POPULAR" &&
                      "Muestra los 12 videos más populares en bucle infinito, excluyendo los 3 visibles arriba."}
                    {activeSecondaryVideoSource === "LATEST" &&
                      "Muestra los 12 videos más recientes en bucle infinito, excluyendo los 3 visibles arriba."}
                    {activeSecondaryVideoSource === "CATEGORY" &&
                      "Muestra los 12 videos más recientes de la categoría elegida en bucle infinito."}
                    {activeSecondaryVideoSource === "MANUAL" &&
                      "Selecciona hasta 8 videos concretos para la segunda fila."}
                    {activeSecondaryVideoSource === "NONE" &&
                      "Solo se mostrará la fila superior de videos."}
                  </p>
                </div>

                {activeSecondaryVideoSource !== "NONE" && (
                  <div className="space-y-2">
                    <Label htmlFor="secondaryVideoTitle">Título de la fila inferior (opcional)</Label>
                    <Input
                      id="secondaryVideoTitle"
                      value={config.secondaryVideoTitle || ""}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, secondaryVideoTitle: e.target.value }))
                      }
                      placeholder={defaultSecondaryTitlePlaceholder || "Discover More"}
                    />
                    <p className="text-xs text-muted-foreground">
                      Déjalo vacío para usar el título automático ({defaultSecondaryTitlePlaceholder || "Discover More"}).
                    </p>
                  </div>
                )}

                {activeSecondaryVideoSource === "MANUAL" && (
                  <div className="space-y-2">
                    <Label>Videos de la fila inferior (máx. 8)</Label>
                    <VideoSelector
                      value={(config.secondaryVideoIds || []).slice(0, 8)}
                      onChange={(ids) =>
                        setConfig((prev) => ({ ...prev, secondaryVideoIds: ids.slice(0, 8) }))
                      }
                      placeholder="Buscar videos..."
                    />
                  </div>
                )}

                {activeSecondaryVideoSource === "CATEGORY" && (
                  <div className="space-y-2">
                    <Label>Categoría de la fila inferior</Label>
                    <Select
                      value={config.secondaryVideoCategoryId || ""}
                      onValueChange={(value) =>
                        setConfig((prev) => ({ ...prev, secondaryVideoCategoryId: value || null }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Selecciona una categoría" />
                      </SelectTrigger>
                      <SelectContent>
                        {videoCategories.map((category) => (
                          <SelectItem key={category.id} value={category.id}>
                            {category.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            )}
          </TabsContent>

          <TabsContent value="links" className="mt-4 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="linksSectionTitle">Título de la sección</Label>
              <Input
                id="linksSectionTitle"
                value={config.linksSectionTitle}
                onChange={(e) => setConfig((prev) => ({ ...prev, linksSectionTitle: e.target.value }))}
                placeholder="Descubre"
              />
              <p className="text-xs text-muted-foreground">
                Texto que aparecerá como título de la sección de enlaces
              </p>
            </div>
            <MegamenuLinksEditor
              links={config.links}
              onChange={(links) => setConfig((prev) => ({ ...prev, links }))}
              pages={pages}
              categories={videoCategories}
              systemCollections={systemCollections}
            />
          </TabsContent>
        </Tabs>

        <DialogFooter className="mt-6">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={handleSave} disabled={isSubmitting}>
            {isSubmitting && <IconLoader2 className="mr-2 size-4 animate-spin" />}
            <IconDeviceFloppy className="mr-2 size-4" />
            Guardar Megamenu
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
