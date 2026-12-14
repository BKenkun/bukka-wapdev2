"use client"

import * as React from "react"
import { toast } from "sonner"
import {
  IconCheck,
  IconDeviceFloppy,
  IconLock,
  IconRefresh,
  IconSparkles,
  IconAlertCircle,
} from "@tabler/icons-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { LOCALE_META, SUPPORTED_LOCALES, type AppLocale } from "@/lib/i18n/config"
import type { TranslatableEntityType } from "@/lib/i18n/content-types"

interface NavigationFieldEntry {
  key: string
  entityType: TranslatableEntityType
  entityId: string
  field: string
  label: string
  hint?: string
  sourceText: string
  translatedText: string
  format: "plain" | "html"
  isManualOverride: boolean
  provider: string | null
  isStale: boolean
  updatedAt: string | null
}

interface NavigationGroup {
  id: string
  title: string
  description: string
  category: "topbar" | "header" | "footer"
  entries: NavigationFieldEntry[]
}

interface NavigationTranslationsResponse {
  targetLocale: AppLocale
  provider: {
    configured: boolean
    activeProvider: string | null
    model: string | null
  }
  summary: {
    totalFields: number
    translatedFields: number
    pendingFields: number
  }
  groups: NavigationGroup[]
}

const TARGET_LOCALES_NO_EN = SUPPORTED_LOCALES.filter((loc) => loc !== "en")

interface NavigationTranslationsTabProps {
  onMutated?: () => void
}

