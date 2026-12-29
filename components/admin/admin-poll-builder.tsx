"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import {
  IconPlus,
  IconTrash,
  IconChartBar,
  IconUsers,
  IconLock,
} from "@tabler/icons-react"
import type { PollAccessMode, PollPublicState } from "@/lib/editorial-polls"

export interface AdminPollDraft {
  enabled: boolean
  question: string
  description: string
  options: Array<{ id?: string; label: string }>
  accessMode: PollAccessMode
  multipleChoice: boolean
  isActive: boolean
  closesAt: string // datetime-local string or ""
}

export function createEmptyPollDraft(enabled = false): AdminPollDraft {
  return {
    enabled,
    question: "",
    description: "",
    options: [{ label: "" }, { label: "" }],
    accessMode: "public",
    multipleChoice: false,
    isActive: true,
    closesAt: "",
  }
}

export function pollStateToDraft(state: PollPublicState | null | undefined): AdminPollDraft {
  if (!state) return createEmptyPollDraft(false)
  let closesAtLocal = ""
  if (state.closesAt) {
    const d = new Date(state.closesAt)
    if (!Number.isNaN(d.getTime())) {
      const pad = (n: number) => String(n).padStart(2, "0")
      closesAtLocal = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
    }
  }
  return {
    enabled: true,
    question: state.question,
    description: state.description || "",
    options:
      state.options.length >= 2
        ? state.options.map((o) => ({ id: o.id, label: o.label }))
        : [{ label: "" }, { label: "" }],
    accessMode: state.accessMode,
    multipleChoice: state.multipleChoice,
    isActive: state.isActive,
    closesAt: closesAtLocal,
  }
}

export function pollDraftToPayload(draft: AdminPollDraft) {
  if (!draft.enabled) return null
  return {
    question: draft.question.trim(),
    description: draft.description.trim(),
    options: draft.options
      .map((o) => ({ ...(o.id ? { id: o.id } : {}), label: o.label.trim() }))
      .filter((o) => o.label.length > 0),
    accessMode: draft.accessMode,
    multipleChoice: draft.multipleChoice,
    isActive: draft.isActive,
    closesAt: draft.closesAt ? new Date(draft.closesAt).toISOString() : null,
  }
}

interface AdminPollBuilderProps {
  value: AdminPollDraft
  onChange: (next: AdminPollDraft) => void
  stats?: PollPublicState | null
  disabled?: boolean
  /** When true, hides the outer enable/disable toggle (used when parent already chose standalone poll mode) */
  alwaysEnabled?: boolean
  /** Compact visual mode for embedding inside the campaign builder */
  compact?: boolean
}

