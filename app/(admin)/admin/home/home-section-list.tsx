"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import {
  IconGripVertical,
  IconPencil,
  IconToggleLeft,
  IconToggleRight,
  IconPhoto,
  IconVideo,
  IconUsers,
  IconBrandCampaignmonitor,
  IconClock,
  IconLayoutGrid,
  IconShoppingBag,
  IconPlus,
  IconTrash,
  IconArrowUp,
  IconArrowDown,
  IconLoader2,
} from "@tabler/icons-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { HomeSectionType } from "@prisma/client"
import { toast } from "sonner"
import { HomeSectionEditor } from "./home-section-editor"
import {
  getEffectiveBgSource,
  getNormalizedManualVideoIds,
  type UnifiedBannerConfig,
} from "@/lib/banner-config"
import {
  getEffectiveHomeSectionType,
  type VirtualHomeSectionType,
} from "@/lib/home-section-utils"

interface HomeSection {
  id: string
  type: HomeSectionType
  title: string | null
  enabled: boolean
  order: number
  config: Record<string, unknown> | null
}

interface TypeConfig {
  label: string
  description: string
  icon: React.ComponentType<{ className?: string }>
  color: string
}

const sectionTypeConfig: Record<VirtualHomeSectionType, TypeConfig> = {
  PRODUCT_GRID: {
    label: "Tienda · Grid / Carrusel",
    description: "Cuadrícula o carrusel de productos con soporte para lanzamientos programados.",
    icon: IconShoppingBag,
    color: "text-rose-500",
  },
  VIDEO_GRID: {
    label: "Grid / Carrusel de Vídeos",
    description: "Muestra últimos vídeos, populares, por categoría, tag o selección manual.",
    icon: IconVideo,
    color: "text-blue-500",
  },
  HERO: {
    label: "Hero",
    description: "Portada principal a ancho completo con vídeo o imagen y botón CTA.",
    icon: IconPhoto,
    color: "text-purple-500",
  },
  ACTRESS_GRID: {
    label: "Grid de Modelos",
    description: "Carrusel de protagonistas destacadas, recientes o manuales.",
    icon: IconUsers,
    color: "text-pink-500",
  },
  CTA_BANNER: {
    label: "Banner CTA",
    description: "Banner promocional con vídeo o fotografía y llamada a la acción.",
    icon: IconBrandCampaignmonitor,
    color: "text-orange-500",
  },
  COUNTDOWN: {
    label: "Upcoming Scene",
    description: "Cuenta atrás automática o manual para próximos estrenos.",
    icon: IconClock,
    color: "text-green-500",
  },
  CATEGORY_FEATURED: {
    label: "Categoría Destacada",
    description: "Bloque dedicado a una categoría de vídeos concreta.",
    icon: IconLayoutGrid,
    color: "text-yellow-500",
  },
}

interface Page {
  id: string
  title: string
  slug: string
}

interface Tag {
  id: string
  name: string
  slug: string
}

interface Category {
  id: string
  name: string
  slug: string
}

interface ProductOption {
  id: string
  name: string
  slug: string
  images?: string[]
  effectiveStatus?: string
}

interface HomeSectionListProps {
  sections: HomeSection[]
  pages: Page[]
  tags: Tag[]
  categories: Category[]
  shopCategories: Category[]
  products: ProductOption[]
}

const VIDEO_SOURCE_LABELS: Record<string, string> = {
  manual: "Manual",
  latest: "Últimos vídeos",
  popular: "Más populares",
  popular_weekly: "Más vistos (semana)",
  trending: "Tendencias",
  category: "Por categoría",
  tag: "Por tag",
}

const PRODUCT_SOURCE_LABELS: Record<string, string> = {
  latest: "Últimos productos",
  upcoming: "Próximos lanzamientos",
  popular: "Más vendidos",
  offers: "En oferta",
  category: "Por categoría",
  tag: "Por tag",
  manual: "Selección manual",
}

const ROTATION_LABELS: Record<string, string> = {
  fixed: "Fijo",
  sequential: "Rotación en orden",
  random: "Rotación aleatoria",
}

