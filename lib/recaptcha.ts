const SITEVERIFY_URL = "https://www.google.com/recaptcha/api/siteverify"
const VERIFY_TIMEOUT_MS = 8000

export type RecaptchaMode = "auto" | "enterprise" | "v3"

export interface PublicRecaptchaConfig {
  enabled: boolean
  siteKey: string | null
  mode: RecaptchaMode
}

export interface RecaptchaResult {
  success: boolean
  score?: number
  action?: string
  hostname?: string
  reason?: string
}

// Score mínimo aceptado (0.0 = bot, 1.0 = humano).
// Default 0.3 para evitar falsos positivos con usuarios en modo incógnito/VPN.
// Ajustable sin redeploy vía RECAPTCHA_MIN_SCORE (ej. "0.5").
function getMinScore(): number {
  const raw = Number(process.env.RECAPTCHA_MIN_SCORE)
  return Number.isFinite(raw) && raw >= 0 && raw <= 1 ? raw : 0.3
}

function getConfiguredSiteKey(): string | null {
  const key = (
    process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY ||
    process.env.RECAPTCHA_SITE_KEY ||
    ""
  ).trim()
  return key || null
}

function getConfiguredSecretKey(): string | null {
  const key = (process.env.RECAPTCHA_SECRET_KEY || "").trim()
  return key || null
}

function getEnterpriseConfig(): { projectId: string; apiKey: string } | null {
  const projectId = (process.env.RECAPTCHA_ENTERPRISE_PROJECT_ID || "").trim()
  const apiKey = (process.env.RECAPTCHA_ENTERPRISE_API_KEY || "").trim()
  if (projectId && apiKey) {
    return { projectId, apiKey }
  }
  return null
}

export function getRecaptchaMode(): RecaptchaMode {
  const raw = (
    process.env.NEXT_PUBLIC_RECAPTCHA_MODE ||
    process.env.RECAPTCHA_MODE ||
    ""
  )
    .trim()
    .toLowerCase()

  if (raw === "enterprise" || raw === "v3") {
    return raw
  }
  if (getEnterpriseConfig()) {
    return "enterprise"
  }
  return "auto"
}

/**
 * Configuración pública segura para el navegador (nunca incluye claves secretas).
 */
export function getPublicRecaptchaConfig(): PublicRecaptchaConfig {
  const siteKey = getConfiguredSiteKey()
  const hasVerifier = Boolean(getConfiguredSecretKey() || getEnterpriseConfig())
  const enabled = Boolean(siteKey && hasVerifier)

  return {
    enabled,
    siteKey: enabled ? siteKey : null,
    mode: getRecaptchaMode(),
  }
}

async function verifyViaEnterpriseApi(
  token: string,
  siteKey: string,
  expectedAction: string | undefined,
  enterprise: { projectId: string; apiKey: string }
): Promise<RecaptchaResult> {
  const url = `https://recaptchaenterprise.googleapis.com/v1/projects/${encodeURIComponent(
    enterprise.projectId
  )}/assessments?key=${encodeURIComponent(enterprise.apiKey)}`

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      event: {
        token,
        siteKey,
        ...(expectedAction ? { expectedAction } : {}),
      },
    }),
    signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
  })

  if (!response.ok) {
    console.error(`[reCAPTCHA] Enterprise API returned HTTP ${response.status}`)
    return { success: true, reason: "verify_unavailable" }
  }

  const data = (await response.json()) as {
    tokenProperties?: {
      valid?: boolean
      invalidReason?: string
      action?: string
      hostname?: string
    }
    riskAnalysis?: {
      score?: number
      reasons?: string[]
    }
  }

  const props = data.tokenProperties
  const score = data.riskAnalysis?.score

  if (!props?.valid) {
    return {
      success: false,
      score,
      action: props?.action,
      hostname: props?.hostname,
      reason: props?.invalidReason || "invalid_token",
    }
  }

  if (expectedAction && props.action && props.action !== expectedAction) {
    return {
      success: false,
      score,
      action: props.action,
      hostname: props.hostname,
      reason: "action_mismatch",
    }
  }

  if (typeof score === "number" && score < getMinScore()) {
    return {
      success: false,
      score,
      action: props.action,
      hostname: props.hostname,
      reason: "low_score",
    }
  }

  return {
    success: true,
    score,
    action: props.action,
    hostname: props.hostname,
  }
}

async function verifyViaSiteverify(
  token: string,
  secret: string,
  expectedAction?: string
): Promise<RecaptchaResult> {
  const response = await fetch(SITEVERIFY_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ secret, response: token }),
    signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
  })

  if (!response.ok) {
    console.error(`[reCAPTCHA] siteverify returned HTTP ${response.status}`)
    return { success: true, reason: "verify_unavailable" }
  }

  const data = (await response.json()) as {
    success: boolean
    score?: number
    action?: string
    hostname?: string
    "error-codes"?: string[]
  }

  if (!data.success) {
    const codes = data["error-codes"] || []
    return {
      success: false,
      hostname: data.hostname,
      action: data.action,
      reason: codes.join(",") || "invalid_token",
    }
  }

  if (typeof data.score === "number" && data.score < getMinScore()) {
    return {
      success: false,
      score: data.score,
      action: data.action,
      hostname: data.hostname,
      reason: "low_score",
    }
  }

  if (expectedAction && data.action && data.action !== expectedAction) {
    return {
      success: false,
      score: data.score,
      action: data.action,
      hostname: data.hostname,
      reason: "action_mismatch",
    }
  }

  return {
    success: true,
    score: data.score,
    action: data.action,
    hostname: data.hostname,
  }
}

/**
 * Verifica un token de reCAPTCHA en el servidor.
 * - Si no hay claves configuradas (o falta la site key pública del par), se omite la verificación
 *   (permite desarrollo local y evita bloqueos totales por configuración incompleta).
 * - Soporta Google reCAPTCHA Enterprise Assessments API y el endpoint estándar siteverify.
 */
export async function verifyRecaptcha(
  token: string | null | undefined,
  expectedAction?: string
): Promise<RecaptchaResult> {
  const siteKey = getConfiguredSiteKey()
  const secret = getConfiguredSecretKey()
  const enterprise = getEnterpriseConfig()

  if (!secret && !enterprise) {
    return { success: true, reason: "not_configured" }
  }

  if (!siteKey) {
    console.error(
      "[reCAPTCHA] Misconfiguration: server secret/API key is set, but NEXT_PUBLIC_RECAPTCHA_SITE_KEY is missing. Skipping verification until both keys are configured."
    )
    return { success: true, reason: "missing_site_key_config" }
  }

  if (!token || typeof token !== "string" || !token.trim()) {
    return { success: false, reason: "missing_token" }
  }

  try {
    if (enterprise) {
      return await verifyViaEnterpriseApi(token.trim(), siteKey, expectedAction, enterprise)
    }
    return await verifyViaSiteverify(token.trim(), secret!, expectedAction)
  } catch (error) {
    // Fail-open ante fallo de red de Google para no bloquear registros legítimos
    console.error("[reCAPTCHA] Verification request failed:", error)
    return { success: true, reason: "verify_unavailable" }
  }
}
