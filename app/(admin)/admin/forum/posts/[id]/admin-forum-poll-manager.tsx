"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import {
  BarChart3,
  CalendarClock,
  Check,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export interface AdminForumPollData {
  id: string
  question: string
  multiple: boolean
  endsAt: string | null
  options: {
    id: string
    text: string
    votes: number
  }[]
}

interface AdminForumPollManagerProps {
  postId: string
  initialPoll: AdminForumPollData | null
}

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`
}

export function AdminForumPollManager({ postId, initialPoll }: AdminForumPollManagerProps) {
  const router = useRouter()
  const [poll, setPoll] = useState<AdminForumPollData | null>(initialPoll)
  const [isBusy, setIsBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  // Existing poll closing date editor + delete confirmation
  const [endsAtInput, setEndsAtInput] = useState(() =>
    toDatetimeLocalValue(initialPoll?.endsAt ?? null)
  )
  const [confirmDelete, setConfirmDelete] = useState(false)

  // New poll builder state (when no poll exists on thread)
  const [showBuilder, setShowBuilder] = useState(false)
  const [question, setQuestion] = useState("")
  const [options, setOptions] = useState<string[]>(["", ""])
  const [multiple, setMultiple] = useState(false)
  const [newEndsAt, setNewEndsAt] = useState("")

  const syncFromResponse = (rawPoll: {
    id: string
    question: string
    multiple: boolean
    endsAt: string | null
    options: { id: string; text: string; _count?: { votes: number } }[]
  } | null) => {
    if (!rawPoll) {
      setPoll(null)
      setEndsAtInput("")
      return
    }
    const mapped: AdminForumPollData = {
      id: rawPoll.id,
      question: rawPoll.question,
      multiple: rawPoll.multiple,
      endsAt: rawPoll.endsAt,
      options: rawPoll.options.map((opt) => ({
        id: opt.id,
        text: opt.text,
        votes: opt._count?.votes ?? 0,
      })),
    }
    setPoll(mapped)
    setEndsAtInput(toDatetimeLocalValue(mapped.endsAt))
  }

  const patchPoll = async (payload: unknown, successMessage: string) => {
    setError(null)
    setFeedback(null)
    setIsBusy(true)
    try {
      const res = await fetch(`/api/forum/posts/${postId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ poll: payload }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.error || "No se pudo actualizar la encuesta")
      }
      syncFromResponse(data.poll ?? null)
      setFeedback(successMessage)
      setConfirmDelete(false)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al actualizar la encuesta")
    } finally {
      setIsBusy(false)
    }
  }

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    const cleanQuestion = question.trim()
    const cleanOptions = options.map((o) => o.trim()).filter((o) => o.length > 0)
    if (!cleanQuestion) {
      setError("Escribe la pregunta de la encuesta")
      return
    }
    if (cleanOptions.length < 2) {
      setError("Añade al menos 2 opciones")
      return
    }

    let endsAtIso: string | undefined
    if (newEndsAt.trim()) {
      const parsed = new Date(newEndsAt)
      if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
        setError("La fecha de cierre debe ser futura")
        return
      }
      endsAtIso = parsed.toISOString()
    }

    await patchPoll(
      {
        question: cleanQuestion,
        options: cleanOptions,
        multiple,
        ...(endsAtIso ? { endsAt: endsAtIso } : {}),
      },
      "Encuesta creada en el hilo"
    )
    setShowBuilder(false)
    setQuestion("")
    setOptions(["", ""])
    setMultiple(false)
    setNewEndsAt("")
  }

  const handleSaveEndsAt = async () => {
    if (!endsAtInput.trim()) {
      await patchPoll({ endsAt: null }, "Fecha de cierre eliminada (encuesta sin límite)")
      return
    }
    const parsed = new Date(endsAtInput)
    if (Number.isNaN(parsed.getTime())) {
      setError("Fecha de cierre inválida")
      return
    }
    await patchPoll({ endsAt: parsed.toISOString() }, "Fecha de cierre actualizada")
  }

  const totalVotes = poll ? poll.options.reduce((sum, o) => sum + o.votes, 0) : 0
  const isClosed = Boolean(poll?.endsAt && new Date(poll.endsAt).getTime() < Date.now())

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <BarChart3 className="size-4 text-primary" />
              Encuesta del hilo
            </CardTitle>
            <CardDescription className="mt-1">
              {poll ? (
                <span className="tabular-nums">
                  {isClosed ? "Cerrada" : "Abierta"} ·{" "}
                  {poll.multiple ? "Respuesta múltiple" : "Respuesta única"} · {totalVotes}{" "}
                  {totalVotes === 1 ? "voto" : "votos"}
                  {poll.endsAt
                    ? ` · ${isClosed ? "Finalizó" : "Cierra"} ${new Date(
                        poll.endsAt
                      ).toLocaleString("es-ES", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}`
                    : " · Sin fecha de cierre"}
                </span>
              ) : (
                "Este hilo todavía no tiene una encuesta adjunta."
              )}
            </CardDescription>
          </div>
          {!poll && !showBuilder && (
            <Button size="sm" variant="outline" onClick={() => setShowBuilder(true)}>
              <Plus className="mr-1.5 size-4" />
              Añadir encuesta
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {error && (
          <div className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </div>
        )}
        {feedback && (
          <div className="border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <Check className="size-4 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}

        {poll ? (
          <div className="space-y-5">
            <div>
              <p className="font-semibold text-base text-foreground mb-3">{poll.question}</p>
              <div className="space-y-2">
                {poll.options.map((opt) => {
                  const pct = totalVotes > 0 ? Math.round((opt.votes / totalVotes) * 100) : 0
                  return (
                    <div
                      key={opt.id}
                      className="relative overflow-hidden border border-border px-3.5 py-2.5"
                    >
                      <div
                        className="pointer-events-none absolute inset-y-0 left-0 w-full bg-primary/15 transition-transform duration-300"
                        style={{
                          transform: `scaleX(${pct / 100})`,
                          transformOrigin: "left center",
                        }}
                      />
                      <div className="relative flex items-center justify-between gap-3 text-sm">
                        <span className="font-medium text-foreground">{opt.text}</span>
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                          {opt.votes} ({pct}%)
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Closing date & quick moderation controls */}
            <div className="border-t border-border pt-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-end gap-2">
                <div className="flex-1 space-y-1.5">
                  <Label
                    htmlFor="admin-poll-ends-at"
                    className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
                  >
                    <CalendarClock className="size-3.5" />
                    Fecha y hora de cierre (opcional)
                  </Label>
                  <Input
                    id="admin-poll-ends-at"
                    type="datetime-local"
                    value={endsAtInput}
                    onChange={(e) => setEndsAtInput(e.target.value)}
                    disabled={isBusy}
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleSaveEndsAt}
                  disabled={isBusy}
                >
                  {isBusy ? <Loader2 className="size-4 animate-spin" /> : "Guardar cierre"}
                </Button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  {isClosed ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isBusy}
                      onClick={() => patchPoll({ reopen: true }, "Encuesta reabierta")}
                    >
                      <RotateCcw className="mr-1.5 size-3.5" />
                      Reabrir encuesta
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isBusy}
                      onClick={() => patchPoll({ closeNow: true }, "Encuesta cerrada")}
                    >
                      <Lock className="mr-1.5 size-3.5" />
                      Cerrar ahora
                    </Button>
                  )}
                </div>

                {!confirmDelete ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    disabled={isBusy}
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 className="mr-1.5 size-3.5" />
                    Eliminar encuesta
                  </Button>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-destructive">¿Eliminar encuesta y votos?</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={isBusy}
                      onClick={() => patchPoll(null, "Encuesta eliminada")}
                    >
                      Confirmar
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={isBusy}
                      onClick={() => setConfirmDelete(false)}
                    >
                      Cancelar
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : showBuilder ? (
          <form onSubmit={handleCreatePoll} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="admin-new-poll-question">Pregunta</Label>
              <Input
                id="admin-new-poll-question"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="¿Qué te gustaría preguntar a la comunidad?"
                maxLength={200}
                disabled={isBusy}
              />
            </div>

            <div className="space-y-2">
              <Label>Opciones (2 a 6)</Label>
              {options.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <Input
                    value={opt}
                    onChange={(e) =>
                      setOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                    }
                    placeholder={`Opción ${idx + 1}`}
                    maxLength={100}
                    disabled={isBusy}
                  />
                  {options.length > 2 && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      onClick={() => setOptions((prev) => prev.filter((_, i) => i !== idx))}
                      disabled={isBusy}
                      aria-label={`Eliminar opción ${idx + 1}`}
                    >
                      <X className="size-4" />
                    </Button>
                  )}
                </div>
              ))}
              {options.length < 6 && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="px-0 text-primary"
                  onClick={() => setOptions((prev) => [...prev, ""])}
                  disabled={isBusy}
                >
                  <Plus className="mr-1 size-3.5" />
                  Añadir opción
                </Button>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="flex items-center gap-2 text-sm cursor-pointer self-end pb-2">
                <input
                  type="checkbox"
                  checked={multiple}
                  onChange={(e) => setMultiple(e.target.checked)}
                  disabled={isBusy}
                  className="size-4"
                />
                Permitir respuestas múltiples
              </label>
              <div className="space-y-1.5">
                <Label htmlFor="admin-new-poll-ends-at" className="text-xs">
                  Fecha de cierre (opcional)
                </Label>
                <Input
                  id="admin-new-poll-ends-at"
                  type="datetime-local"
                  value={newEndsAt}
                  onChange={(e) => setNewEndsAt(e.target.value)}
                  disabled={isBusy}
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <Button
                type="button"
                variant="ghost"
                disabled={isBusy}
                onClick={() => {
                  setShowBuilder(false)
                  setError(null)
                }}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={isBusy}>
                {isBusy ? (
                  <>
                    <Loader2 className="mr-2 size-4 animate-spin" />
                    Creando...
                  </>
                ) : (
                  "Crear encuesta"
                )}
              </Button>
            </div>
          </form>
        ) : null}
      </CardContent>
    </Card>
  )
}