export function HomeSectionList({
  sections,
  pages,
  tags,
  categories,
  shopCategories,
  products,
}: HomeSectionListProps) {
  const router = useRouter()
  const [items, setItems] = useState<HomeSection[]>(sections)
  const [editingSection, setEditingSection] = useState<HomeSection | null>(null)
  const [addModalOpen, setAddModalOpen] = useState(false)
  const [creatingType, setCreatingType] = useState<VirtualHomeSectionType | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<HomeSection | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [isReordering, setIsReordering] = useState(false)
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null)

  useEffect(() => {
    setItems(sections)
  }, [sections])

  const handleToggle = async (id: string, enabled: boolean) => {
    setItems((prev) =>
      prev.map((s) => (s.id === id ? { ...s, enabled: !enabled } : s))
    )
    try {
      const response = await fetch(`/api/admin/home-sections/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !enabled }),
      })

      if (response.ok) {
        toast.success(!enabled ? "Sección activada" : "Sección desactivada")
        router.refresh()
      } else {
        setItems(sections)
        const text = await response.text()
        toast.error(`Error al actualizar: ${text}`)
      }
    } catch {
      setItems(sections)
      toast.error("Error de red al actualizar la sección")
    }
  }

  const handleSave = async (id: string, data: Partial<HomeSection>) => {
    try {
      const response = await fetch(`/api/admin/home-sections/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      })

      if (response.ok) {
        toast.success("Sección guardada")
        setEditingSection(null)
        router.refresh()
      } else {
        const text = await response.text()
        toast.error(`Error al guardar: ${text}`)
      }
    } catch {
      toast.error("Error de red al guardar la sección")
    }
  }

  const handleCreate = async (virtualType: VirtualHomeSectionType) => {
    setCreatingType(virtualType)
    try {
      const response = await fetch("/api/admin/home-sections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: virtualType }),
      })

      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        toast.error(data.error || "No se pudo crear la sección")
        return
      }

      const created: HomeSection = await response.json()
      setItems((prev) => [...prev, created])
      setAddModalOpen(false)
      setEditingSection({
        ...created,
        config: (created.config as Record<string, unknown> | null) ?? {},
      })
      toast.success(`Componente "${sectionTypeConfig[virtualType].label}" creado`)
      router.refresh()
    } catch {
      toast.error("Error de red al crear la sección")
    } finally {
      setCreatingType(null)
    }
  }

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return
    setIsDeleting(true)
    try {
      const response = await fetch(`/api/admin/home-sections/${deleteTarget.id}`, {
        method: "DELETE",
      })
      if (response.ok) {
        setItems((prev) => prev.filter((s) => s.id !== deleteTarget.id))
        toast.success("Sección eliminada")
        setDeleteTarget(null)
        router.refresh()
      } else {
        const data = await response.json().catch(() => ({}))
        toast.error(data.error || "No se pudo eliminar la sección")
      }
    } catch {
      toast.error("Error de red al eliminar la sección")
    } finally {
      setIsDeleting(false)
    }
  }

  const handleReorder = async (fromIndex: number, toIndex: number) => {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= items.length ||
      toIndex >= items.length
    ) {
      return
    }

    const previous = items
    const newOrder = [...items]
    const [removed] = newOrder.splice(fromIndex, 1)
    newOrder.splice(toIndex, 0, removed)
    setItems(newOrder)
    setIsReordering(true)

    try {
      const response = await fetch("/api/admin/home-sections/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderedIds: newOrder.map((s) => s.id) }),
      })

      if (response.ok) {
        toast.success("Orden actualizado")
        router.refresh()
      } else {
        setItems(previous)
        toast.error("No se pudo guardar el nuevo orden")
      }
    } catch {
      setItems(previous)
      toast.error("Error de red al reordenar")
    } finally {
      setIsReordering(false)
      setDragIndex(null)
      setDragOverIndex(null)
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <p className="text-xs text-muted-foreground">
          {items.length} {items.length === 1 ? "componente" : "componentes"} en la Home
        </p>
        <Button onClick={() => setAddModalOpen(true)} size="sm">
          <IconPlus className="size-4 mr-2" />
          Añadir componente
        </Button>
      </div>

      {items.length === 0 ? (
        <div className="text-center py-12 border border-dashed rounded-lg text-muted-foreground">
          <p className="font-medium text-foreground">No hay componentes en la Home</p>
          <p className="text-sm mt-1 mb-4">
            Añade un Hero, un Carrusel de Vídeos o un Grid de Productos de la Tienda para empezar.
          </p>
          <Button onClick={() => setAddModalOpen(true)} size="sm">
            <IconPlus className="size-4 mr-2" />
            Añadir primer componente
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          {items.map((section, index) => {
            const effectiveType = getEffectiveHomeSectionType(section)
            const config = sectionTypeConfig[effectiveType]
            const Icon = config?.icon

            return (
              <div
                key={section.id}
                className={`flex items-center gap-3 p-4 rounded-lg border transition-colors ${
                  section.enabled
                    ? "bg-card border-border"
                    : "bg-muted/50 border-muted opacity-60"
                } ${
                  dragOverIndex === index && dragIndex !== index
                    ? "ring-2 ring-primary border-primary"
                    : ""
                }`}
                draggable
                onDragStart={(e) => {
                  setDragIndex(index)
                  e.dataTransfer.setData("text/plain", index.toString())
                }}
                onDragOver={(e) => {
                  e.preventDefault()
                  if (dragOverIndex !== index) setDragOverIndex(index)
                }}
                onDragLeave={() => {
                  if (dragOverIndex === index) setDragOverIndex(null)
                }}
                onDragEnd={() => {
                  setDragIndex(null)
                  setDragOverIndex(null)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  const from = parseInt(e.dataTransfer.getData("text/plain"), 10)
                  if (!Number.isNaN(from)) {
                    handleReorder(from, index)
                  }
                }}
              >
                <div className="cursor-grab text-muted-foreground hover:text-foreground">
                  <IconGripVertical className="size-5" />
                </div>

                {/* Quick Up/Down reorder buttons */}
                <div className="flex flex-col gap-0.5">
                  <button
                    type="button"
                    disabled={index === 0 || isReordering}
                    onClick={() => handleReorder(index, index - 1)}
                    className="p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer"
                    title="Subir"
                  >
                    <IconArrowUp className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={index === items.length - 1 || isReordering}
                    onClick={() => handleReorder(index, index + 1)}
                    className="p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer"
                    title="Bajar"
                  >
                    <IconArrowDown className="size-3.5" />
                  </button>
                </div>

                <div className="flex-shrink-0">
                  {Icon && <Icon className={`size-6 ${config.color}`} />}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium truncate">
                      {section.title || config?.label || effectiveType}
                    </span>
                    <Badge variant="secondary" className="text-xs">
                      {config?.label}
                    </Badge>
                  </div>

                  {effectiveType === "PRODUCT_GRID" && section.config && (() => {
                    const cfg = section.config as {
                      source?: string
                      displayMode?: string
                      limit?: number
                      columns?: number
                      categorySlug?: string
                      productIds?: string[]
                    }
                    const src = cfg.source || "latest"
                    const modeLabel =
                      cfg.displayMode === "grid"
                        ? `Cuadrícula (${cfg.columns || 4} col)`
                        : "Carrusel horizontal"
                    const sourceDetail =
                      src === "manual"
                        ? `Manual (${Array.isArray(cfg.productIds) ? cfg.productIds.length : 0} productos)`
                        : src === "category" && cfg.categorySlug
                        ? `Categoría: ${cfg.categorySlug}`
                        : PRODUCT_SOURCE_LABELS[src] || src
                    return (
                      <p className="text-sm text-muted-foreground mt-1 truncate">
                        {sourceDetail} · {modeLabel}
                        {src !== "manual" ? ` · Límite: ${cfg.limit || 8}` : ""}
                      </p>
                    )
                  })()}

                  {effectiveType === "VIDEO_GRID" && section.config && (
                    <p className="text-sm text-muted-foreground mt-1 truncate">
                      Fuente:{" "}
                      {VIDEO_SOURCE_LABELS[
                        (section.config as { source?: string }).source || "latest"
                      ] || (section.config as { source?: string }).source}{" "}
                      ·{" "}
                      {(section.config as { displayMode?: string }).displayMode === "grid"
                        ? `Cuadrícula (${(section.config as { columns?: number }).columns || 3} col)`
                        : "Carrusel"}{" "}
                      · Límite: {(section.config as { limit?: number }).limit || 6}
                    </p>
                  )}

                  {(effectiveType === "HERO" || effectiveType === "CTA_BANNER") &&
                    section.config &&
                    (() => {
                      const cfg = section.config as UnifiedBannerConfig
                      const bgSource = getEffectiveBgSource(cfg, section.type)
                      const parts: string[] = []
                      if (bgSource === "dbVideo") {
                        const src = cfg.dbVideoSource || "manual"
                        if (src === "manual") {
                          const count = getNormalizedManualVideoIds(cfg).length
                          parts.push(
                            `Vídeo web · Manual (${count} ${count === 1 ? "vídeo" : "vídeos"})`
                          )
                        } else {
                          parts.push(`Vídeo web · ${VIDEO_SOURCE_LABELS[src] || src}`)
                        }
                        parts.push(ROTATION_LABELS[cfg.rotationMode || "fixed"] || "Fijo")
                      } else if (bgSource === "uploadedVideo") {
                        parts.push("Vídeo subido")
                      } else {
                        parts.push("Imagen de fondo")
                      }
                      if (cfg.title) {
                        parts.push(cfg.title)
                      }
                      return (
                        <p className="text-sm text-muted-foreground mt-1 truncate">
                          {parts.join(" · ")}
                        </p>
                      )
                    })()}

                  {effectiveType === "COUNTDOWN" &&
                    section.config &&
                    (() => {
                      const cfg = section.config as {
                        mode?: string
                        videoId?: string
                        videoTitle?: string
                        targetDate?: string
                      }
                      const effectiveMode =
                        cfg.mode || (cfg.videoId ? "auto" : cfg.targetDate ? "manual" : "auto")
                      return (
                        <p className="text-sm text-muted-foreground mt-1 truncate">
                          {effectiveMode === "auto"
                            ? cfg.videoTitle
                              ? `Automático · Vídeo: ${cfg.videoTitle}`
                              : "Automático · Piloto automático (próximo estreno / último vídeo)"
                            : `Manual · Fecha: ${cfg.targetDate || "Sin fecha"}`}
                        </p>
                      )
                    })()}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleToggle(section.id, section.enabled)}
                    title={section.enabled ? "Desactivar" : "Activar"}
                  >
                    {section.enabled ? (
                      <IconToggleRight className="size-5 text-green-500" />
                    ) : (
                      <IconToggleLeft className="size-5 text-muted-foreground" />
                    )}
                  </Button>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setEditingSection(section)}
                  >
                    <IconPencil className="size-4 mr-1.5" />
                    Editar
                  </Button>

                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setDeleteTarget(section)}
                    title="Eliminar componente"
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <IconTrash className="size-4" />
                  </Button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Add Component Modal */}
      <Dialog open={addModalOpen} onOpenChange={setAddModalOpen}>
        <DialogContent className="max-w-2xl text-foreground">
          <DialogHeader>
            <DialogTitle>Añadir componente a la Home</DialogTitle>
            <DialogDescription>
              Elige el bloque que quieres añadir. Podrás configurarlo y moverlo al lugar que prefieras.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2">
            {(
              Object.entries(sectionTypeConfig) as [VirtualHomeSectionType, TypeConfig][]
            ).map(([key, cfg]) => {
              const Icon = cfg.icon
              const isCreating = creatingType === key
              return (
                <button
                  key={key}
                  type="button"
                  disabled={creatingType !== null}
                  onClick={() => handleCreate(key)}
                  className="flex items-start gap-3 p-4 rounded-lg border text-left hover:bg-accent/50 hover:border-primary/50 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <div className="p-2 rounded-md bg-muted shrink-0">
                    {isCreating ? (
                      <IconLoader2 className="size-5 animate-spin text-primary" />
                    ) : (
                      <Icon className={`size-5 ${cfg.color}`} />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="font-medium text-sm">{cfg.label}</p>
                    <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                      {cfg.description}
                    </p>
                  </div>
                </button>
              )
            })}
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !isDeleting) setDeleteTarget(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar este componente de la Home?</AlertDialogTitle>
            <AlertDialogDescription>
              Se eliminará &ldquo;
              {deleteTarget
                ? deleteTarget.title ||
                  sectionTypeConfig[getEffectiveHomeSectionType(deleteTarget)]?.label ||
                  deleteTarget.type
                : ""}
              &rdquo; de la página principal. Los productos o vídeos en sí no se borrarán.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteConfirm}
              disabled={isDeleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isDeleting ? "Eliminando..." : "Eliminar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {editingSection && (
        <HomeSectionEditor
          section={editingSection}
          pages={pages}
          tags={tags}
          categories={categories}
          shopCategories={shopCategories}
          products={products}
          onSave={handleSave}
          onClose={() => setEditingSection(null)}
        />
      )}
    </>
  )
}
