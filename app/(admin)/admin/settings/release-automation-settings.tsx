"use client"

import * as React from "react"
import { toast } from "sonner"
import {
  Bell,
  Film,
  Loader2,
  Mail,
  MessageSquare,
  Newspaper,
  Save,
  ShoppingBag,
  Sparkles,
  UserCheck,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  DEFAULT_RELEASE_AUTOMATION_SETTINGS,
  type ReleaseAutomationSettings,
  type ReleaseChannelConfig,
} from "@/lib/release-automation-types"

interface CategoryOption {
  id: string
  name: string
  slug: string
}

interface AdminUserOption {
  id: string
  name: string | null
  username: string | null
  email: string
}

type EntityKey = "videos" | "performers" | "products"

const ENTITY_ROWS: Array<{
  key: EntityKey
  label: string
  description: string
  hasNotifyMe: boolean
  icon: React.ComponentType<{ className?: string }>
}> = [
  {
    key: "videos",
    label: "Vídeos",
    description: "Al publicar un vídeo o cumplirse su fecha programada",
    hasNotifyMe: true,
    icon: Film,
  },
  {
    key: "performers",
    label: "Actrices",
    description: "Al desbloquear una actriz Coming Soon o crearla activa",
    hasNotifyMe: true,
    icon: UserCheck,
  },
  {
    key: "products",
    label: "Productos",
    description: "Al activar un producto nuevo en la tienda",
    hasNotifyMe: false,
    icon: ShoppingBag,
  },
]

