"use client"

import * as React from "react"
import Image from "next/image"
import * as UpChunk from "@mux/upchunk"
import {
  IconX,
  IconGripVertical,
  IconPhoto,
  IconLoader2,
  IconStar,
  IconStarFilled,
  IconUpload,
  IconVideo,
  IconPlayerPlayFilled,
  IconSettings,
  IconSearch,
  IconLink,
  IconDeviceMobile,
  IconDeviceDesktop,
  IconAspectRatio,
} from "@tabler/icons-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { toast } from "sonner"
import {
  detectOrientationFromAspectRatio,
  extractProductImages,
  formatVideoDuration,
  type ProductGalleryItem,
  type ProductGalleryVideoItem,
  type ProductVideoOrientation,
} from "@/lib/product-media"

interface CatalogVideoResult {
  id: string
  title: string
  slug: string
  thumbnailUrl: string | null
  muxPlaybackId: string | null
  duration: number | null
  status: string
}

interface ProductImageGalleryProps {
  images: string[]
  onChange: (images: string[]) => void
  /** Optional unified media list (images + videos) in exact carousel order */
  media?: ProductGalleryItem[]
  onMediaChange?: (media: ProductGalleryItem[]) => void
}

const MAX_VIDEO_SIZE_BYTES = 500 * 1024 * 1024 // 500MB for product demo clips

function orientationLabel(orientation: ProductVideoOrientation): string {
  switch (orientation) {
    case "vertical":
      return "Vertical"
    case "horizontal":
      return "Horizontal"
    case "square":
      return "Cuadrado"
    default:
      return "Auto"
  }
}

