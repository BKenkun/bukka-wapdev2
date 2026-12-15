"use client"

import * as React from "react"
import { toast } from "sonner"
import {
  IconEdit,
  IconLanguage,
  IconRefresh,
  IconSearch,
  IconSparkles,
  IconTrash,
  IconAlertTriangle,
  IconCheck,
  IconLock,
  IconMenu2,
} from "@tabler/icons-react"
import { NavigationTranslationsTab } from "@/components/admin/navigation-translations-tab"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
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
import { Skeleton } from "@/components/ui/skeleton"
import { LOCALE_META, SUPPORTED_LOCALES, type AppLocale } from "@/lib/i18n/config"
import { TRANSLATABLE_ENTITY_TYPES, type TranslatableEntityType } from "@/lib/i18n/content-types"

interface ProviderStatus {
  configured: boolean
  activeProvider: "ollama" | "gemini" | "openai-compatible" | null
  model: string | null
  availableProviders: Array<"ollama" | "gemini" | "openai-compatible">
}

interface TranslationRow {
  id: string
  entityType: TranslatableEntityType
  entityId: string
  field: string
  sourceLocale: string
  targetLocale: AppLocale
  translatedText: string
  provider: string
  model: string | null
  isManualOverride: boolean
  updatedAt: string
}

interface AdminTranslationsPayload {
  provider: ProviderStatus
  supportedLocales: AppLocale[]
  stats: {
    totalCount: number
    filteredCount: number
    manualCount: number
    byLocale: Record<string, number>
    byEntity: Record<string, number>
  }
  translations: TranslationRow[]
}

interface CatalogItem {
  id: string
  label: string
  secondary: string
  translatedLocales?: AppLocale[]
  manualLocales?: AppLocale[]
  localeFieldCounts?: Record<string, number>
}

interface PretranslateResult {
  entityId: string
  targetLocale: AppLocale
  status: "ok" | "not_found" | "error"
  fromCache?: boolean
  error?: string
}

const ENTITY_LABELS: Record<TranslatableEntityType, string> = {
  VIDEO: "Vídeo",
  PERFORMER: "Actriz",
  BLOG_POST: "Noticia",
  PRODUCT: "Producto",
  PAGE: "Página",
  VIDEO_CATEGORY: "Cat. Vídeo",
  SHOP_CATEGORY: "Cat. Tienda",
  BLOG_CATEGORY: "Cat. Noticias",
  FORUM_CATEGORY: "Cat. Foro",
  MENU: "Menú (Título)",
  MENU_ITEM: "Enlace Menú",
  MEGAMENU: "Megamenú",
  MEGAMENU_LINK: "Enlace Megamenú",
  FOOTER_SETTINGS: "Textos Footer",
  HOME_SECTION: "Sección Home",
  SHOP_SECTION: "Sección Tienda",
  COMMENT: "Comentario",
  PHOTO_COMMENT: "Com. Foto",
  FORUM_POST: "Tema Foro",
  FORUM_REPLY: "Resp. Foro",
}

const BATCH_ENTITY_OPTIONS: Array<{ value: TranslatableEntityType; label: string }> = [
  { value: "PAGE", label: "Páginas CMS" },
  { value: "VIDEO", label: "Vídeos" },
  { value: "PERFORMER", label: "Actrices" },
  { value: "BLOG_POST", label: "Noticias" },
  { value: "PRODUCT", label: "Productos" },
  { value: "HOME_SECTION", label: "Secciones Home" },
  { value: "SHOP_SECTION", label: "Secciones Tienda" },
  { value: "VIDEO_CATEGORY", label: "Categorías de Vídeo" },
  { value: "SHOP_CATEGORY", label: "Categorías de Tienda" },
  { value: "BLOG_CATEGORY", label: "Categorías de Noticias" },
  { value: "FORUM_CATEGORY", label: "Categorías del Foro" },
  { value: "MENU", label: "Títulos de Menú" },
  { value: "MENU_ITEM", label: "Enlaces de Menú" },
  { value: "FOOTER_SETTINGS", label: "Textos del Footer" },
]

const TARGET_LOCALES_NO_EN = SUPPORTED_LOCALES.filter((loc) => loc !== "en")

const PROVIDER_LABELS: Record<string, string> = {
  ollama: "Ollama (autoalojado)",
  gemini: "Gemini API",
  "openai-compatible": "OpenAI-compatible",
  manual: "Manual",
}

