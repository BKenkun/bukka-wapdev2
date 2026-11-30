"use client"

import * as React from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  COMMUNITY_ROLE_OPTIONS,
  RELATIONSHIP_STATUS_OPTIONS,
  TENURE_TIERS,
  resolveUserBadges,
} from "@/lib/user-badges"
import { UserBadgeStrip } from "@/components/user-badge-strip"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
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
import { toast } from "sonner"
import {
  IconLoader2,
  IconMessage,
  IconPhoto,
  IconPlus,
  IconSend,
  IconTrash,
  IconUserPlus,
  IconUserStar,
  IconVideo,
  IconCornerDownRight,
} from "@tabler/icons-react"

interface CommunityProfile {
  id: string
  name: string | null
  username: string | null
  bio: string | null
  isVerified: boolean
  isFounder: boolean
  relationshipStatus: string | null
  communityRole: string | null
  tenureBonusMonths: number
  subscriptionPlanId: string | null
  SubscriptionPlan: { id: string; name: string; slug: string } | null
  createdAt: string
  _count: {
    Comment: number
    PhotoComment: number
    ForumPost: number
    ForumReply: number
  }
}

interface PlanOption {
  id: string
  name: string
  slug: string
  level: number
}

interface PerformerOption {
  id: string
  name: string
  slug: string
  profileImage: string | null
  verified: boolean
  _count: { PerformerPhoto: number }
}

interface VideoOption {
  id: string
  slug: string
  title: string
  thumbnailUrl: string | null
  status: string
  _count: { comments: number }
}

interface PhotoOption {
  id: string
  imageUrl: string
  caption: string | null
  _count: { comments: number }
}

interface TargetComment {
  id: string
  content: string
  createdAt: string
  author: {
    id: string
    name: string | null
    image: string | null
    isPerformer: boolean
    isVirtualProfile: boolean
  }
  replies?: {
    id: string
    content: string
    createdAt: string
    author: {
      id: string
      name: string | null
      isPerformer: boolean
      isVirtualProfile: boolean
    }
  }[]
}

interface ForumCategoryOption {
  id: string
  name: string
  slug: string
}

interface ForumPostOption {
  id: string
  title: string
  replyCount: number
  createdAt: string
  ForumCategory: { id: string; name: string; slug: string }
  user: { name: string | null; isPerformer: boolean }
}

interface RecentCommentRow {
  id: string
  targetType: "video" | "photo"
  content: string
  createdAt: string
  author: {
    id: string
    name: string | null
    image: string | null
    isPerformer: boolean
    isVirtualProfile: boolean
  }
  targetLabel: string
  targetUrl: string
}