export function ProductImageGallery({
  images,
  onChange,
  media,
  onMediaChange,
}: ProductImageGalleryProps) {
  const supportsVideo = typeof onMediaChange === "function"

  const items: ProductGalleryItem[] = React.useMemo(() => {
    if (media) return media
    return images.map((url, idx) => ({
      id: `img-${idx}`,
      type: "image" as const,
      url,
    }))
  }, [media, images])

  const commitItems = React.useCallback(
    (nextItems: ProductGalleryItem[]) => {
      if (onMediaChange) {
        onMediaChange(nextItems)
      }
      onChange(extractProductImages(nextItems))
    },
    [onChange, onMediaChange]
  )

  const [isUploadingImages, setIsUploadingImages] = React.useState(false)
  const [draggedIndex, setDraggedIndex] = React.useState<number | null>(null)
  const [dragOverIndex, setDragOverIndex] = React.useState<number | null>(null)
  const [isDragOver, setIsDragOver] = React.useState(false)
  const fileInputRef = React.useRef<HTMLInputElement>(null)
  const videoFileInputRef = React.useRef<HTMLInputElement>(null)
  const posterInputRef = React.useRef<HTMLInputElement>(null)

  // Video upload / add dialog state
  const [videoDialogOpen, setVideoDialogOpen] = React.useState(false)
  const [videoDialogTab, setVideoDialogTab] = React.useState("upload")
  const [isUploadingVideo, setIsUploadingVideo] = React.useState(false)
  const [videoUploadProgress, setVideoUploadProgress] = React.useState(0)
  const [videoUploadStage, setVideoUploadStage] = React.useState<string>("")
  const [newVideoTitle, setNewVideoTitle] = React.useState("")
  const [newVideoOrientation, setNewVideoOrientation] =
    React.useState<ProductVideoOrientation>("auto")

  // Catalog picker state
  const [catalogQuery, setCatalogQuery] = React.useState("")
  const [catalogResults, setCatalogResults] = React.useState<CatalogVideoResult[]>([])
  const [isSearchingCatalog, setIsSearchingCatalog] = React.useState(false)

  // Direct URL video state
  const [directVideoUrl, setDirectVideoUrl] = React.useState("")
  const [directPosterUrl, setDirectPosterUrl] = React.useState("")

  // Edit existing video dialog state
  const [editingVideoId, setEditingVideoId] = React.useState<string | null>(null)
  const [editTitle, setEditTitle] = React.useState("")
  const [editOrientation, setEditOrientation] =
    React.useState<ProductVideoOrientation>("auto")
  const [editPosterUrl, setEditPosterUrl] = React.useState("")
  const [isUploadingPoster, setIsUploadingPoster] = React.useState(false)

  const editingVideo = React.useMemo(
    () =>
      items.find(
        (item): item is ProductGalleryVideoItem =>
          item.type === "video" && item.id === editingVideoId
      ) ?? null,
    [items, editingVideoId]
  )

  // First image index (used for primary catalog thumbnail badge)
  const firstImageIndex = React.useMemo(
    () => items.findIndex((item) => item.type === "image"),
    [items]
  )

  const handleRemoveItem = (index: number) => {
    const next = items.filter((_, i) => i !== index)
    commitItems(next)
  }

  const handleSetPrimary = (index: number) => {
    if (index === 0) return
    const next = [...items]
    const [removed] = next.splice(index, 1)
    next.unshift(removed)
    commitItems(next)
  }

  // Drag and drop handlers for reordering images & videos together
  const handleDragStart = (e: React.DragEvent, index: number) => {
    setDraggedIndex(index)
    e.dataTransfer.effectAllowed = "move"
    e.dataTransfer.setData("text/plain", index.toString())
    setTimeout(() => {
      const target = e.target as HTMLElement
      target.style.opacity = "0.5"
    }, 0)
  }

  const handleDragEnd = (e: React.DragEvent) => {
    const target = e.target as HTMLElement
    target.style.opacity = "1"
    setDraggedIndex(null)
    setDragOverIndex(null)
  }

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = "move"
    if (draggedIndex !== null && draggedIndex !== index) {
      setDragOverIndex(index)
    }
  }

  const handleDragLeave = () => {
    setDragOverIndex(null)
  }

  const handleDrop = (e: React.DragEvent, dropIndex: number) => {
    e.preventDefault()
    const dragIndex = parseInt(e.dataTransfer.getData("text/plain"), 10)

    if (Number.isNaN(dragIndex) || dragIndex === dropIndex) {
      setDraggedIndex(null)
      setDragOverIndex(null)
      return
    }

    const next = [...items]
    const [draggedItem] = next.splice(dragIndex, 1)
    next.splice(dropIndex, 0, draggedItem)
    commitItems(next)

    setDraggedIndex(null)
    setDragOverIndex(null)
  }

  // Upload images using /api/upload
  const uploadImageFiles = async (files: File[]) => {
    if (files.length === 0) return

    const validFiles = files.filter((file) => {
      const isValidType = ["image/jpeg", "image/png", "image/webp"].includes(file.type)
      const isValidSize = file.size <= 4 * 1024 * 1024
      if (!isValidType) {
        toast.error(`${file.name}: Tipo no válido. Solo JPG, PNG, WebP`)
      }
      if (!isValidSize) {
        toast.error(`${file.name}: Demasiado grande. Máximo 4MB`)
      }
      return isValidType && isValidSize
    })

    if (validFiles.length === 0) return

    setIsUploadingImages(true)
    const uploadedItems: ProductGalleryItem[] = []

    try {
      for (const file of validFiles) {
        const formData = new FormData()
        formData.append("file", file)
        formData.append("folder", "products")

        const res = await fetch("/api/upload", {
          method: "POST",
          body: formData,
        })

        if (res.ok) {
          const data = await res.json()
          uploadedItems.push({
            id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            type: "image",
            url: data.url,
          })
        } else {
          const error = await res.json().catch(() => ({}))
          toast.error(`Error subiendo ${file.name}: ${error.error || "Error"}`)
        }
      }

      if (uploadedItems.length > 0) {
        commitItems([...items, ...uploadedItems])
        toast.success(
          `${uploadedItems.length} imagen${uploadedItems.length > 1 ? "es subidas" : " subida"} correctamente`
        )
      }
    } catch (error) {
      console.error("Upload error:", error)
      toast.error("Error al subir imágenes")
    } finally {
      setIsUploadingImages(false)
    }
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    uploadImageFiles(files)
    if (fileInputRef.current) {
      fileInputRef.current.value = ""
    }
  }

  // Detect natural dimensions locally from browser video metadata as instant hint
  const detectLocalVideoOrientation = (file: File): Promise<ProductVideoOrientation> =>
    new Promise((resolve) => {
      try {
        const videoEl = document.createElement("video")
        videoEl.preload = "metadata"
        const objectUrl = URL.createObjectURL(file)
        videoEl.onloadedmetadata = () => {
          const w = videoEl.videoWidth
          const h = videoEl.videoHeight
          URL.revokeObjectURL(objectUrl)
          if (w > 0 && h > 0) {
            if (w / h < 0.9) resolve("vertical")
            else if (w / h > 1.1) resolve("horizontal")
            else resolve("square")
          } else {
            resolve("auto")
          }
        }
        videoEl.onerror = () => {
          URL.revokeObjectURL(objectUrl)
          resolve("auto")
        }
        videoEl.src = objectUrl
      } catch {
        resolve("auto")
      }
    })

  // Upload video directly to Mux via UpChunk (same flow as /admin/videos)
  const handleMuxVideoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (videoFileInputRef.current) {
      videoFileInputRef.current.value = ""
    }
    if (!file) return

    if (!file.type.startsWith("video/")) {
      toast.error("Selecciona un archivo de vídeo válido (MP4, MOV, WebM)")
      return
    }
    if (file.size > MAX_VIDEO_SIZE_BYTES) {
      toast.error("El vídeo supera el límite de 500MB")
      return
    }

    const detectedLocalOrientation =
      newVideoOrientation === "auto"
        ? await detectLocalVideoOrientation(file)
        : newVideoOrientation

    setIsUploadingVideo(true)
    setVideoUploadProgress(0)
    setVideoUploadStage("Preparando subida a Mux...")

    try {
      const res = await fetch("/api/admin/videos/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      })
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        throw new Error(errData.error || "No se pudo iniciar la subida a Mux")
      }

      const { uploadUrl, uploadId } = await res.json()
      setVideoUploadStage("Subiendo vídeo...")

      await new Promise<void>((resolve, reject) => {
        const upload = UpChunk.createUpload({
          endpoint: uploadUrl,
          file,
          chunkSize: 30720,
        })

        upload.on("progress", (progress) => {
          setVideoUploadProgress(Math.round(progress.detail))
        })

        upload.on("error", (err) => {
          reject(new Error(err.detail?.message || "Error subiendo el vídeo a Mux"))
        })

        upload.on("success", () => {
          resolve()
        })
      })

      setVideoUploadProgress(100)
      setVideoUploadStage("Procesando vídeo en Mux...")

      // Poll until Mux asset has playbackId & ready status (up to ~2 minutes)
      let playbackId: string | null = null
      let assetId: string | null = null
      let duration: number | null = null
      let aspectRatio: string | null = null

      for (let attempt = 0; attempt < 40; attempt++) {
        await new Promise((r) => setTimeout(r, 3000))
        const statusRes = await fetch(
          `/api/admin/videos/upload?uploadId=${encodeURIComponent(uploadId)}`,
          { cache: "no-store" }
        )
        if (!statusRes.ok) continue
        const statusData = await statusRes.json()
        if (statusData.assetId) assetId = statusData.assetId
        if (statusData.playbackId) playbackId = statusData.playbackId
        if (statusData.duration) duration = statusData.duration
        if (statusData.aspectRatio) aspectRatio = statusData.aspectRatio

        if (statusData.assetStatus === "errored") {
          throw new Error("Mux reportó un error procesando el vídeo")
        }
        if (statusData.assetStatus === "ready" && playbackId) {
          break
        }
      }

      if (!playbackId) {
        throw new Error(
          "El vídeo tardó demasiado en procesarse. Inténtalo de nuevo en unos momentos."
        )
      }

      const finalOrientation: ProductVideoOrientation =
        newVideoOrientation !== "auto"
          ? newVideoOrientation
          : aspectRatio
            ? detectOrientationFromAspectRatio(aspectRatio)
            : detectedLocalOrientation

      const newVideoItem: ProductGalleryVideoItem = {
        id: `vid-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type: "video",
        source: "mux",
        muxPlaybackId: playbackId,
        muxAssetId: assetId,
        muxUploadId: uploadId,
        title: newVideoTitle.trim() || null,
        orientation: finalOrientation,
        aspectRatio,
        duration,
      }

      commitItems([...items, newVideoItem])
      toast.success("Vídeo añadido a la galería del producto")
      setNewVideoTitle("")
      setNewVideoOrientation("auto")
      setVideoDialogOpen(false)
    } catch (error) {
      console.error("Error uploading product video:", error)
      toast.error(error instanceof Error ? error.message : "Error al subir vídeo")
    } finally {
      setIsUploadingVideo(false)
      setVideoUploadProgress(0)
      setVideoUploadStage("")
    }
  }

  // Search existing catalog videos
  React.useEffect(() => {
    if (!videoDialogOpen || videoDialogTab !== "catalog") return
    let cancelled = false

    const timer = setTimeout(async () => {
      setIsSearchingCatalog(true)
      try {
        const res = await fetch(
          `/api/admin/videos/search?q=${encodeURIComponent(catalogQuery)}&limit=15`
        )
        if (!res.ok) return
        const data = await res.json()
        if (!cancelled) {
          setCatalogResults(
            (data.videos || []).filter((v: CatalogVideoResult) => Boolean(v.muxPlaybackId))
          )
        }
      } catch {
        // ignore transient search errors
      } finally {
        if (!cancelled) setIsSearchingCatalog(false)
      }
    }, 250)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [videoDialogOpen, videoDialogTab, catalogQuery])

  const handleAttachCatalogVideo = (video: CatalogVideoResult) => {
    if (!video.muxPlaybackId) return
    const newItem: ProductGalleryVideoItem = {
      id: `vid-cat-${video.id}-${Date.now().toString(36)}`,
      type: "video",
      source: "mux",
      muxPlaybackId: video.muxPlaybackId,
      posterUrl: video.thumbnailUrl || null,
      linkedVideoId: video.id,
      linkedVideoSlug: video.slug,
      title: video.title,
      orientation: newVideoOrientation === "auto" ? "horizontal" : newVideoOrientation,
      duration: video.duration || null,
    }
    commitItems([...items, newItem])
    toast.success(`Vídeo "${video.title}" añadido a la galería`)
    setVideoDialogOpen(false)
  }

  const handleAddDirectUrlVideo = () => {
    const cleanUrl = directVideoUrl.trim()
    if (!cleanUrl || (!cleanUrl.startsWith("https://") && !cleanUrl.startsWith("http://") && !cleanUrl.startsWith("/"))) {
      toast.error("Introduce una URL válida de vídeo (https://...)")
      return
    }
    const cleanPoster = directPosterUrl.trim() || null
    const newItem: ProductGalleryVideoItem = {
      id: `vid-url-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type: "video",
      source: "url",
      videoUrl: cleanUrl,
      posterUrl: cleanPoster,
      title: newVideoTitle.trim() || null,
      orientation: newVideoOrientation,
    }
    commitItems([...items, newItem])
    toast.success("Vídeo añadido a la galería")
    setDirectVideoUrl("")
    setDirectPosterUrl("")
    setNewVideoTitle("")
    setNewVideoOrientation("auto")
    setVideoDialogOpen(false)
  }

  // Edit existing video modal handlers
  const openEditVideoModal = (item: ProductGalleryVideoItem) => {
    setEditingVideoId(item.id)
    setEditTitle(item.title || "")
    setEditOrientation(item.orientation || "auto")
    setEditPosterUrl(item.posterUrl || "")
  }

  const handlePosterUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (posterInputRef.current) posterInputRef.current.value = ""
    if (!file) return

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Solo JPG, PNG o WebP")
      return
    }
    if (file.size > 4 * 1024 * 1024) {
      toast.error("Máximo 4MB")
      return
    }

    setIsUploadingPoster(true)
    try {
      const formData = new FormData()
      formData.append("file", file)
      formData.append("folder", "products")
      const res = await fetch("/api/upload", { method: "POST", body: formData })
      if (!res.ok) throw new Error("Error subiendo portada")
      const data = await res.json()
      setEditPosterUrl(data.url)
      toast.success("Portada del vídeo subida")
    } catch {
      toast.error("No se pudo subir la portada")
    } finally {
      setIsUploadingPoster(false)
    }
  }

  const handleSaveVideoEdit = () => {
    if (!editingVideoId) return
    const next = items.map((item) => {
      if (item.type === "video" && item.id === editingVideoId) {
        return {
          ...item,
          title: editTitle.trim() || null,
          orientation: editOrientation,
          posterUrl: editPosterUrl.trim() || null,
        }
      }
      return item
    })
    commitItems(next)
    setEditingVideoId(null)
    toast.success("Vídeo actualizado")
  }

  // Dropzone events (for image files)
  const handleDropzoneDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(true)
  }

  const handleDropzoneDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(false)
  }

  const handleDropzoneDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(false)
    const files = Array.from(e.dataTransfer.files)
    uploadImageFiles(files)
  }

  const videoCount = items.filter((i) => i.type === "video").length
  const imageCount = items.length - videoCount

  return (
    <div className="space-y-4">
      {/* Upload Controls */}
      <div className="space-y-3">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="hidden"
          onChange={handleFileChange}
        />

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploadingImages || isUploadingVideo}
          >
            {isUploadingImages ? (
              <IconLoader2 className="mr-2 size-4 animate-spin" />
            ) : (
              <IconUpload className="mr-2 size-4" />
            )}
            {isUploadingImages ? "Subiendo..." : "Subir imágenes"}
          </Button>

          {supportsVideo && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setVideoDialogTab("upload")
                setVideoDialogOpen(true)
              }}
              disabled={isUploadingImages || isUploadingVideo}
            >
              <IconVideo className="mr-2 size-4" />
              Añadir vídeo
            </Button>
          )}

          <span className="text-sm text-muted-foreground">
            o arrastra imágenes abajo
          </span>
        </div>

        {/* Image Dropzone */}
        <div
          onDragOver={handleDropzoneDragOver}
          onDragLeave={handleDropzoneDragLeave}
          onDrop={handleDropzoneDrop}
          className={`
            border-2 border-dashed rounded-lg p-6 min-h-[112px] flex flex-col items-center justify-center gap-2 transition-colors cursor-pointer
            ${isDragOver ? "border-primary bg-primary/5" : "border-muted-foreground/25 hover:border-primary/50"}
            ${isUploadingImages ? "pointer-events-none opacity-50" : ""}
          `}
          onClick={() => !isUploadingImages && fileInputRef.current?.click()}
        >
          {isUploadingImages ? (
            <>
              <IconLoader2 className="size-8 animate-spin text-muted-foreground" />
              <p className="text-sm text-muted-foreground">Subiendo imágenes...</p>
            </>
          ) : (
            <>
              <IconUpload className="size-7 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                {isDragOver ? "Suelta las imágenes aquí" : "Arrastra imágenes aquí o haz clic"}
              </p>
              <p className="text-xs text-muted-foreground/70">JPG, PNG, WebP hasta 4MB</p>
            </>
          )}
        </div>
      </div>

      {/* Unified Media Grid (Images + Videos) */}
      {items.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground tabular-nums">
              {imageCount} imagen{imageCount !== 1 ? "es" : ""}
              {videoCount > 0 ? ` · ${videoCount} vídeo${videoCount !== 1 ? "s" : ""}` : ""} — Arrastra para ordenar en el carrusel
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {items.map((item, index) => {
              const isPrimaryImage = item.type === "image" && index === firstImageIndex
              const videoDuration =
                item.type === "video" ? formatVideoDuration(item.duration) : null

              return (
                <div
                  key={`${item.id}-${index}`}
                  draggable
                  onDragStart={(e) => handleDragStart(e, index)}
                  onDragEnd={handleDragEnd}
                  onDragOver={(e) => handleDragOver(e, index)}
                  onDragLeave={handleDragLeave}
                  onDrop={(e) => handleDrop(e, index)}
                  className={`
                    relative group aspect-square rounded-lg overflow-hidden border-2 transition-all cursor-grab active:cursor-grabbing bg-muted
                    ${dragOverIndex === index ? "border-primary scale-105 shadow-lg" : "border-transparent"}
                    ${draggedIndex === index ? "opacity-50" : ""}
                    ${index === 0 ? "ring-2 ring-primary ring-offset-2 ring-offset-background" : ""}
                  `}
                >
                  {item.type === "image" ? (
                    <Image
                      src={item.url}
                      alt={`Producto imagen ${index + 1}`}
                      fill
                      className="object-cover"
                      sizes="(max-width: 640px) 50vw, (max-width: 768px) 33vw, 25vw"
                    />
                  ) : (
                    <div className="relative w-full h-full bg-zinc-950 flex items-center justify-center">
                      {item.posterUrl ? (
                        <img
                          src={item.posterUrl}
                          alt={item.title || `Vídeo ${index + 1}`}
                          className="w-full h-full object-cover opacity-85"
                        />
                      ) : (
                        <div className="flex flex-col items-center gap-1.5 text-zinc-400 px-2 text-center">
                          <IconVideo className="size-8" />
                          <span className="text-[11px] line-clamp-1">
                            {item.title || "Vídeo Mux"}
                          </span>
                        </div>
                      )}
                      <div className="pointer-events-none absolute inset-0 bg-black/25 flex items-center justify-center">
                        <div className="size-10 rounded-full bg-black/70 text-white flex items-center justify-center">
                          <IconPlayerPlayFilled className="size-5 ml-0.5" />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Overlay with actions */}
                  <div className="absolute inset-0 bg-black/65 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                    <div className="absolute top-2 left-2">
                      <IconGripVertical className="size-5 text-white/70" />
                    </div>

                    {index !== 0 && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="icon"
                        className="size-8"
                        onClick={() => handleSetPrimary(index)}
                        title="Mover al inicio del carrusel"
                      >
                        <IconStar className="size-4" />
                      </Button>
                    )}

                    {item.type === "video" && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="icon"
                        className="size-8"
                        onClick={() => openEditVideoModal(item)}
                        title="Editar orientación o portada"
                      >
                        <IconSettings className="size-4" />
                      </Button>
                    )}

                    <Button
                      type="button"
                      variant="destructive"
                      size="icon"
                      className="size-8"
                      onClick={() => handleRemoveItem(index)}
                      title={item.type === "video" ? "Eliminar vídeo" : "Eliminar imagen"}
                    >
                      <IconX className="size-4" />
                    </Button>
                  </div>

                  {/* Top-right video orientation tag */}
                  {item.type === "video" && (
                    <div className="pointer-events-none absolute top-2 right-2 bg-black/75 text-white text-[10px] font-medium px-1.5 py-0.5 rounded flex items-center gap-1">
                      {item.orientation === "vertical" ? (
                        <IconDeviceMobile className="size-3" />
                      ) : item.orientation === "horizontal" ? (
                        <IconDeviceDesktop className="size-3" />
                      ) : (
                        <IconAspectRatio className="size-3" />
                      )}
                      <span>{orientationLabel(item.orientation)}</span>
                    </div>
                  )}

                  {/* Bottom-left badge */}
                  {index === 0 ? (
                    <Badge className="absolute bottom-2 left-2 bg-primary text-primary-foreground gap-1">
                      <IconStarFilled className="size-3" />
                      {item.type === "video" ? "Slide #1 (Vídeo)" : "Principal"}
                    </Badge>
                  ) : isPrimaryImage ? (
                    <Badge variant="secondary" className="absolute bottom-2 left-2 text-[10px]">
                      Portada tienda
                    </Badge>
                  ) : (
                    <div className="absolute bottom-2 left-2 bg-black/70 text-white text-xs px-2 py-0.5 rounded tabular-nums">
                      {index + 1}
                    </div>
                  )}

                  {/* Bottom-right duration for videos */}
                  {videoDuration && (
                    <div className="pointer-events-none absolute bottom-2 right-2 bg-black/75 text-white text-[10px] px-1.5 py-0.5 rounded tabular-nums">
                      {videoDuration}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Empty state */}
      {items.length === 0 && !isUploadingImages && (
        <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
          <IconPhoto className="size-12 mb-2 opacity-20" />
          <p className="text-sm">No hay imágenes ni vídeos</p>
          <p className="text-xs">Sube fotos o añade vídeos del producto usando los botones de arriba</p>
        </div>
      )}

      {/* Add Video Dialog */}
      {supportsVideo && (
        <Dialog open={videoDialogOpen} onOpenChange={(open) => !isUploadingVideo && setVideoDialogOpen(open)}>
          <DialogContent className="max-w-xl">
            <DialogHeader>
              <DialogTitle>Añadir vídeo al carrusel del producto</DialogTitle>
              <DialogDescription>
                Sube un clip vertical u horizontal a Mux (igual que el resto de vídeos de la web) o elige uno ya existente.
              </DialogDescription>
            </DialogHeader>

            <Tabs value={videoDialogTab} onValueChange={setVideoDialogTab}>
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="upload" disabled={isUploadingVideo}>
                  Subir a Mux
                </TabsTrigger>
                <TabsTrigger value="catalog" disabled={isUploadingVideo}>
                  Del catálogo
                </TabsTrigger>
                <TabsTrigger value="url" disabled={isUploadingVideo}>
                  URL directa
                </TabsTrigger>
              </TabsList>

              {/* Tab 1: Upload to Mux via UpChunk */}
              <TabsContent value="upload" className="space-y-4 pt-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="prod-vid-title">Título / etiqueta (opcional)</Label>
                    <Input
                      id="prod-vid-title"
                      value={newVideoTitle}
                      onChange={(e) => setNewVideoTitle(e.target.value)}
                      placeholder="Ej: Cómo queda puesto"
                      disabled={isUploadingVideo}
                      maxLength={120}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Formato / orientación</Label>
                    <Select
                      value={newVideoOrientation}
                      onValueChange={(val) =>
                        setNewVideoOrientation(val as ProductVideoOrientation)
                      }
                      disabled={isUploadingVideo}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="auto">Automático (detectar del vídeo)</SelectItem>
                        <SelectItem value="vertical">Vertical (9:16 / móvil)</SelectItem>
                        <SelectItem value="horizontal">Horizontal (16:9)</SelectItem>
                        <SelectItem value="square">Cuadrado (1:1)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <input
                  ref={videoFileInputRef}
                  type="file"
                  accept="video/mp4,video/quicktime,video/webm,video/*"
                  className="hidden"
                  onChange={handleMuxVideoFileChange}
                />

                {isUploadingVideo ? (
                  <div className="rounded-lg border p-6 space-y-3 text-center">
                    <IconLoader2 className="size-8 animate-spin mx-auto text-primary" />
                    <p className="text-sm font-medium">{videoUploadStage}</p>
                    <Progress value={videoUploadProgress} className="h-2" />
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {videoUploadProgress}% — No cierres esta ventana hasta que finalice
                    </p>
                  </div>
                ) : (
                  <div
                    onClick={() => videoFileInputRef.current?.click()}
                    className="border-2 border-dashed rounded-lg p-8 text-center cursor-pointer hover:border-primary/60 transition-colors space-y-2"
                  >
                    <IconVideo className="size-9 mx-auto text-muted-foreground" />
                    <p className="text-sm font-medium">
                      Haz clic para seleccionar el vídeo (MP4, MOV, WebM)
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Se sube directamente a Mux en vertical u horizontal · Máximo 500MB
                    </p>
                  </div>
                )}
              </TabsContent>

              {/* Tab 2: Pick existing video from catalog */}
              <TabsContent value="catalog" className="space-y-4 pt-3">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <IconSearch className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={catalogQuery}
                      onChange={(e) => setCatalogQuery(e.target.value)}
                      placeholder="Buscar vídeo del catálogo por título..."
                      className="pl-9"
                    />
                  </div>
                  <Select
                    value={newVideoOrientation}
                    onValueChange={(val) =>
                      setNewVideoOrientation(val as ProductVideoOrientation)
                    }
                  >
                    <SelectTrigger className="w-36">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="auto">Horizontal</SelectItem>
                      <SelectItem value="horizontal">Horizontal</SelectItem>
                      <SelectItem value="vertical">Vertical</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                  {isSearchingCatalog ? (
                    <div className="py-8 flex justify-center">
                      <IconLoader2 className="size-5 animate-spin text-muted-foreground" />
                    </div>
                  ) : catalogResults.length === 0 ? (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                      No se encontraron vídeos listos en Mux.
                    </p>
                  ) : (
                    catalogResults.map((vid) => (
                      <div
                        key={vid.id}
                        className="flex items-center gap-3 p-2 rounded-md border hover:bg-muted/50 transition-colors"
                      >
                        <div className="relative w-20 aspect-video rounded overflow-hidden bg-zinc-900 shrink-0">
                          {vid.thumbnailUrl ? (
                            <img
                              src={vid.thumbnailUrl}
                              alt={vid.title}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-zinc-500">
                              <IconVideo className="size-4" />
                            </div>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{vid.title}</p>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            {vid.status}
                            {vid.duration ? ` · ${formatVideoDuration(vid.duration)}` : ""}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => handleAttachCatalogVideo(vid)}
                        >
                          Añadir
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              </TabsContent>

              {/* Tab 3: Direct MP4/WebM URL */}
              <TabsContent value="url" className="space-y-4 pt-3">
                <div className="space-y-1.5">
                  <Label htmlFor="direct-video-url">URL directa del vídeo (MP4 / WebM) *</Label>
                  <div className="relative">
                    <IconLink className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="direct-video-url"
                      value={directVideoUrl}
                      onChange={(e) => setDirectVideoUrl(e.target.value)}
                      placeholder="https://cdn.tudominio.com/clip.mp4"
                      className="pl-9"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="direct-poster-url">URL de imagen portada (opcional)</Label>
                  <Input
                    id="direct-poster-url"
                    value={directPosterUrl}
                    onChange={(e) => setDirectPosterUrl(e.target.value)}
                    placeholder="https://..."
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="direct-video-title">Título (opcional)</Label>
                    <Input
                      id="direct-video-title"
                      value={newVideoTitle}
                      onChange={(e) => setNewVideoTitle(e.target.value)}
                      placeholder="Ej: Detalle en movimiento"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Orientación</Label>
                    <Select
                      value={newVideoOrientation}
                      onValueChange={(val) =>
                        setNewVideoOrientation(val as ProductVideoOrientation)
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="auto">Automático</SelectItem>
                        <SelectItem value="vertical">Vertical (9:16)</SelectItem>
                        <SelectItem value="horizontal">Horizontal (16:9)</SelectItem>
                        <SelectItem value="square">Cuadrado (1:1)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button type="button" onClick={handleAddDirectUrlVideo}>
                    Añadir vídeo
                  </Button>
                </div>
              </TabsContent>
            </Tabs>
          </DialogContent>
        </Dialog>
      )}

      {/* Edit Existing Video Dialog */}
      <Dialog open={Boolean(editingVideo)} onOpenChange={(open) => !open && setEditingVideoId(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Ajustes del vídeo</DialogTitle>
            <DialogDescription>
              Personaliza el encuadre (vertical u horizontal), título o imagen de portada del clip.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="edit-vid-title">Título / etiqueta (opcional)</Label>
              <Input
                id="edit-vid-title"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                placeholder="Ej: Demostración del producto"
                maxLength={120}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Orientación en el carrusel</Label>
              <Select
                value={editOrientation}
                onValueChange={(val) => setEditOrientation(val as ProductVideoOrientation)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="vertical">Vertical (9:16)</SelectItem>
                  <SelectItem value="horizontal">Horizontal (16:9)</SelectItem>
                  <SelectItem value="square">Cuadrado (1:1)</SelectItem>
                  <SelectItem value="auto">Automático</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Portada personalizada (opcional)</Label>
              <input
                ref={posterInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={handlePosterUpload}
              />
              <div className="flex items-center gap-3">
                {editPosterUrl ? (
                  <div className="relative w-16 h-16 rounded border overflow-hidden shrink-0">
                    <img
                      src={editPosterUrl}
                      alt="Portada"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setEditPosterUrl("")}
                      className="absolute top-0.5 right-0.5 bg-destructive text-white rounded-full p-0.5"
                    >
                      <IconX className="size-3" />
                    </button>
                  </div>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => posterInputRef.current?.click()}
                  disabled={isUploadingPoster}
                >
                  {isUploadingPoster ? (
                    <IconLoader2 className="mr-2 size-4 animate-spin" />
                  ) : (
                    <IconUpload className="mr-2 size-4" />
                  )}
                  {editPosterUrl ? "Cambiar portada" : "Subir portada"}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Si la dejas vacía, Mux genera automáticamente la miniatura del vídeo.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setEditingVideoId(null)}>
                Cancelar
              </Button>
              <Button type="button" onClick={handleSaveVideoEdit}>
                Guardar
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