export function ReleaseAutomationSettingsPanel() {
  const [isLoading, setIsLoading] = React.useState(true)
  const [isSaving, setIsSaving] = React.useState(false)
  const [settings, setSettings] = React.useState<ReleaseAutomationSettings>(
    DEFAULT_RELEASE_AUTOMATION_SETTINGS
  )
  const [blogCategories, setBlogCategories] = React.useState<CategoryOption[]>([])
  const [forumCategories, setForumCategories] = React.useState<CategoryOption[]>([])
  const [adminUsers, setAdminUsers] = React.useState<AdminUserOption[]>([])

  React.useEffect(() => {
    void loadData()
  }, [])

  async function loadData() {
    try {
      const res = await fetch("/api/admin/settings/release-automation")
      if (!res.ok) throw new Error("Failed to load")
      const data = await res.json()
      if (data.settings) setSettings(data.settings)
      setBlogCategories(data.blogCategories || [])
      setForumCategories(data.forumCategories || [])
      setAdminUsers(data.adminUsers || [])
    } catch {
      toast.error("No se pudo cargar la configuración de difusión")
    } finally {
      setIsLoading(false)
    }
  }

  async function handleSave() {
    setIsSaving(true)
    try {
      const res = await fetch("/api/admin/settings/release-automation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || "Error al guardar")
      }
      toast.success("Configuración de difusión automática guardada")
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Error al guardar la configuración"
      )
    } finally {
      setIsSaving(false)
    }
  }

  function updateChannel(
    entity: EntityKey,
    field: keyof ReleaseChannelConfig,
    value: boolean
  ) {
    setSettings((prev) => ({
      ...prev,
      [entity]: {
        ...prev[entity],
        [field]: value,
      },
    }))
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="size-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Master toggle & destinations */}
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="size-5" />
                Difusión automática de estrenos
              </CardTitle>
              <CardDescription className="mt-1">
                Publica automáticamente anuncios en News y el Foro y envía alertas a Notify Me y Newsletter cuando se libera contenido nuevo.
              </CardDescription>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <Label htmlFor="release-auto-master" className="text-sm font-medium">
                {settings.enabled ? "Activado" : "Desactivado"}
              </Label>
              <Switch
                id="release-auto-master"
                checked={settings.enabled}
                onCheckedChange={(checked) =>
                  setSettings((prev) => ({ ...prev, enabled: checked }))
                }
              />
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>Categoría de News</Label>
              <Select
                value={settings.newsCategoryId || "__auto__"}
                onValueChange={(v) =>
                  setSettings((prev) => ({
                    ...prev,
                    newsCategoryId: v === "__auto__" ? null : v,
                  }))
                }
                disabled={!settings.enabled}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Automática (Announcements)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__auto__">
                    Automática (Announcements)
                  </SelectItem>
                  {blogCategories.map((cat) => (
                    <SelectItem key={cat.id} value={cat.id}>
                      {cat.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Si no existe &quot;Announcements&quot;, se crea automáticamente.
              </p>
            </div>

            <div className="space-y-2">
              <Label>Categoría del Foro</Label>
              <Select
                value={settings.forumCategoryId || "__auto__"}
                onValueChange={(v) =>
                  setSettings((prev) => ({
                    ...prev,
                    forumCategoryId: v === "__auto__" ? null : v,
                  }))
                }
                disabled={!settings.enabled}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Automática (Announcements)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__auto__">
                    Automática (Announcements)
                  </SelectItem>
                  {forumCategories.map((cat) => (
                    <SelectItem key={cat.id} value={cat.id}>
                      {cat.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Categoría donde se abrirá el hilo oficial del estreno.
              </p>
            </div>

            <div className="space-y-2">
              <Label>Cuenta oficial autora</Label>
              <Select
                value={settings.authorUserId || "__auto__"}
                onValueChange={(v) =>
                  setSettings((prev) => ({
                    ...prev,
                    authorUserId: v === "__auto__" ? null : v,
                  }))
                }
                disabled={!settings.enabled}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Admin principal automático" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__auto__">
                    Admin principal automático
                  </SelectItem>
                  {adminUsers.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.username || u.name || u.email}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Autor que aparecerá en los anuncios automáticos.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between border-t pt-4">
            <div className="space-y-0.5">
              <Label htmlFor="pin-forum-announcement">
                Fijar temas automáticos en el foro
              </Label>
              <p className="text-xs text-muted-foreground">
                Marca los hilos recién creados como fijados (Pinned) en su categoría del foro.
              </p>
            </div>
            <Switch
              id="pin-forum-announcement"
              checked={settings.pinForumAnnouncement}
              disabled={!settings.enabled}
              onCheckedChange={(checked) =>
                setSettings((prev) => ({ ...prev, pinForumAnnouncement: checked }))
              }
            />
          </div>
        </CardContent>
      </Card>

      {/* Channel matrix per release type */}
      <Card>
        <CardHeader>
          <CardTitle>Canales por tipo de lanzamiento</CardTitle>
          <CardDescription>
            Elige qué canales se disparan automáticamente para cada tipo de contenido. Cada lanzamiento se difunde una única vez para evitar duplicados o spam.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="divide-y">
            {ENTITY_ROWS.map((row) => {
              const Icon = row.icon
              const channel = settings[row.key]
              const rowDisabled = !settings.enabled || !channel.enabled

              return (
                <div key={row.key} className="py-5 first:pt-0 last:pb-0 space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <Icon className="size-5 mt-0.5 text-muted-foreground shrink-0" />
                      <div>
                        <p className="font-semibold text-sm text-foreground">
                          {row.label}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {row.description}
                        </p>
                      </div>
                    </div>
                    <Switch
                      checked={channel.enabled}
                      disabled={!settings.enabled}
                      onCheckedChange={(checked) =>
                        updateChannel(row.key, "enabled", checked)
                      }
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pl-0 sm:pl-8">
                    <div className="flex items-center justify-between gap-2 rounded-md border px-3 py-2.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <Newspaper className="size-4 text-muted-foreground shrink-0" />
                        <span className="text-xs font-medium truncate">
                          News (Announcements)
                        </span>
                      </div>
                      <Switch
                        checked={channel.publishNews}
                        disabled={rowDisabled}
                        onCheckedChange={(checked) =>
                          updateChannel(row.key, "publishNews", checked)
                        }
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-md border px-3 py-2.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <MessageSquare className="size-4 text-muted-foreground shrink-0" />
                        <span className="text-xs font-medium truncate">
                          Hilo en el Foro
                        </span>
                      </div>
                      <Switch
                        checked={channel.publishForum}
                        disabled={rowDisabled}
                        onCheckedChange={(checked) =>
                          updateChannel(row.key, "publishForum", checked)
                        }
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-md border px-3 py-2.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <Bell className="size-4 text-muted-foreground shrink-0" />
                        <span className="text-xs font-medium truncate">
                          {row.hasNotifyMe ? "Emails Notify Me" : "Notify Me (N/A)"}
                        </span>
                      </div>
                      <Switch
                        checked={row.hasNotifyMe ? channel.notifySubscribers : false}
                        disabled={rowDisabled || !row.hasNotifyMe}
                        onCheckedChange={(checked) =>
                          updateChannel(row.key, "notifySubscribers", checked)
                        }
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-md border px-3 py-2.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <Mail className="size-4 text-muted-foreground shrink-0" />
                        <span className="text-xs font-medium truncate">
                          Newsletter y Miembros
                        </span>
                      </div>
                      <Switch
                        checked={channel.notifyNewsletter}
                        disabled={rowDisabled}
                        onCheckedChange={(checked) =>
                          updateChannel(row.key, "notifyNewsletter", checked)
                        }
                      />
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button onClick={handleSave} disabled={isSaving}>
          {isSaving ? (
            <Loader2 className="mr-2 size-4 animate-spin" />
          ) : (
            <Save className="mr-2 size-4" />
          )}
          Guardar Configuración
        </Button>
      </div>
    </div>
  )
}