export function AdminPollBuilder({
  value,
  onChange,
  stats,
  disabled = false,
  alwaysEnabled = false,
  compact = false,
}: AdminPollBuilderProps) {
  const isOpen = alwaysEnabled || value.enabled

  function updateField<K extends keyof AdminPollDraft>(key: K, fieldVal: AdminPollDraft[K]) {
    onChange({ ...value, [key]: fieldVal })
  }

  function updateOption(index: number, label: string) {
    const next = value.options.map((opt, idx) => (idx === index ? { ...opt, label } : opt))
    onChange({ ...value, options: next })
  }

  function addOption() {
    if (value.options.length >= 6 || disabled) return
    onChange({ ...value, options: [...value.options, { label: "" }] })
  }

  function removeOption(index: number) {
    if (value.options.length <= 2 || disabled) return
    onChange({
      ...value,
      options: value.options.filter((_, idx) => idx !== index),
    })
  }

  return (
    <div className="space-y-4">
      {!alwaysEnabled && (
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-semibold">Incluir encuesta interactiva</div>
            <p className="text-xs text-muted-foreground">
              Aparecerá dentro de la publicación y también podrás vincularla en campañas de email.
            </p>
          </div>
          <Switch
            checked={value.enabled}
            disabled={disabled}
            onCheckedChange={(checked) => updateField("enabled", checked)}
          />
        </div>
      )}

      {isOpen && (
        <div className={compact ? "space-y-4 pt-2" : "space-y-4 pt-4 border-t"}>
          <div className="space-y-1.5">
            <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Pregunta de la encuesta *
            </label>
            <Input
              value={value.question}
              disabled={disabled}
              maxLength={200}
              onChange={(e) => updateField("question", e.target.value)}
              placeholder="Ej: ¿Qué tipo de contenido prefieres ver en el próximo lanzamiento?"
              className={compact ? "rounded-none" : ""}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Descripción breve (opcional)
            </label>
            <Input
              value={value.description}
              disabled={disabled}
              maxLength={300}
              onChange={(e) => updateField("description", e.target.value)}
              placeholder="Contexto corto debajo de la pregunta..."
              className={compact ? "rounded-none" : ""}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Opciones (entre 2 y 6) *
              </label>
              <span className="text-xs text-muted-foreground tabular-nums">
                {value.options.length} / 6
              </span>
            </div>

            <div className="space-y-2">
              {value.options.map((opt, idx) => (
                <div key={opt.id || idx} className="flex items-center gap-2">
                  <span className="text-xs font-mono text-muted-foreground w-5 text-right tabular-nums shrink-0">
                    {idx + 1}.
                  </span>
                  <Input
                    value={opt.label}
                    disabled={disabled}
                    maxLength={100}
                    onChange={(e) => updateOption(idx, e.target.value)}
                    placeholder={`Opción ${idx + 1}`}
                    className={compact ? "rounded-none flex-1" : "flex-1"}
                  />
                  {!disabled && value.options.length > 2 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removeOption(idx)}
                      title="Eliminar opción"
                      className="text-muted-foreground hover:text-destructive shrink-0"
                    >
                      <IconTrash className="size-4" />
                    </Button>
                  )}
                </div>
              ))}
            </div>

            {!disabled && value.options.length < 6 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addOption}
                className={compact ? "rounded-none mt-1" : "mt-1"}
              >
                <IconPlus className="size-3.5 mr-1.5" />
                Añadir opción
              </Button>
            )}
          </div>

          {/* Access mode segmented selector */}
          <div className="space-y-2 pt-2 border-t">
            <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              ¿Quién puede votar?
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={disabled}
                onClick={() => updateField("accessMode", "public")}
                className={`flex items-start gap-2.5 p-3 border text-left transition-colors ${
                  value.accessMode === "public"
                    ? "border-[#FA4860] bg-[#FA4860]/5"
                    : "border-border hover:bg-muted/40"
                }`}
              >
                <IconUsers className="size-4 mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold">Todos los visitantes</div>
                  <div className="text-[11px] text-muted-foreground">
                    Abierta a cualquiera (control anti-duplicados por navegador/correo).
                  </div>
                </div>
              </button>

              <button
                type="button"
                disabled={disabled}
                onClick={() => updateField("accessMode", "authenticated")}
                className={`flex items-start gap-2.5 p-3 border text-left transition-colors ${
                  value.accessMode === "authenticated"
                    ? "border-[#FA4860] bg-[#FA4860]/5"
                    : "border-border hover:bg-muted/40"
                }`}
              >
                <IconLock className="size-4 mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold">Solo usuarios con cuenta</div>
                  <div className="text-[11px] text-muted-foreground">
                    Requiere iniciar sesión en Bukkakery (o email de usuario registrado).
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* Voting behavior & close date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold">Permitir varias respuestas</div>
                  <div className="text-[11px] text-muted-foreground">
                    En web podrán elegir más de una opción.
                  </div>
                </div>
                <Switch
                  checked={value.multipleChoice}
                  disabled={disabled}
                  onCheckedChange={(checked) => updateField("multipleChoice", checked)}
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold">Encuesta abierta</div>
                  <div className="text-[11px] text-muted-foreground">
                    Desactívalo para cerrar votaciones manualmente.
                  </div>
                </div>
                <Switch
                  checked={value.isActive}
                  disabled={disabled}
                  onCheckedChange={(checked) => updateField("isActive", checked)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Fecha límite de cierre (opcional)
              </label>
              <Input
                type="datetime-local"
                value={value.closesAt}
                disabled={disabled}
                onChange={(e) => updateField("closesAt", e.target.value)}
                className={compact ? "rounded-none" : ""}
              />
              <p className="text-[11px] text-muted-foreground">
                Si queda vacío, permanecerá abierta hasta que la cierres.
              </p>
            </div>
          </div>

          {/* Live results summary when poll already has votes */}
          {stats && stats.totalVotes > 0 && (
            <div className="pt-4 border-t space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider">
                  <IconChartBar className="size-4 text-[#FA4860]" />
                  <span>Resultados en tiempo real</span>
                </div>
                <div className="text-xs text-muted-foreground tabular-nums">
                  {stats.totalVotes} votos · {stats.webVotes} web · {stats.emailVotes} email
                </div>
              </div>

              <div className="space-y-2">
                {stats.options.map((opt) => (
                  <div key={opt.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-medium truncate">{opt.label}</span>
                      <span className="tabular-nums text-muted-foreground shrink-0">
                        {opt.percentage}% ({opt.votes})
                      </span>
                    </div>
                    <div className="h-2 bg-muted overflow-hidden">
                      <div
                        className="h-full bg-[#FA4860] origin-left transition-transform duration-300"
                        style={{
                          transform: `scaleX(${Math.max(0, Math.min(1, opt.percentage / 100))})`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