export default function AdminCommunityProfilesPage() {
  const [loading, setLoading] = React.useState(true)
  const [profiles, setProfiles] = React.useState<CommunityProfile[]>([])
  const [plans, setPlans] = React.useState<PlanOption[]>([])
  const [performers, setPerformers] = React.useState<PerformerOption[]>([])
  const [recentComments, setRecentComments] = React.useState<RecentCommentRow[]>([])

  // Composer State
  const [identityType, setIdentityType] = React.useState<"performer" | "profile">(
    "performer"
  )
  const [performerSearch, setPerformerSearch] = React.useState("")
  const [selectedPerformerId, setSelectedPerformerId] = React.useState("")
  const [selectedProfileId, setSelectedProfileId] = React.useState("")

  const [targetType, setTargetType] = React.useState<
    "video" | "photo" | "forum_reply" | "forum_post"
  >("video")

  // Target: Video
  const [videoQuery, setVideoQuery] = React.useState("")
  const [videoResults, setVideoResults] = React.useState<VideoOption[]>([])
  const [selectedVideoId, setSelectedVideoId] = React.useState("")
  const [videoComments, setVideoComments] = React.useState<TargetComment[]>([])
  const [replyParentId, setReplyParentId] = React.useState<string | null>(null)

  // Target: Photo
  const [photoPerformerId, setPhotoPerformerId] = React.useState("")
  const [photos, setPhotos] = React.useState<PhotoOption[]>([])
  const [selectedPhotoId, setSelectedPhotoId] = React.useState("")
  const [photoComments, setPhotoComments] = React.useState<TargetComment[]>([])

  // Target: Forum
  const [forumCategories, setForumCategories] = React.useState<
    ForumCategoryOption[]
  >([])
  const [forumPosts, setForumPosts] = React.useState<ForumPostOption[]>([])
  const [selectedForumPostId, setSelectedForumPostId] = React.useState("")
  const [selectedForumCategoryId, setSelectedForumCategoryId] = React.useState("")
  const [forumTitle, setForumTitle] = React.useState("")

  const [messageContent, setMessageContent] = React.useState("")
  const [customDate, setCustomDate] = React.useState("")
  const [publishing, setPublishing] = React.useState(false)

  // Create / Edit Profile Dialog
  const [profileModalOpen, setProfileModalOpen] = React.useState(false)
  const [editingProfileId, setEditingProfileId] = React.useState<string | null>(
    null
  )
  const [profileForm, setProfileForm] = React.useState({
    name: "",
    username: "",
    bio: "",
    subscriptionPlanId: "none",
    isFounder: false,
    isVerified: false,
    relationshipStatus: "none",
    communityRole: "none",
    tenureBonusMonths: "0",
  })
  const [savingProfile, setSavingProfile] = React.useState(false)

  const loadBaseData = React.useCallback(async () => {
    setLoading(true)
    try {
      const [baseRes, recentRes, forumRes] = await Promise.all([
        fetch("/api/admin/community-profiles").then((r) => r.json()),
        fetch("/api/admin/editorial-comments?mode=recent").then((r) => r.json()),
        fetch("/api/admin/editorial-comments?mode=forum").then((r) => r.json()),
      ])

      if (baseRes?.profiles) setProfiles(baseRes.profiles)
      if (baseRes?.plans) setPlans(baseRes.plans)
      if (baseRes?.performers) setPerformers(baseRes.performers)
      if (recentRes?.recent) setRecentComments(recentRes.recent)
      if (forumRes?.categories) setForumCategories(forumRes.categories)
      if (forumRes?.posts) setForumPosts(forumRes.posts)
    } catch {
      toast.error("Error al cargar datos de comunidad")
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    loadBaseData()
  }, [loadBaseData])

  // Search videos
  React.useEffect(() => {
    const t = setTimeout(async () => {
      if (targetType !== "video") return
      const res = await fetch(
        `/api/admin/editorial-comments?mode=videos&q=${encodeURIComponent(
          videoQuery
        )}`
      )
      const json = await res.json().catch(() => null)
      if (json?.videos) setVideoResults(json.videos)
    }, 200)
    return () => clearTimeout(t)
  }, [videoQuery, targetType])

  // Load selected video's comments
  React.useEffect(() => {
    if (!selectedVideoId || targetType !== "video") {
      setVideoComments([])
      return
    }
    fetch(
      `/api/admin/editorial-comments?mode=video-comments&videoId=${encodeURIComponent(
        selectedVideoId
      )}`
    )
      .then((r) => r.json())
      .then((json) => setVideoComments(json?.comments || []))
      .catch(() => setVideoComments([]))
  }, [selectedVideoId, targetType])

  // Load selected performer's photos
  React.useEffect(() => {
    if (!photoPerformerId || targetType !== "photo") {
      setPhotos([])
      setSelectedPhotoId("")
      return
    }
    fetch(
      `/api/admin/editorial-comments?mode=performer-photos&performerId=${encodeURIComponent(
        photoPerformerId
      )}`
    )
      .then((r) => r.json())
      .then((json) => {
        const list: PhotoOption[] = json?.photos || []
        setPhotos(list)
        setSelectedPhotoId(list[0]?.id || "")
      })
      .catch(() => setPhotos([]))
  }, [photoPerformerId, targetType])

  // Load selected photo's comments
  React.useEffect(() => {
    if (!selectedPhotoId || targetType !== "photo") {
      setPhotoComments([])
      return
    }
    fetch(
      `/api/admin/editorial-comments?mode=photo-comments&photoId=${encodeURIComponent(
        selectedPhotoId
      )}`
    )
      .then((r) => r.json())
      .then((json) => setPhotoComments(json?.comments || []))
      .catch(() => setPhotoComments([]))
  }, [selectedPhotoId, targetType])

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault()
    if (identityType === "performer" && !selectedPerformerId) {
      toast.error("Selecciona una actriz con la que comentar")
      return
    }
    if (identityType === "profile" && !selectedProfileId) {
      toast.error("Selecciona un perfil de comunidad")
      return
    }
    if (targetType === "video" && !selectedVideoId) {
      toast.error("Selecciona un vídeo")
      return
    }
    if (targetType === "photo" && !selectedPhotoId) {
      toast.error("Selecciona una foto de la galería")
      return
    }
    if (targetType === "forum_reply" && !selectedForumPostId) {
      toast.error("Selecciona un tema del foro")
      return
    }
    if (
      targetType === "forum_post" &&
      (!selectedForumCategoryId || !forumTitle.trim())
    ) {
      toast.error("Elige categoría y título del tema")
      return
    }
    if (!messageContent.trim()) {
      toast.error("Escribe un mensaje")
      return
    }

    setPublishing(true)
    try {
      const res = await fetch("/api/admin/editorial-comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identityType,
          performerId:
            identityType === "performer" ? selectedPerformerId : undefined,
          profileId:
            identityType === "profile" ? selectedProfileId : undefined,
          targetType,
          videoId: targetType === "video" ? selectedVideoId : undefined,
          parentId:
            targetType === "video" && replyParentId ? replyParentId : null,
          photoId: targetType === "photo" ? selectedPhotoId : undefined,
          forumPostId:
            targetType === "forum_reply" ? selectedForumPostId : undefined,
          forumCategoryId:
            targetType === "forum_post" ? selectedForumCategoryId : undefined,
          title: targetType === "forum_post" ? forumTitle.trim() : undefined,
          content: messageContent.trim(),
          createdAt: customDate ? new Date(customDate).toISOString() : null,
        }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || "Error al publicar")

      toast.success("Publicado correctamente")
      setMessageContent("")
      setReplyParentId(null)
      setForumTitle("")

      if (targetType === "video" && selectedVideoId) {
        const refreshed = await fetch(
          `/api/admin/editorial-comments?mode=video-comments&videoId=${encodeURIComponent(
            selectedVideoId
          )}`
        ).then((r) => r.json())
        setVideoComments(refreshed?.comments || [])
      } else if (targetType === "photo" && selectedPhotoId) {
        const refreshed = await fetch(
          `/api/admin/editorial-comments?mode=photo-comments&photoId=${encodeURIComponent(
            selectedPhotoId
          )}`
        ).then((r) => r.json())
        setPhotoComments(refreshed?.comments || [])
      }
      loadBaseData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al publicar")
    } finally {
      setPublishing(false)
    }
  }

  function openNewProfileModal() {
    setEditingProfileId(null)
    setProfileForm({
      name: "",
      username: "",
      bio: "",
      subscriptionPlanId: "none",
      isFounder: false,
      isVerified: false,
      relationshipStatus: "none",
      communityRole: "none",
      tenureBonusMonths: "0",
    })
    setProfileModalOpen(true)
  }

  function openEditProfileModal(p: CommunityProfile) {
    setEditingProfileId(p.id)
    setProfileForm({
      name: p.name || "",
      username: p.username || "",
      bio: p.bio || "",
      subscriptionPlanId: p.subscriptionPlanId || "none",
      isFounder: p.isFounder,
      isVerified: p.isVerified,
      relationshipStatus: p.relationshipStatus || "none",
      communityRole: p.communityRole || "none",
      tenureBonusMonths: String(p.tenureBonusMonths ?? 0),
    })
    setProfileModalOpen(true)
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault()
    if (!profileForm.name.trim()) {
      toast.error("El nombre es obligatorio")
      return
    }
    setSavingProfile(true)
    try {
      const payload = {
        name: profileForm.name.trim(),
        username: profileForm.username.trim() || null,
        bio: profileForm.bio.trim() || null,
        subscriptionPlanId:
          profileForm.subscriptionPlanId === "none"
            ? null
            : profileForm.subscriptionPlanId,
        isFounder: profileForm.isFounder,
        isVerified: profileForm.isVerified,
        relationshipStatus:
          profileForm.relationshipStatus === "none"
            ? null
            : profileForm.relationshipStatus,
        communityRole:
          profileForm.communityRole === "none"
            ? null
            : profileForm.communityRole,
        tenureBonusMonths: Number(profileForm.tenureBonusMonths) || 0,
      }

      const url = editingProfileId
        ? `/api/admin/community-profiles/${editingProfileId}`
        : "/api/admin/community-profiles"
      const method = editingProfileId ? "PATCH" : "POST"

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(json?.error || "Error al guardar perfil")

      toast.success(editingProfileId ? "Perfil actualizado" : "Perfil creado")
      setProfileModalOpen(false)
      loadBaseData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al guardar")
    } finally {
      setSavingProfile(false)
    }
  }

  async function handleDeleteProfile(id: string) {
    if (
      !confirm(
        "¿Eliminar este perfil de comunidad? También se borrarán sus comentarios."
      )
    ) {
      return
    }
    const res = await fetch(`/api/admin/community-profiles/${id}`, {
      method: "DELETE",
    })
    if (res.ok) {
      toast.success("Perfil eliminado")
      loadBaseData()
    } else {
      toast.error("No se pudo eliminar")
    }
  }

  async function handleDeleteComment(id: string, type: "video" | "photo") {
    if (!confirm("¿Eliminar este comentario?")) return
    const res = await fetch(
      `/api/admin/editorial-comments?id=${encodeURIComponent(
        id
      )}&targetType=${type}`,
      { method: "DELETE" }
    )
    if (res.ok) {
      toast.success("Comentario eliminado")
      loadBaseData()
    }
  }

  const filteredPerformers = performers.filter((p) =>
    p.name.toLowerCase().includes(performerSearch.trim().toLowerCase())
  )

  return (
    <div className="flex flex-col gap-6 px-4 lg:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">
            Perfiles de Comunidad y Comentarios
          </h1>
          <p className="text-muted-foreground text-sm">
            Publica en vídeos, fotos de galerías y foro usando perfiles de comunidad
            o en nombre de cualquier actriz (100% aislado de su portal{" "}
            <code>/creadoras</code>).
          </p>
        </div>
        <Button onClick={openNewProfileModal}>
          <IconUserPlus className="mr-2 size-4" />
          Nuevo perfil de comunidad
        </Button>
      </div>

      <Tabs defaultValue="composer" className="space-y-4">
        <TabsList>
          <TabsTrigger value="composer">Publicar comentario</TabsTrigger>
          <TabsTrigger value="profiles">
            Perfiles de comunidad ({profiles.length})
          </TabsTrigger>
          <TabsTrigger value="history">
            Últimos comentarios ({recentComments.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="composer" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Identity & Target Form */}
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle className="text-base">Redactor editorial</CardTitle>
                <CardDescription>
                  Elige quién publica y en qué vídeo, foto o hilo del foro aparece.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handlePublish} className="space-y-5">
                  {/* Step 1: Identity */}
                  <div className="space-y-2">
                    <label className="text-sm font-medium">1. Publicar como</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setIdentityType("performer")}
                        className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-md border text-sm font-medium transition-colors ${
                          identityType === "performer"
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-background hover:bg-muted"
                        }`}
                      >
                        <IconUserStar className="size-4" />
                        Actriz del catálogo
                      </button>
                      <button
                        type="button"
                        onClick={() => setIdentityType("profile")}
                        className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-md border text-sm font-medium transition-colors ${
                          identityType === "profile"
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-background hover:bg-muted"
                        }`}
                      >
                        <IconUserPlus className="size-4" />
                        Perfil de comunidad
                      </button>
                    </div>

                    {identityType === "performer" ? (
                      <div className="space-y-2 pt-1">
                        <Input
                          value={performerSearch}
                          onChange={(e) => setPerformerSearch(e.target.value)}
                          placeholder="Buscar actriz..."
                        />
                        <Select
                          value={selectedPerformerId}
                          onValueChange={setSelectedPerformerId}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Selecciona la actriz que firma el comentario" />
                          </SelectTrigger>
                          <SelectContent>
                            {filteredPerformers.map((p) => (
                              <SelectItem key={p.id} value={p.id}>
                                {p.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ) : (
                      <div className="space-y-2 pt-1">
                        {profiles.length === 0 ? (
                          <div className="rounded border p-3 text-xs text-muted-foreground flex items-center justify-between">
                            <span>Aún no has creado perfiles de comunidad.</span>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={openNewProfileModal}
                            >
                              Crear uno
                            </Button>
                          </div>
                        ) : (
                          <Select
                            value={selectedProfileId}
                            onValueChange={setSelectedProfileId}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Selecciona un perfil de comunidad" />
                            </SelectTrigger>
                            <SelectContent>
                              {profiles.map((p) => (
                                <SelectItem key={p.id} value={p.id}>
                                  {p.name}
                                  {p.SubscriptionPlan
                                    ? ` · ${p.SubscriptionPlan.name}`
                                    : ""}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Step 2: Target */}
                  <div className="space-y-2">
                    <label className="text-sm font-medium">2. Destino</label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(
                        [
                          { id: "video", label: "Vídeo", icon: IconVideo },
                          { id: "photo", label: "Foto galería", icon: IconPhoto },
                          {
                            id: "forum_reply",
                            label: "Resp. Foro",
                            icon: IconMessage,
                          },
                          {
                            id: "forum_post",
                            label: "Nuevo tema",
                            icon: IconPlus,
                          },
                        ] as const
                      ).map((item) => {
                        const Icon = item.icon
                        const active = targetType === item.id
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setTargetType(item.id)}
                            className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-md border text-xs font-medium transition-colors ${
                              active
                                ? "bg-primary text-primary-foreground border-primary"
                                : "bg-background hover:bg-muted"
                            }`}
                          >
                            <Icon className="size-3.5" />
                            {item.label}
                          </button>
                        )
                      })}
                    </div>

                    {targetType === "video" && (
                      <div className="space-y-2 pt-1">
                        <Input
                          value={videoQuery}
                          onChange={(e) => setVideoQuery(e.target.value)}
                          placeholder="Buscar vídeo por título..."
                        />
                        <Select
                          value={selectedVideoId}
                          onValueChange={(v) => {
                            setSelectedVideoId(v)
                            setReplyParentId(null)
                          }}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Selecciona un vídeo" />
                          </SelectTrigger>
                          <SelectContent>
                            {videoResults.map((v) => (
                              <SelectItem key={v.id} value={v.id}>
                                {v.title} ({v._count.comments} com.)
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {replyParentId && (
                          <div className="flex items-center justify-between rounded bg-muted px-3 py-1.5 text-xs">
                            <span className="flex items-center gap-1.5">
                              <IconCornerDownRight className="size-3.5" />
                              Respondiendo al comentario seleccionado
                            </span>
                            <button
                              type="button"
                              onClick={() => setReplyParentId(null)}
                              className="text-muted-foreground hover:text-foreground underline"
                            >
                              Cancelar respuesta
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {targetType === "photo" && (
                      <div className="space-y-3 pt-1">
                        <Select
                          value={photoPerformerId}
                          onValueChange={setPhotoPerformerId}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="1. Elige la actriz de la galería" />
                          </SelectTrigger>
                          <SelectContent>
                            {performers
                              .filter((p) => p._count.PerformerPhoto > 0)
                              .map((p) => (
                                <SelectItem key={p.id} value={p.id}>
                                  {p.name} ({p._count.PerformerPhoto} fotos)
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>

                        {photos.length > 0 && (
                          <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-48 overflow-y-auto p-1">
                            {photos.map((ph) => {
                              const selected = ph.id === selectedPhotoId
                              return (
                                <button
                                  key={ph.id}
                                  type="button"
                                  onClick={() => setSelectedPhotoId(ph.id)}
                                  className={`relative aspect-[3/4] rounded overflow-hidden border-2 transition-all ${
                                    selected
                                      ? "border-primary ring-2 ring-primary/40"
                                      : "border-transparent opacity-75 hover:opacity-100"
                                  }`}
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={ph.imageUrl}
                                    alt={ph.caption || "Foto"}
                                    className="w-full h-full object-cover"
                                  />
                                  {ph._count.comments > 0 && (
                                    <span className="absolute bottom-1 right-1 px-1 rounded bg-black/80 text-white text-[10px]">
                                      {ph._count.comments}
                                    </span>
                                  )}
                                </button>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {targetType === "forum_reply" && (
                      <div className="pt-1">
                        <Select
                          value={selectedForumPostId}
                          onValueChange={setSelectedForumPostId}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Selecciona un tema del foro" />
                          </SelectTrigger>
                          <SelectContent>
                            {forumPosts.map((fp) => (
                              <SelectItem key={fp.id} value={fp.id}>
                                [{fp.ForumCategory.name}] {fp.title} (
                                {fp.replyCount} resp.)
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}

                    {targetType === "forum_post" && (
                      <div className="space-y-2 pt-1">
                        <Select
                          value={selectedForumCategoryId}
                          onValueChange={setSelectedForumCategoryId}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Categoría del foro" />
                          </SelectTrigger>
                          <SelectContent>
                            {forumCategories.map((fc) => (
                              <SelectItem key={fc.id} value={fc.id}>
                                {fc.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Input
                          value={forumTitle}
                          onChange={(e) => setForumTitle(e.target.value)}
                          placeholder="Título del nuevo tema"
                          maxLength={180}
                        />
                      </div>
                    )}
                  </div>

                  {/* Step 3: Content + Optional Backdate */}
                  <div className="space-y-2">
                    <label className="text-sm font-medium">3. Mensaje</label>
                    <Textarea
                      rows={4}
                      value={messageContent}
                      onChange={(e) => setMessageContent(e.target.value)}
                      placeholder="Escribe el comentario o publicación..."
                      maxLength={4000}
                      required
                    />
                  </div>

                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div className="space-y-1">
                      <label className="text-xs text-muted-foreground">
                        Fecha personalizada (opcional, vacío = ahora)
                      </label>
                      <Input
                        type="datetime-local"
                        value={customDate}
                        onChange={(e) => setCustomDate(e.target.value)}
                        className="w-[220px] h-8 text-xs"
                      />
                    </div>

                    <Button type="submit" disabled={publishing}>
                      {publishing ? (
                        <IconLoader2 className="mr-2 size-4 animate-spin" />
                      ) : (
                        <IconSend className="mr-2 size-4" />
                      )}
                      Publicar ahora
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            {/* Right: Context thread preview */}
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="text-base">
                  Comentarios existentes en el destino
                </CardTitle>
                <CardDescription>
                  Puedes leer los comentarios reales de fans y pulsar &laquo;Responder&raquo;.
                </CardDescription>
              </CardHeader>
              <CardContent className="max-h-[540px] overflow-y-auto space-y-3">
                {targetType === "video" ? (
                  !selectedVideoId ? (
                    <p className="text-xs text-muted-foreground">
                      Elige un vídeo para ver sus comentarios actuales.
                    </p>
                  ) : videoComments.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Este vídeo todavía no tiene comentarios.
                    </p>
                  ) : (
                    videoComments.map((c) => (
                      <div
                        key={c.id}
                        className={`rounded-md border p-3 space-y-2 ${
                          replyParentId === c.id ? "border-primary bg-primary/5" : ""
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold">
                              {c.author.name || "Usuario"}
                            </span>
                            {c.author.isPerformer && (
                              <Badge variant="default" className="text-[10px] py-0">
                                Actriz
                              </Badge>
                            )}
                            {c.author.isVirtualProfile && !c.author.isPerformer && (
                              <Badge variant="secondary" className="text-[10px] py-0">
                                Comunidad
                              </Badge>
                            )}
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-6 text-xs px-2"
                            onClick={() => setReplyParentId(c.id)}
                          >
                            Responder
                          </Button>
                        </div>
                        <p className="text-xs text-muted-foreground">{c.content}</p>
                        {c.replies && c.replies.length > 0 && (
                          <div className="pl-3 border-l space-y-1.5 mt-2">
                            {c.replies.map((r) => (
                              <div key={r.id} className="text-xs">
                                <span className="font-medium">
                                  {r.author.name || "Usuario"}:
                                </span>{" "}
                                <span className="text-muted-foreground">
                                  {r.content}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))
                  )
                ) : targetType === "photo" ? (
                  !selectedPhotoId ? (
                    <p className="text-xs text-muted-foreground">
                      Elige una foto para ver sus comentarios actuales.
                    </p>
                  ) : photoComments.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Esta foto todavía no tiene comentarios.
                    </p>
                  ) : (
                    photoComments.map((c) => (
                      <div key={c.id} className="rounded-md border p-3 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold">
                            {c.author.name || "Usuario"}
                          </span>
                          {c.author.isPerformer && (
                            <Badge variant="default" className="text-[10px] py-0">
                              Actriz
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">{c.content}</p>
                      </div>
                    ))
                  )
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Los mensajes publicados en el foro aparecerán al instante en el
                    hilo seleccionado.
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="profiles">
          {loading ? (
            <div className="py-12 flex justify-center">
              <IconLoader2 className="size-7 animate-spin" />
            </div>
          ) : profiles.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center space-y-3">
                <p className="text-sm text-muted-foreground">
                  No hay perfiles de comunidad creados todavía.
                </p>
                <Button onClick={openNewProfileModal}>
                  <IconPlus className="mr-2 size-4" />
                  Crear primer perfil
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {profiles.map((p) => {
                const totalPosts =
                  p._count.Comment +
                  p._count.PhotoComment +
                  p._count.ForumPost +
                  p._count.ForumReply
                const resolvedBadges = resolveUserBadges({
                  isFounder: p.isFounder,
                  relationshipStatus: p.relationshipStatus,
                  communityRole: p.communityRole,
                  tenureBonusMonths: p.tenureBonusMonths,
                  subscriptionPlan: p.SubscriptionPlan
                    ? {
                        slug: p.SubscriptionPlan.slug,
                        name: p.SubscriptionPlan.name,
                      }
                    : null,
                })
                return (
                  <Card key={p.id}>
                    <CardContent className="p-4 flex flex-col gap-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-semibold text-sm truncate">
                              {p.name}
                            </p>
                            {p.username && (
                              <p className="text-xs text-muted-foreground truncate">
                                @{p.username}
                              </p>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <UserBadgeStrip
                              badges={resolvedBadges}
                              size="xs"
                              interactive={false}
                            />
                            {p.SubscriptionPlan && (
                              <Badge variant="secondary" className="text-[10px]">
                                {p.SubscriptionPlan.name}
                              </Badge>
                            )}
                          </div>
                        </div>

                        <div className="flex gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openEditProfileModal(p)}
                          >
                            Editar
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => handleDeleteProfile(p.id)}
                          >
                            <IconTrash className="size-4 text-rose-500" />
                          </Button>
                        </div>
                      </div>

                      {p.bio && (
                        <p className="text-xs text-muted-foreground line-clamp-2">
                          {p.bio}
                        </p>
                      )}

                      <div className="text-[11px] text-muted-foreground pt-2 border-t flex justify-between">
                        <span>{totalPosts} publicaciones totales</span>
                        <span>
                          {p._count.Comment} vídeo · {p._count.PhotoComment} foto ·{" "}
                          {p._count.ForumPost + p._count.ForumReply} foro
                        </span>
                      </div>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="history">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Comentarios recientes en vídeos y fotos
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {recentComments.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Sin comentarios recientes.
                </p>
              ) : (
                recentComments.map((c) => (
                  <div
                    key={`${c.targetType}-${c.id}`}
                    className="flex items-start justify-between gap-4 border rounded-md p-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold">
                          {c.author.name || "Usuario"}
                        </span>
                        {c.author.isPerformer && (
                          <Badge variant="default" className="text-[10px]">
                            Actriz
                          </Badge>
                        )}
                        {c.author.isVirtualProfile && !c.author.isPerformer && (
                          <Badge variant="secondary" className="text-[10px]">
                            Comunidad
                          </Badge>
                        )}
                        <Link
                          href={c.targetUrl}
                          target="_blank"
                          className="text-xs text-sky-500 hover:underline truncate"
                        >
                          {c.targetLabel}
                        </Link>
                        <span className="text-xs text-muted-foreground">
                          {new Date(c.createdAt).toLocaleString("es-ES")}
                        </span>
                      </div>
                      <p className="text-sm text-muted-foreground">{c.content}</p>
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => handleDeleteComment(c.id, c.targetType)}
                    >
                      <IconTrash className="size-4 text-rose-500" />
                    </Button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Create / Edit Community Profile Dialog */}
      <Dialog open={profileModalOpen} onOpenChange={setProfileModalOpen}>
        <DialogContent className="max-w-md text-foreground">
          <DialogHeader>
            <DialogTitle>
              {editingProfileId
                ? "Editar perfil de comunidad"
                : "Nuevo perfil de comunidad"}
            </DialogTitle>
            <DialogDescription>
              Perfil editorial bloqueado (no puede iniciar sesión en la web pública).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Nombre visible *</label>
              <Input
                value={profileForm.name}
                onChange={(e) =>
                  setProfileForm({ ...profileForm, name: e.target.value })
                }
                placeholder="Ej: Carlos VIP"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">@usuario (opcional)</label>
                <Input
                  value={profileForm.username}
                  onChange={(e) =>
                    setProfileForm({ ...profileForm, username: e.target.value })
                  }
                  placeholder="carlos_vip"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Badge / Plan visual</label>
                <Select
                  value={profileForm.subscriptionPlanId}
                  onValueChange={(v) =>
                    setProfileForm({ ...profileForm, subscriptionPlanId: v })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Ninguno" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sin plan</SelectItem>
                    {plans.map((pl) => (
                      <SelectItem key={pl.id} value={pl.id}>
                        {pl.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Estado sentimental</label>
                <Select
                  value={profileForm.relationshipStatus}
                  onValueChange={(v) =>
                    setProfileForm({ ...profileForm, relationshipStatus: v })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Ninguno" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Ninguno</SelectItem>
                    {RELATIONSHIP_STATUS_OPTIONS.map((opt) => (
                      <SelectItem key={opt.key} value={opt.key}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Rol Bukkakery</label>
                <Select
                  value={profileForm.communityRole}
                  onValueChange={(v) =>
                    setProfileForm({ ...profileForm, communityRole: v })
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Ninguno" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Ninguno</SelectItem>
                    {COMMUNITY_ROLE_OPTIONS.map((opt) => (
                      <SelectItem key={opt.key} value={opt.key}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium">
                Antigüedad simulada (badge de lealtad)
              </label>
              <Select
                value={profileForm.tenureBonusMonths}
                onValueChange={(v) =>
                  setProfileForm({ ...profileForm, tenureBonusMonths: v })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sin antigüedad (0 meses)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">Sin antigüedad (0 meses)</SelectItem>
                  {TENURE_TIERS.map((tier) => (
                    <SelectItem key={tier.kind} value={String(tier.minMonths)}>
                      {tier.label} ({tier.minMonths}+ meses)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium">Bio corta (opcional)</label>
              <Textarea
                rows={2}
                value={profileForm.bio}
                onChange={(e) =>
                  setProfileForm({ ...profileForm, bio: e.target.value })
                }
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Switch
                  checked={profileForm.isFounder}
                  onCheckedChange={(v) =>
                    setProfileForm({ ...profileForm, isFounder: v })
                  }
                />
                <span className="text-sm">Badge Founder</span>
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  checked={profileForm.isVerified}
                  onCheckedChange={(v) =>
                    setProfileForm({ ...profileForm, isVerified: v })
                  }
                />
                <span className="text-sm">Verificado</span>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setProfileModalOpen(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={savingProfile}>
                {savingProfile && (
                  <IconLoader2 className="mr-2 size-4 animate-spin" />
                )}
                {editingProfileId ? "Guardar cambios" : "Crear perfil"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
