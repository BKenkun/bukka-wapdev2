import type {
  MegamenuPerformer,
  MegamenuPerformerFreshnessRule,
  MegamenuPerformerSource,
} from "@/types/megamenu"

export const MEGAMENU_PERFORMER_SOURCES = [
  "MANUAL",
  "AUTO_RECENT_OR_RANDOM",
] as const satisfies readonly MegamenuPerformerSource[]

export const MEGAMENU_FRESHNESS_RULES = [
  "DAYS_3",
  "DAYS_7",
  "DAYS_14",
  "UNTIL_NEXT_SCHEDULED",
  "LATEST_VIDEO_3D",
  "ALWAYS_RANDOM",
] as const satisfies readonly MegamenuPerformerFreshnessRule[]

export interface FreshnessRuleOption {
  value: MegamenuPerformerFreshnessRule
  label: string
  description: string
}

export const FRESHNESS_RULE_OPTIONS: FreshnessRuleOption[] = [
  {
    value: "DAYS_3",
    label: "3 días desde su lanzamiento (Recomendado)",
    description:
      "Fija la última actriz publicada durante 3 días. Pasado ese tiempo, muestra una actriz publicada diferente al azar cada vez que se abre el menú.",
  },
  {
    value: "DAYS_7",
    label: "7 días (igual que la etiqueta NEW)",
    description:
      "Sincronizado con la duración de la etiqueta NEW. Mantiene destacada a la última actriz lanzada durante 7 días antes de pasar a rotación aleatoria.",
  },
  {
    value: "DAYS_14",
    label: "14 días desde su lanzamiento",
    description:
      "Da dos semanas completas de visibilidad a la última actriz publicada y luego activa la rotación aleatoria.",
  },
  {
    value: "UNTIL_NEXT_SCHEDULED",
    label: "Hasta la siguiente actriz programada",
    description:
      "Fija la última actriz publicada mientras haya un próximo estreno Coming Soon en calendario. Si no hay ninguno programado, usa un respaldo de 7 días.",
  },
  {
    value: "LATEST_VIDEO_3D",
    label: "Novedad de actriz o último vídeo (3 días)",
    description:
      "Prioriza la última actriz lanzada en los últimos 3 días; si no hubo debut, fija la protagonista del último vídeo estrenado en los últimos 3 días; si no, rota al azar.",
  },
  {
    value: "ALWAYS_RANDOM",
    label: "Siempre aleatoria",
    description:
      "No fija ninguna novedad por fecha: muestra una actriz publicada distinta al azar cada vez que se abre el menú de Videos.",
  },
]

const DAY_MS = 24 * 60 * 60 * 1000
const SCHEDULED_FALLBACK_DAYS = 7

export function normalizePerformerSource(value?: string | null): MegamenuPerformerSource {
  return value === "AUTO_RECENT_OR_RANDOM" ? "AUTO_RECENT_OR_RANDOM" : "MANUAL"
}

export function normalizeFreshnessRule(value?: string | null): MegamenuPerformerFreshnessRule {
  if (
    value === "DAYS_3" ||
    value === "DAYS_7" ||
    value === "DAYS_14" ||
    value === "UNTIL_NEXT_SCHEDULED" ||
    value === "LATEST_VIDEO_3D" ||
    value === "ALWAYS_RANDOM"
  ) {
    return value
  }
  return "DAYS_3"
}

/**
 * Identifies whether a header navigation item corresponds to the Videos megamenu.
 */