export function NavigationTranslationsTab({ onMutated }: NavigationTranslationsTabProps) {
  const [targetLocale, setTargetLocale] = React.useState<AppLocale>("es")
  const [categoryFilter, setCategoryFilter] = React.useState<"all" | "topbar" | "header" | "footer">("all")
  const [data, setData] = React.useState<NavigationTranslationsResponse | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [error, setError] = React.useState<string | null>(null)
  const [drafts, setDrafts] = React.useState<Record<string, string>>({})
  const [saving, setSaving] = React.useState(false)
  const [autoTranslating, setAutoTranslating] = React.useState(false)

  const loadNavigation = React.useCallback(async (locale: AppLocale) => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(
        `/api/admin/translations?view=navigation&targetLocale=${encodeURIComponent(locale)}`,
        { cache: "no-store" }
      )
      const json = await res.json()
      if (!res.ok) {
        throw new Error(json?.error || "No se pudieron cargar los textos de menús y footer")
      }
      setData(json)
      const nextDrafts: Record<string, string> = {}
      for (const group of json.groups as NavigationGroup[]) {
        for (const entry of group.entries) {
          nextDrafts[entry.key] = entry.translatedText
        }
      }
      setDrafts(nextDrafts)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error de conexión")
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    void loadNavigation(targetLocale)
  }, [targetLocale, loadNavigation])

  const allEntries = React.useMemo(() => {
    if (!data) return []
    return data.groups.flatMap((g) => g.entries)
  }, [data])

  const dirtyEntries = React.useMemo(() => {
    return allEntries.filter((entry) => {
      const current = drafts[entry.key] ?? ""
      return current.trim() !== entry.translatedText.trim()
    })
  }, [allEntries, drafts])

  const visibleGroups = React.useMemo(() => {
    if (!data) return []
    if (categoryFilter === "all") return data.groups
    return data.groups.filter((g) => g.category === categoryFilter)
  }, [data, categoryFilter])

  const handleSaveAll = async () => {
    if (dirtyEntries.length === 0) return
    setSaving(true)
    try {
      const res = await fetch("/api/admin/translations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "bulkOverride",
          targetLocale,
          entries: dirtyEntries.map((entry) => ({
            entityType: entry.entityType,
            entityId: entry.entityId,
            field: entry.field,
            translatedText: drafts[entry.key] ?? "",
          })),
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        throw new Error(json?.error || "No se pudieron guardar las traducciones")
      }
      const parts: string[] = []
      if (json.savedCount > 0) parts.push(`${json.savedCount} guardadas`)
      if (json.deletedCount > 0) parts.push(`${json.deletedCount} restauradas al original`)
      toast.success(
        parts.length > 0
          ? `Cambios aplicados en ${targetLocale.toUpperCase()}: ${parts.join(", ")}`
          : "Traducciones guardadas"
      )
      await loadNavigation(targetLocale)
      onMutated?.()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al guardar")
    } finally {
      setSaving(false)
    }
  }

  const handleAutoTranslatePending = async () => {
    setAutoTranslating(true)
    try {
      const res = await fetch("/api/admin/translations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "autoTranslateNavigation",
          targetLocale,
          forceRefresh: false,
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        throw new Error(json?.error || "No se pudo traducir automáticamente")
      }
      if (json.translatedCount > 0) {
        toast.success(
          `IA completó ${json.translatedCount} textos en ${targetLocale.toUpperCase()}`
        )
      } else {
        toast.info("Todos los textos de este idioma ya estaban traducidos")
      }
      await loadNavigation(targetLocale)
      onMutated?.()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al traducir con IA")
    } finally {
      setAutoTranslating(false)
    }
  }

  const localeMeta = LOCALE_META[targetLocale]

  return (
    <div className="space-y-4">
      {/* Control Bar */}
      <div className="border rounded-lg bg-card p-4 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-foreground">
              Traducir botones del Header, barra superior y Footer
            </h3>
            <p className="text-xs text-muted-foreground">
              El idioma base de los menús es inglés (EN). Elige un idioma destino, escribe tus traducciones o usa IA y guarda para aplicarlas al instante.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={targetLocale}
              onValueChange={(v) => setTargetLocale(v as AppLocale)}
            >
              <SelectTrigger className="w-[185px] h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TARGET_LOCALES_NO_EN.map((loc) => (
                  <SelectItem key={loc} value={loc}>
                    {LOCALE_META[loc].shortCode} · {LOCALE_META[loc].nativeName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadNavigation(targetLocale)}
              disabled={loading || saving || autoTranslating}
            >
              <IconRefresh className={`size-4 mr-1.5 ${loading ? "animate-spin" : ""}`} />
              Recargar
            </Button>

            {data?.provider.configured && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleAutoTranslatePending()}
                disabled={
                  loading ||
                  saving ||
                  autoTranslating ||
                  (data.summary.pendingFields === 0)
                }
              >
                <IconSparkles className="size-4 mr-1.5" />
                {autoTranslating
                  ? "Traduciendo..."
                  : `Traducir pendientes (${data.summary.pendingFields})`}
              </Button>
            )}

            <Button
              size="sm"
              onClick={() => void handleSaveAll()}
              disabled={saving || dirtyEntries.length === 0}
            >
              <IconDeviceFloppy className="size-4 mr-1.5" />
              {saving
                ? "Guardando..."
                : dirtyEntries.length > 0
                  ? `Guardar cambios (${dirtyEntries.length})`
                  : "Sin cambios"}
            </Button>
          </div>
        </div>

        {/* Filter & Progress Strip */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: "Todos" },
                { id: "topbar", label: "Top Bar" },
                { id: "header", label: "Header y Megamenús" },
                { id: "footer", label: "Footer" },
              ] as const
            ).map((opt) => (
              <Button
                key={opt.id}
                type="button"
                variant={categoryFilter === opt.id ? "default" : "outline"}
                size="sm"
                className="h-8 text-xs"
                onClick={() => setCategoryFilter(opt.id)}
              >
                {opt.label}
              </Button>
            ))}
          </div>

          {data && (
            <div className="text-xs text-muted-foreground tabular-nums flex items-center gap-3">
              <span>
                Idioma activo:{" "}
                <strong className="text-foreground">
                  {localeMeta.nativeName} ({localeMeta.shortCode})
                </strong>
              </span>
              <span>
                Completados:{" "}
                <strong className="text-foreground">
                  {data.summary.translatedFields} / {data.summary.totalFields}
                </strong>
              </span>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="text-sm text-destructive border border-destructive/30 bg-destructive/5 rounded-lg p-4">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="border rounded-lg bg-card p-4 space-y-3">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ))}
        </div>
      ) : visibleGroups.length === 0 ? (
        <div className="border rounded-lg bg-card p-10 text-center text-sm text-muted-foreground">
          No hay menús o textos configurados en esta sección todavía.
        </div>
      ) : (
        <div className="space-y-4">
          {visibleGroups.map((group) => {
            const doneCount = group.entries.filter(
              (e) => (drafts[e.key] ?? "").trim().length > 0 && !e.isStale
            ).length
            const allDone = group.entries.length > 0 && doneCount === group.entries.length

            return (
            <div key={group.id} className="border rounded-lg bg-card overflow-hidden">
              <div className="px-4 py-3 border-b bg-muted/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-foreground">{group.title}</h4>
                  <p className="text-xs text-muted-foreground">{group.description}</p>
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-xs font-medium tabular-nums shrink-0 self-start sm:self-auto ${
                    allDone
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                      : doneCount > 0
                        ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                        : "border-border bg-muted/50 text-muted-foreground"
                  }`}
                >
                  {allDone && <IconCheck className="size-3.5" />}
                  {allDone
                    ? `Completo (${doneCount}/${group.entries.length})`
                    : `${doneCount} / ${group.entries.length} traducidos`}
                </span>
              </div>

              <div className="divide-y divide-border">
                {group.entries.map((entry) => {
                  const draftValue = drafts[entry.key] ?? ""
                  const isDirty = draftValue.trim() !== entry.translatedText.trim()
                  const hasSavedTranslation = entry.translatedText.trim().length > 0
                  const isMultiline =
                    entry.format === "html" ||
                    entry.sourceText.length > 90 ||
                    entry.field === "copyrightText"

                  return (
                    <div
                      key={entry.key}
                      className={`p-4 grid grid-cols-1 lg:grid-cols-12 gap-3 items-start ${
                        isDirty ? "bg-primary/5" : ""
                      }`}
                    >
                      {/* Meta + Original */}
                      <div className="lg:col-span-5 space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-semibold text-foreground">
                            {entry.label}
                          </span>
                          {isDirty ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-primary/40 bg-primary/10 text-[11px] font-medium text-primary">
                              Sin guardar
                            </span>
                          ) : entry.isStale ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-amber-500/40 bg-amber-500/10 text-[11px] text-amber-700 dark:text-amber-400 font-medium">
                              <IconAlertCircle className="size-3" />
                              Original cambiado
                            </span>
                          ) : entry.isManualOverride && hasSavedTranslation ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-emerald-500/40 bg-emerald-500/10 text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                              <IconLock className="size-3" />
                              Traducido · Manual
                            </span>
                          ) : hasSavedTranslation ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-emerald-500/40 bg-emerald-500/10 text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                              <IconCheck className="size-3" />
                              Traducido · {entry.provider || "IA"}
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded border border-border bg-muted/50 text-[11px] text-muted-foreground font-medium">
                              Pendiente
                            </span>
                          )}
                        </div>

                        <div className="text-xs text-muted-foreground bg-muted/40 border rounded px-2.5 py-2 break-words">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80 block mb-0.5">
                            Original (EN)
                          </span>
                          {entry.sourceText}
                        </div>

                        {entry.hint && (
                          <p className="text-[11px] text-muted-foreground truncate">
                            {entry.hint}
                          </p>
                        )}
                      </div>

                      {/* Target locale input */}
                      <div className="lg:col-span-7 space-y-1">
                        <label
                          htmlFor={`nav-tr-${entry.key}`}
                          className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground block"
                        >
                          Traducción ({localeMeta.shortCode} · {localeMeta.nativeName})
                        </label>
                        {isMultiline ? (
                          <Textarea
                            id={`nav-tr-${entry.key}`}
                            value={draftValue}
                            onChange={(e) =>
                              setDrafts((prev) => ({ ...prev, [entry.key]: e.target.value }))
                            }
                            placeholder="Dejar vacío para mostrar el texto original en inglés..."
                            rows={entry.format === "html" ? 4 : 2}
                            className="text-sm font-sans"
                          />
                        ) : (
                          <Input
                            id={`nav-tr-${entry.key}`}
                            value={draftValue}
                            onChange={(e) =>
                              setDrafts((prev) => ({ ...prev, [entry.key]: e.target.value }))
                            }
                            placeholder="Dejar vacío para mostrar el texto original en inglés..."
                            className="h-9 text-sm"
                          />
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
            )
          })}
        </div>
      )}

      {/* Sticky bottom save bar when changes exist */}
      {dirtyEntries.length > 0 && (
        <div className="sticky bottom-4 z-20 border rounded-lg bg-card/95 backdrop-blur shadow-lg p-3 flex items-center justify-between gap-3">
          <p className="text-xs text-foreground font-medium">
            Tienes {dirtyEntries.length}{" "}
            {dirtyEntries.length === 1 ? "cambio sin guardar" : "cambios sin guardar"} para{" "}
            <span className="uppercase font-semibold">{targetLocale}</span>.
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadNavigation(targetLocale)}
              disabled={saving}
            >
              Descartar
            </Button>
            <Button size="sm" onClick={() => void handleSaveAll()} disabled={saving}>
              <IconDeviceFloppy className="size-4 mr-1.5" />
              {saving ? "Guardando..." : "Guardar cambios"}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