function formatDateShort(iso: string): string {
  try {
    return new Intl.DateTimeFormat("es-ES", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

export function TranslationsAdminClient() {
  const [activeTab, setActiveTab] = React.useState<"navigation" | "cache" | "batch">("navigation")
  const [data, setData] = React.useState<AdminTranslationsPayload | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    try {
      const tabParam = new URLSearchParams(window.location.search).get("tab")
      if (tabParam === "cache" || tabParam === "batch" || tabParam === "navigation") {
        setActiveTab(tabParam)
      }
    } catch {
      // Ignore outside browser context
    }
  }, [])

  // Cache filters
  const [entityFilter, setEntityFilter] = React.useState<string>("ALL")
  const [localeFilter, setLocaleFilter] = React.useState<string>("ALL")
  const [searchInput, setSearchInput] = React.useState("")
  const [searchQuery, setSearchQuery] = React.useState("")
  const [manualOnly, setManualOnly] = React.useState(false)

  // Edit override dialog
  const [editingRow, setEditingRow] = React.useState<TranslationRow | null>(null)
  const [editText, setEditText] = React.useState("")
  const [savingEdit, setSavingEdit] = React.useState(false)

  // Delete / clear cache dialogs
  const [deletingRow, setDeletingRow] = React.useState<TranslationRow | null>(null)
  const [clearDialogOpen, setClearDialogOpen] = React.useState(false)
  const [includeManualClear, setIncludeManualClear] = React.useState(false)
  const [deletingBusy, setDeletingBusy] = React.useState(false)

  // Batch pre-translate state
  const [batchEntityType, setBatchEntityType] = React.useState<TranslatableEntityType>("PAGE")
  const [catalogSearch, setCatalogSearch] = React.useState("")
  const [catalogStatusFilter, setCatalogStatusFilter] = React.useState<"all" | "pending" | "translated">("all")
  const [catalogItems, setCatalogItems] = React.useState<CatalogItem[]>([])
  const [catalogLoading, setCatalogLoading] = React.useState(false)
  const [selectedIds, setSelectedIds] = React.useState<string[]>([])
  const [selectedLocales, setSelectedLocales] = React.useState<AppLocale[]>(["es"])
  const [forceRefresh, setForceRefresh] = React.useState(false)
  const [runningBatch, setRunningBatch] = React.useState(false)
  const [batchResults, setBatchResults] = React.useState<PretranslateResult[] | null>(null)

  const loadCache = React.useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const qs = new URLSearchParams()
      qs.set("limit", "100")
      if (entityFilter !== "ALL") qs.set("entityType", entityFilter)
      if (localeFilter !== "ALL") qs.set("targetLocale", localeFilter)
      if (searchQuery) qs.set("search", searchQuery)
      if (manualOnly) qs.set("manualOnly", "true")

      const res = await fetch(`/api/admin/translations?${qs.toString()}`, {
        cache: "no-store",
      })
      const json = await res.json()
      if (!res.ok) {
        throw new Error(json?.error || "No se pudo cargar la caché de traducciones")
      }
      setData(json)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error de conexión")
    } finally {
      setLoading(false)
    }
  }, [entityFilter, localeFilter, searchQuery, manualOnly])

  React.useEffect(() => {
    void loadCache()
  }, [loadCache])

  const loadCatalog = React.useCallback(async (type: TranslatableEntityType, query: string) => {
    setCatalogLoading(true)
    try {
      const qs = new URLSearchParams({ catalogEntityType: type })
      if (query.trim()) qs.set("catalogSearch", query.trim())
      const res = await fetch(`/api/admin/translations?${qs.toString()}`, {
        cache: "no-store",
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || "No se pudo cargar el catálogo")
      setCatalogItems(json.items || [])
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al cargar elementos")
      setCatalogItems([])
    } finally {
      setCatalogLoading(false)
    }
  }, [])

  React.useEffect(() => {
    setSelectedIds([])
    setBatchResults(null)
    void loadCatalog(batchEntityType, catalogSearch)
  }, [batchEntityType, loadCatalog]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setSearchQuery(searchInput.trim())
  }

  const openEditDialog = (row: TranslationRow) => {
    setEditingRow(row)
    setEditText(row.translatedText)
  }

  const handleSaveOverride = async () => {
    if (!editingRow) return
    const trimmed = editText.trim()
    if (!trimmed) {
      toast.error("El texto traducido no puede estar vacío")
      return
    }
    setSavingEdit(true)
    try {
      const res = await fetch("/api/admin/translations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "override",
          entityType: editingRow.entityType,
          entityId: editingRow.entityId,
          field: editingRow.field,
          targetLocale: editingRow.targetLocale,
          translatedText: trimmed,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || "No se pudo guardar el cambio")
      toast.success("Traducción manual guardada y protegida")
      setEditingRow(null)
      await loadCache()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al guardar")
    } finally {
      setSavingEdit(false)
    }
  }

  const handleDeleteRow = async () => {
    if (!deletingRow) return
    setDeletingBusy(true)
    try {
      const res = await fetch("/api/admin/translations", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: deletingRow.id }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || "No se pudo eliminar")
      toast.success("Entrada eliminada de la caché")
      setDeletingRow(null)
      await loadCache()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al eliminar")
    } finally {
      setDeletingBusy(false)
    }
  }

  const canClearFiltered = entityFilter !== "ALL" || localeFilter !== "ALL"

  const handleClearFilteredCache = async () => {
    if (!canClearFiltered) return
    setDeletingBusy(true)
    try {
      const payload: Record<string, unknown> = {
        includeManual: includeManualClear,
      }
      if (entityFilter !== "ALL") payload.entityType = entityFilter
      if (localeFilter !== "ALL") payload.targetLocale = localeFilter

      const res = await fetch("/api/admin/translations", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || "No se pudo limpiar la caché")
      toast.success(`Se eliminaron ${json.deletedCount ?? 0} entradas de caché`)
      setClearDialogOpen(false)
      setIncludeManualClear(false)
      await loadCache()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al limpiar caché")
    } finally {
      setDeletingBusy(false)
    }
  }

  const toggleSelectItem = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id)
      if (prev.length >= 10) {
        toast.info("Máximo 10 elementos por lote para evitar esperas largas")
        return prev
      }
      return [...prev, id]
    })
  }

  const toggleTargetLocale = (loc: AppLocale) => {
    setSelectedLocales((prev) =>
      prev.includes(loc) ? prev.filter((item) => item !== loc) : [...prev, loc]
    )
  }

  const handleRunBatch = async () => {
    if (selectedIds.length === 0) {
      toast.error("Selecciona al menos un elemento del catálogo")
      return
    }
    if (selectedLocales.length === 0) {
      toast.error("Selecciona al menos un idioma de destino")
      return
    }

    setRunningBatch(true)
    setBatchResults(null)
    try {
      const res = await fetch("/api/admin/translations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "pretranslate",
          entityType: batchEntityType,
          entityIds: selectedIds,
          targetLocales: selectedLocales,
          forceRefresh,
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        throw new Error(json?.error || "Error al ejecutar la pre-traducción")
      }
      const results: PretranslateResult[] = json.results || []
      setBatchResults(results)
      const okCount = results.filter((r) => r.status === "ok").length
      const errCount = results.filter((r) => r.status === "error").length
      if (errCount > 0) {
        toast.warning(`Lote completado: ${okCount} correctas, ${errCount} con error`)
      } else {
        toast.success(`Pre-traducción completada (${okCount} operaciones)`)
      }
      await Promise.all([
        loadCache(),
        loadCatalog(batchEntityType, catalogSearch),
      ])
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error en pre-traducción")
    } finally {
      setRunningBatch(false)
    }
  }

  const getItemTranslationStatus = React.useCallback(
    (item: CatalogItem) => {
      const doneSet = new Set(item.translatedLocales ?? [])
      const targetList = selectedLocales.length > 0 ? selectedLocales : TARGET_LOCALES_NO_EN
      const matchedSelected = targetList.filter((loc) => doneSet.has(loc)).length
      const totalDoneAll = doneSet.size
      const isCompleteForSelected = targetList.length > 0 && matchedSelected === targetList.length
      const isCompleteAll = totalDoneAll >= TARGET_LOCALES_NO_EN.length
      const isPartial = !isCompleteForSelected && (matchedSelected > 0 || totalDoneAll > 0)
      return {
        doneSet,
        matchedSelected,
        targetCount: targetList.length,
        totalDoneAll,
        isCompleteForSelected,
        isCompleteAll,
        isPartial,
      }
    },
    [selectedLocales]
  )

  const catalogCounts = React.useMemo(() => {
    let translated = 0
    let pending = 0
    for (const item of catalogItems) {
      if (getItemTranslationStatus(item).isCompleteForSelected) {
        translated += 1
      } else {
        pending += 1
      }
    }
    return { all: catalogItems.length, translated, pending }
  }, [catalogItems, getItemTranslationStatus])

  const filteredCatalogItems = React.useMemo(() => {
    if (catalogStatusFilter === "all") return catalogItems
    return catalogItems.filter((item) => {
      const done = getItemTranslationStatus(item).isCompleteForSelected
      return catalogStatusFilter === "translated" ? done : !done
    })
  }, [catalogItems, catalogStatusFilter, getItemTranslationStatus])

  const catalogLabelMap = React.useMemo(
    () => new Map(catalogItems.map((item) => [item.id, item.label])),
    [catalogItems]
  )

  const provider = data?.provider
  const stats = data?.stats

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Internacionalización y caché PostgreSQL
          </p>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground mt-1">
            Gestión de traducciones
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            Supervisa la caché compartida, corrige traducciones manualmente y pre-traduce el catálogo en lote.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void loadCache()}
          disabled={loading}
          className="self-start sm:self-auto"
        >
          <IconRefresh className={`size-4 mr-2 ${loading ? "animate-spin" : ""}`} />
          Actualizar
        </Button>
      </div>

      {/* Overview Metrics Strip — Single-elevation bordered grid, tabular numerals, zero pills */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border rounded-lg bg-card divide-y sm:divide-y-0 sm:divide-x divide-border">
        <div className="p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Proveedor IA activo
          </div>
          {loading && !data ? (
            <Skeleton className="h-6 w-36 mt-1" />
          ) : (
            <>
              <div className="text-base font-semibold text-foreground flex items-center gap-2">
                <span>
                  {provider?.activeProvider
                    ? PROVIDER_LABELS[provider.activeProvider] || provider.activeProvider
                    : "Sin configurar"}
                </span>
              </div>
              <div className="text-xs text-muted-foreground truncate font-mono">
                {provider?.model || "Solo caché / manual"}
              </div>
            </>
          )}
        </div>

        <div className="p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Entradas en caché
          </div>
          {loading && !data ? (
            <Skeleton className="h-7 w-20 mt-1" />
          ) : (
            <>
              <div className="text-2xl font-semibold tabular-nums text-foreground">
                {(stats?.totalCount ?? 0).toLocaleString("es-ES")}
              </div>
              <div className="text-xs text-muted-foreground tabular-nums">
                {Object.keys(stats?.byEntity || {}).length} tipos de contenido cacheados
              </div>
            </>
          )}
        </div>

        <div className="p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Ediciones manuales
          </div>
          {loading && !data ? (
            <Skeleton className="h-7 w-16 mt-1" />
          ) : (
            <>
              <div className="text-2xl font-semibold tabular-nums text-foreground">
                {(stats?.manualCount ?? 0).toLocaleString("es-ES")}
              </div>
              <div className="text-xs text-muted-foreground">
                Protegidas frente a regeneración IA
              </div>
            </>
          )}
        </div>

        <div className="p-4 space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Cobertura por idioma
          </div>
          {loading && !data ? (
            <Skeleton className="h-10 w-full mt-1" />
          ) : (
            <div className="grid grid-cols-3 gap-x-3 gap-y-1 pt-0.5">
              {TARGET_LOCALES_NO_EN.map((loc) => (
                <div
                  key={loc}
                  className="flex items-baseline justify-between text-xs tabular-nums"
                >
                  <span className="font-semibold text-muted-foreground uppercase">
                    {loc}
                  </span>
                  <span className="font-medium text-foreground">
                    {(stats?.byLocale?.[loc] ?? 0).toLocaleString("es-ES")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Unconfigured provider banner */}
      {provider && !provider.configured && (
        <div className="border border-amber-500/40 bg-amber-500/5 rounded-lg p-4 flex items-start gap-3">
          <IconAlertTriangle className="size-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-sm space-y-1">
            <p className="font-medium text-foreground">
              No hay un proveedor de IA configurado en este entorno
            </p>
            <p className="text-muted-foreground">
              Las traducciones cacheadas y manuales siguen funcionando con normalidad. Para activar la traducción automática en AWS EC2 (Ollama autoalojado) define{" "}
              <code className="text-xs font-mono bg-muted px-1 py-0.5 rounded">OLLAMA_BASE_URL</code> y{" "}
              <code className="text-xs font-mono bg-muted px-1 py-0.5 rounded">OLLAMA_MODEL</code> en el entorno del servidor (o configura{" "}
              <code className="text-xs font-mono bg-muted px-1 py-0.5 rounded">GEMINI_API_KEY</code> /{" "}
              <code className="text-xs font-mono bg-muted px-1 py-0.5 rounded">OPENAI_COMPAT_BASE_URL</code>).
            </p>
          </div>
        </div>
      )}

      {/* Main Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as "navigation" | "cache" | "batch")}
        className="space-y-4"
      >
        <TabsList>
          <TabsTrigger value="navigation" className="gap-2">
            <IconMenu2 className="size-4" />
            Menús y Footer
          </TabsTrigger>
          <TabsTrigger value="cache" className="gap-2">
            <IconLanguage className="size-4" />
            Caché de traducciones
          </TabsTrigger>
          <TabsTrigger value="batch" className="gap-2">
            <IconSparkles className="size-4" />
            Pre-traducir en lote
          </TabsTrigger>
        </TabsList>

        {/* TAB 0: HEADER, TOP BAR & FOOTER TRANSLATOR */}
        <TabsContent value="navigation" className="space-y-4">
          <NavigationTranslationsTab onMutated={() => void loadCache()} />
        </TabsContent>

        {/* TAB 1: CACHE TABLE */}
        <TabsContent value="cache" className="space-y-4">
          <div className="border rounded-lg bg-card p-4 space-y-4">
            <div className="flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
              <form
                onSubmit={handleSearchSubmit}
                className="flex flex-wrap items-center gap-2 flex-1"
              >
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <IconSearch className="size-4 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Buscar por texto, campo o ID..."
                    className="pl-8 h-9"
                  />
                </div>

                <Select value={entityFilter} onValueChange={setEntityFilter}>
                  <SelectTrigger className="w-[165px] h-9">
                    <SelectValue placeholder="Tipo de entidad" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">Todas las entidades</SelectItem>
                    {TRANSLATABLE_ENTITY_TYPES.map((type) => (
                      <SelectItem key={type} value={type}>
                        {ENTITY_LABELS[type]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={localeFilter} onValueChange={setLocaleFilter}>
                  <SelectTrigger className="w-[150px] h-9">
                    <SelectValue placeholder="Idioma" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">Todos los idiomas</SelectItem>
                    {SUPPORTED_LOCALES.map((loc) => (
                      <SelectItem key={loc} value={loc}>
                        {LOCALE_META[loc].shortCode} · {LOCALE_META[loc].nativeName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <label className="flex items-center gap-2 text-xs text-muted-foreground pl-1 cursor-pointer select-none">
                  <Switch checked={manualOnly} onCheckedChange={setManualOnly} />
                  Solo manuales
                </label>

                <Button type="submit" variant="secondary" size="sm">
                  Filtrar
                </Button>
              </form>

              <Button
                variant="outline"
                size="sm"
                disabled={!canClearFiltered}
                onClick={() => setClearDialogOpen(true)}
                className="text-destructive hover:text-destructive self-start lg:self-auto"
                title={
                  canClearFiltered
                    ? "Vaciar entradas cacheadas que coincidan con el filtro de entidad/idioma"
                    : "Selecciona un tipo de entidad o un idioma para limpiar la caché"
                }
              >
                <IconTrash className="size-4 mr-2" />
                Limpiar caché filtrada
              </Button>
            </div>

            {error && (
              <div className="text-sm text-destructive border border-destructive/30 bg-destructive/5 rounded-md p-3">
                {error}
              </div>
            )}

            <div className="border rounded-md overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[140px]">Entidad</TableHead>
                    <TableHead className="w-[110px]">Campo</TableHead>
                    <TableHead className="w-[80px]">Idioma</TableHead>
                    <TableHead>Traducción almacenada</TableHead>
                    <TableHead className="w-[150px]">Origen</TableHead>
                    <TableHead className="w-[130px]">Actualizado</TableHead>
                    <TableHead className="w-[96px] text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading && !data ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <TableRow key={i}>
                        <TableCell colSpan={7}>
                          <Skeleton className="h-6 w-full" />
                        </TableCell>
                      </TableRow>
                    ))
                  ) : !data || data.translations.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="py-12 text-center">
                        <p className="text-sm font-medium text-foreground">
                          No hay traducciones en caché para este filtro
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">
                          Las traducciones se guardan automáticamente cuando un usuario visita el contenido o al usar la pestaña &ldquo;Pre-traducir en lote&rdquo;.
                        </p>
                      </TableCell>
                    </TableRow>
                  ) : (
                    data.translations.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell>
                          <div className="font-medium text-xs text-foreground">
                            {ENTITY_LABELS[row.entityType] || row.entityType}
                          </div>
                          <div className="text-[11px] font-mono text-muted-foreground truncate max-w-[125px]">
                            {row.entityId}
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {row.field}
                        </TableCell>
                        <TableCell className="text-xs font-semibold uppercase tabular-nums">
                          {row.targetLocale}
                        </TableCell>
                        <TableCell className="max-w-[360px]">
                          <p className="text-sm text-foreground line-clamp-2 break-words">
                            {row.translatedText.replace(/<[^>]+>/g, " ")}
                          </p>
                        </TableCell>
                        <TableCell>
                          <div className="text-xs font-medium text-foreground flex items-center gap-1.5">
                            {row.isManualOverride && (
                              <IconLock className="size-3.5 text-primary shrink-0" />
                            )}
                            <span>{row.isManualOverride ? "Manual" : row.provider}</span>
                          </div>
                          {row.model && (
                            <div className="text-[11px] font-mono text-muted-foreground truncate max-w-[135px]">
                              {row.model}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                          {formatDateShort(row.updatedAt)}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-8"
                              onClick={() => openEditDialog(row)}
                              title="Editar traducción manual"
                            >
                              <IconEdit className="size-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-8 text-muted-foreground hover:text-destructive"
                              onClick={() => setDeletingRow(row)}
                              title="Eliminar entrada de caché"
                            >
                              <IconTrash className="size-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>

            {data && (
              <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                <span>
                  Mostrando {data.translations.length} de {data.stats.filteredCount.toLocaleString("es-ES")} entradas coincidentes
                </span>
                <span>Límite por consulta: 100</span>
              </div>
            )}
          </div>
        </TabsContent>

        {/* TAB 2: BATCH PRE-TRANSLATE */}
        <TabsContent value="batch" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            {/* Left 2 cols: Catalog Picker */}
            <div className="lg:col-span-2 border rounded-lg bg-card p-4 space-y-4">
              <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    1. Selecciona elementos del catálogo
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Elige hasta 10 registros por lote. Los resultados se guardan en PostgreSQL para todos los visitantes.
                  </p>
                </div>
                <Select
                  value={batchEntityType}
                  onValueChange={(v) => setBatchEntityType(v as TranslatableEntityType)}
                >
                  <SelectTrigger className="w-[175px] h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {BATCH_ENTITY_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <IconSearch className="size-4 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault()
                        void loadCatalog(batchEntityType, catalogSearch)
                      }
                    }}
                    placeholder="Filtrar catálogo por título o slug..."
                    className="pl-8 h-9"
                  />
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void loadCatalog(batchEntityType, catalogSearch)}
                  disabled={catalogLoading}
                >
                  Buscar
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setSelectedIds(filteredCatalogItems.slice(0, 10).map((i) => i.id))
                  }
                  disabled={filteredCatalogItems.length === 0}
                >
                  Sel. 10
                </Button>
                {selectedIds.length > 0 && (
                  <Button variant="ghost" size="sm" onClick={() => setSelectedIds([])}>
                    Limpiar
                  </Button>
                )}
              </div>

              {/* Translation status filter strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: "all", label: `Todos (${catalogCounts.all})` },
                      { id: "pending", label: `Pendientes (${catalogCounts.pending})` },
                      { id: "translated", label: `Traducidos (${catalogCounts.translated})` },
                    ] as const
                  ).map((opt) => (
                    <Button
                      key={opt.id}
                      type="button"
                      variant={catalogStatusFilter === opt.id ? "default" : "outline"}
                      size="sm"
                      className="h-7 px-2.5 text-xs tabular-nums"
                      onClick={() => setCatalogStatusFilter(opt.id)}
                    >
                      {opt.label}
                    </Button>
                  ))}
                </div>
                <span className="text-[11px] text-muted-foreground">
                  Estado según idiomas destino:{" "}
                  <strong className="uppercase text-foreground">
                    {selectedLocales.length > 0 ? selectedLocales.join(", ") : "todos"}
                  </strong>
                </span>
              </div>

              <div className="border rounded-md divide-y divide-border max-h-[420px] overflow-y-auto">
                {catalogLoading ? (
                  <div className="p-4 space-y-2">
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                  </div>
                ) : filteredCatalogItems.length === 0 ? (
                  <div className="p-8 text-center text-sm text-muted-foreground">
                    No se encontraron elementos para este filtro.
                  </div>
                ) : (
                  filteredCatalogItems.map((item) => {
                    const checked = selectedIds.includes(item.id)
                    const status = getItemTranslationStatus(item)
                    const manualSet = new Set(item.manualLocales ?? [])
                    return (
                      <label
                        key={item.id}
                        className="flex items-start gap-3 p-3 hover:bg-muted/40 cursor-pointer transition-colors"
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() => toggleSelectItem(item.id)}
                          className="mt-0.5"
                        />
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-foreground truncate">
                                {item.label}
                              </div>
                              <div className="text-xs text-muted-foreground truncate">
                                {item.secondary}
                              </div>
                            </div>
                            <span
                              className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border tabular-nums ${
                                status.isCompleteForSelected
                                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                                  : status.isPartial
                                    ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                                    : "border-border bg-muted/50 text-muted-foreground"
                              }`}
                            >
                              {status.isCompleteForSelected && <IconCheck className="size-3" />}
                              {status.isCompleteAll
                                ? `Completo (${status.totalDoneAll}/${TARGET_LOCALES_NO_EN.length})`
                                : status.isCompleteForSelected
                                  ? "Traducido"
                                  : status.isPartial
                                    ? `Parcial (${status.totalDoneAll}/${TARGET_LOCALES_NO_EN.length})`
                                    : "Pendiente"}
                            </span>
                          </div>

                          {/* Per-language visual coverage strip */}
                          <div className="flex flex-wrap items-center gap-1">
                            {TARGET_LOCALES_NO_EN.map((loc) => {
                              const hasLoc = status.doneSet.has(loc)
                              const isManual = manualSet.has(loc)
                              const isSelectedLoc = selectedLocales.includes(loc)
                              return (
                                <span
                                  key={loc}
                                  title={
                                    hasLoc
                                      ? `${LOCALE_META[loc].nativeName}: ${isManual ? "traducido manualmente" : "traducido en caché"}`
                                      : `${LOCALE_META[loc].nativeName}: pendiente`
                                  }
                                  className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide border tabular-nums ${
                                    hasLoc
                                      ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                                      : isSelectedLoc
                                        ? "border-amber-500/35 bg-amber-500/5 text-amber-700 dark:text-amber-400"
                                        : "border-border/60 text-muted-foreground/50"
                                  }`}
                                >
                                  {isManual && <IconLock className="size-2.5" />}
                                  {!isManual && hasLoc && <IconCheck className="size-2.5" />}
                                  {loc}
                                </span>
                              )
                            })}
                          </div>
                        </div>
                      </label>
                    )
                  })
                )}
              </div>
            </div>

            {/* Right col: Target Locales & Execution */}
            <div className="border rounded-lg bg-card p-4 space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  2. Idiomas y ejecución
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Las entradas ya cacheadas y actualizadas se reutilizan sin consumir IA.
                </p>
              </div>

              <div className="space-y-2">
                <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                  Idiomas destino
                </Label>
                <div className="grid grid-cols-2 gap-2">
                  {TARGET_LOCALES_NO_EN.map((loc) => {
                    const active = selectedLocales.includes(loc)
                    return (
                      <button
                        key={loc}
                        type="button"
                        onClick={() => toggleTargetLocale(loc)}
                        className={`flex items-center justify-between px-3 py-2 text-xs rounded-md border transition-colors ${
                          active
                            ? "border-primary bg-primary/10 text-foreground font-semibold"
                            : "border-border bg-background text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <span>
                          {LOCALE_META[loc].shortCode} · {LOCALE_META[loc].nativeName}
                        </span>
                        {active && <IconCheck className="size-3.5 text-primary" />}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="flex items-start justify-between gap-3 pt-2 border-t">
                <div className="space-y-0.5">
                  <Label className="text-xs font-medium text-foreground">
                    Forzar regeneración
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    Regenera las traducciones IA existentes. Nunca sobrescribe ediciones manuales.
                  </p>
                </div>
                <Switch checked={forceRefresh} onCheckedChange={setForceRefresh} />
              </div>

              <div className="pt-2 border-t space-y-3">
                <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
                  <span>Seleccionados:</span>
                  <span className="font-semibold text-foreground">
                    {selectedIds.length} elem. × {selectedLocales.length} idiomas
                  </span>
                </div>

                <Button
                  className="w-full"
                  onClick={() => void handleRunBatch()}
                  disabled={
                    runningBatch ||
                    selectedIds.length === 0 ||
                    selectedLocales.length === 0 ||
                    !provider?.configured
                  }
                >
                  <IconSparkles className="size-4 mr-2" />
                  {runningBatch ? "Traduciendo lote..." : "Pre-traducir seleccionados"}
                </Button>
              </div>

              {batchResults && (
                <div className="pt-3 border-t space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Resultado del lote
                  </div>
                  <div className="max-h-52 overflow-y-auto divide-y divide-border border rounded-md">
                    {batchResults.map((res, idx) => (
                      <div
                        key={`${res.entityId}-${res.targetLocale}-${idx}`}
                        className="px-3 py-2 text-xs flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-foreground truncate">
                            {catalogLabelMap.get(res.entityId) || res.entityId}
                          </div>
                          {res.error && (
                            <div className="text-[11px] text-destructive truncate">
                              {res.error}
                            </div>
                          )}
                        </div>
                        <div className="shrink-0 flex items-center gap-2 tabular-nums">
                          <span className="uppercase font-semibold text-muted-foreground">
                            {res.targetLocale}
                          </span>
                          <span
                            className={
                              res.status === "ok"
                                ? "text-emerald-600 dark:text-emerald-400 font-medium"
                                : "text-destructive font-medium"
                            }
                          >
                            {res.status === "ok"
                              ? res.fromCache
                                ? "Caché"
                                : "Traducido"
                              : res.status === "not_found"
                                ? "No encontrado"
                                : "Error"}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* Edit Manual Override Dialog */}
      <Dialog open={Boolean(editingRow)} onOpenChange={(open) => !open && setEditingRow(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Editar traducción manual</DialogTitle>
            <DialogDescription>
              Al guardar, esta entrada quedará marcada como edición manual y no será sobrescrita automáticamente por la IA.
            </DialogDescription>
          </DialogHeader>
          {editingRow && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3 text-xs border rounded-md p-3 bg-muted/30">
                <div>
                  <span className="text-muted-foreground block">Entidad</span>
                  <span className="font-medium text-foreground">
                    {ENTITY_LABELS[editingRow.entityType]}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Campo</span>
                  <span className="font-mono text-foreground">{editingRow.field}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Idioma</span>
                  <span className="font-semibold uppercase text-foreground">
                    {editingRow.targetLocale}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="override-text">Texto traducido</Label>
                <Textarea
                  id="override-text"
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  rows={7}
                  className="font-sans text-sm"
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingRow(null)} disabled={savingEdit}>
              Cancelar
            </Button>
            <Button onClick={() => void handleSaveOverride()} disabled={savingEdit}>
              {savingEdit ? "Guardando..." : "Guardar traducción manual"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Single Row Delete Confirmation */}
      <AlertDialog open={Boolean(deletingRow)} onOpenChange={(open) => !open && setDeletingRow(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar esta traducción de la caché?</AlertDialogTitle>
            <AlertDialogDescription>
              Si se elimina, volverá a traducirse automáticamente cuando un usuario visite el contenido en ese idioma.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingBusy}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void handleDeleteRow()}
              disabled={deletingBusy}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deletingBusy ? "Eliminando..." : "Eliminar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Bulk Clear Cache Confirmation */}
      <AlertDialog open={clearDialogOpen} onOpenChange={setClearDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Limpiar caché filtrada?</AlertDialogTitle>
            <AlertDialogDescription>
              Se eliminarán las entradas cacheadas que coincidan con los filtros actuales (
              {entityFilter !== "ALL" ? ENTITY_LABELS[entityFilter as TranslatableEntityType] : "todas las entidades"}
              {" · "}
              {localeFilter !== "ALL" ? localeFilter.toUpperCase() : "todos los idiomas"}).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none py-1">
            <Checkbox
              checked={includeManualClear}
              onCheckedChange={(v) => setIncludeManualClear(Boolean(v))}
            />
            Incluir también traducciones editadas manualmente
          </label>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingBusy}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void handleClearFilteredCache()}
              disabled={deletingBusy}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deletingBusy ? "Limpiando..." : "Limpiar caché"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