export function isVideosMegamenuItem(item: { label?: string | null; url?: string | null }): boolean {
  const normalizedUrl = (item.url || "").trim().toLowerCase()
  if (normalizedUrl === "/videos" || normalizedUrl === "/video" || normalizedUrl.startsWith("/videos/")) {
    return true
  }
  const normalizedLabel = (item.label || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
  return normalizedLabel === "video" || normalizedLabel === "videos"
}

function parseMs(value?: string | Date | null): number | null {
  if (!value) return null
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime()
  return Number.isNaN(ms) ? null : ms
}

export interface AutoPerformerResolutionInput {
  publishedPerformers: MegamenuPerformer[]
  hasUpcomingScheduledPerformer: boolean
  latestRecentVideoPerformerId?: string | null
  rule: MegamenuPerformerFreshnessRule
  nowMs?: number
}

export interface AutoPerformerResolutionResult {
  mode: "pinned" | "random"
  pinnedPerformer: MegamenuPerformer | null
  pinnedUntilMs: number | null
  reason: "recent_performer" | "until_next_scheduled" | "recent_video" | "random_pool"
  pool: MegamenuPerformer[]
}

/**
 * Pure resolver used by both SSR header hydration and Admin live preview.
 * Only considers published performers (never Coming Soon) and never treats
 * legacy performers with `releasedAt = null` as "recently launched".
 */
export function resolveAutoMegamenuPerformer({
  publishedPerformers,
  hasUpcomingScheduledPerformer,
  latestRecentVideoPerformerId,
  rule,
  nowMs = Date.now(),
}: AutoPerformerResolutionInput): AutoPerformerResolutionResult {
  const eligible = publishedPerformers.filter((p) => !p.comingSoon)

  if (eligible.length === 0) {
    return {
      mode: "random",
      pinnedPerformer: null,
      pinnedUntilMs: null,
      reason: "random_pool",
      pool: [],
    }
  }

  if (rule === "ALWAYS_RANDOM") {
    return {
      mode: "random",
      pinnedPerformer: null,
      pinnedUntilMs: null,
      reason: "random_pool",
      pool: eligible,
    }
  }

  // Find the most recently released published performer with an explicit releasedAt in the past
  let latestReleased: { performer: MegamenuPerformer; releasedMs: number } | null = null
  for (const performer of eligible) {
    const releasedMs = parseMs(performer.releasedAt)
    if (releasedMs === null || releasedMs > nowMs) continue
    if (!latestReleased || releasedMs > latestReleased.releasedMs) {
      latestReleased = { performer, releasedMs }
    }
  }

  if (rule === "DAYS_3" || rule === "DAYS_7" || rule === "DAYS_14") {
    const days = rule === "DAYS_3" ? 3 : rule === "DAYS_7" ? 7 : 14
    const windowMs = days * DAY_MS

    if (latestReleased && nowMs - latestReleased.releasedMs <= windowMs) {
      return {
        mode: "pinned",
        pinnedPerformer: latestReleased.performer,
        pinnedUntilMs: latestReleased.releasedMs + windowMs,
        reason: "recent_performer",
        pool: [],
      }
    }

    return {
      mode: "random",
      pinnedPerformer: null,
      pinnedUntilMs: null,
      reason: "random_pool",
      pool: eligible,
    }
  }

  if (rule === "UNTIL_NEXT_SCHEDULED") {
    if (latestReleased) {
      if (hasUpcomingScheduledPerformer) {
        return {
          mode: "pinned",
          pinnedPerformer: latestReleased.performer,
          pinnedUntilMs: null,
          reason: "until_next_scheduled",
          pool: [],
        }
      }

      const fallbackWindowMs = SCHEDULED_FALLBACK_DAYS * DAY_MS
      if (nowMs - latestReleased.releasedMs <= fallbackWindowMs) {
        return {
          mode: "pinned",
          pinnedPerformer: latestReleased.performer,
          pinnedUntilMs: latestReleased.releasedMs + fallbackWindowMs,
          reason: "recent_performer",
          pool: [],
        }
      }
    }

    return {
      mode: "random",
      pinnedPerformer: null,
      pinnedUntilMs: null,
      reason: "random_pool",
      pool: eligible,
    }
  }

  // rule === "LATEST_VIDEO_3D"
  const videoWindowMs = 3 * DAY_MS
  if (latestReleased && nowMs - latestReleased.releasedMs <= videoWindowMs) {
    return {
      mode: "pinned",
      pinnedPerformer: latestReleased.performer,
      pinnedUntilMs: latestReleased.releasedMs + videoWindowMs,
      reason: "recent_performer",
      pool: [],
    }
  }

  if (latestRecentVideoPerformerId) {
    const videoStar = eligible.find((p) => p.id === latestRecentVideoPerformerId)
    if (videoStar) {
      return {
        mode: "pinned",
        pinnedPerformer: videoStar,
        pinnedUntilMs: null,
        reason: "recent_video",
        pool: [],
      }
    }
  }

  return {
    mode: "random",
    pinnedPerformer: null,
    pinnedUntilMs: null,
    reason: "random_pool",
    pool: eligible,
  }
}
