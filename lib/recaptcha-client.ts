type RecaptchaMode = "auto" | "enterprise" | "v3"
type ScriptFlavor = "enterprise" | "v3"

interface GrecaptchaApi {
  ready: (cb: () => void) => void
  execute: (siteKey: string, opts: { action: string }) => Promise<string>
}

declare global {
  interface Window {
    grecaptcha?: Partial<GrecaptchaApi> & {
      enterprise?: GrecaptchaApi
    }
  }
}

interface ClientRecaptchaConfig {
  enabled: boolean
  siteKey: string | null
  mode: RecaptchaMode
}

const BUILD_SITE_KEY = (process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY || "").trim() || null
const BUILD_MODE_RAW = (process.env.NEXT_PUBLIC_RECAPTCHA_MODE || "").trim().toLowerCase()
const BUILD_MODE: RecaptchaMode =
  BUILD_MODE_RAW === "enterprise" || BUILD_MODE_RAW === "v3" ? BUILD_MODE_RAW : "auto"

const SCRIPT_TIMEOUT_MS = 8000

let runtimeConfigPromise: Promise<ClientRecaptchaConfig> | null = null
let cachedConfig: ClientRecaptchaConfig | null = null
const scriptPromises: Partial<Record<ScriptFlavor, Promise<void>>> = {}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out`)), ms)
    promise.then(
      (val) => {
        clearTimeout(timer)
        resolve(val)
      },
      (err) => {
        clearTimeout(timer)
        reject(err)
      }
    )
  })
}

async function resolveClientConfig(): Promise<ClientRecaptchaConfig> {
  if (cachedConfig) return cachedConfig

  if (BUILD_SITE_KEY) {
    cachedConfig = {
      enabled: true,
      siteKey: BUILD_SITE_KEY,
      mode: BUILD_MODE,
    }
    return cachedConfig
  }

  if (typeof window === "undefined") {
    return { enabled: false, siteKey: null, mode: BUILD_MODE }
  }

  if (!runtimeConfigPromise) {
    runtimeConfigPromise = fetch("/api/recaptcha/config", {
      method: "GET",
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) {
          return { enabled: false, siteKey: null, mode: BUILD_MODE }
        }
        const data = (await res.json()) as Partial<ClientRecaptchaConfig>
        const mode: RecaptchaMode =
          data.mode === "enterprise" || data.mode === "v3" ? data.mode : "auto"
        const siteKey = typeof data.siteKey === "string" && data.siteKey.trim() ? data.siteKey.trim() : null
        const resolved: ClientRecaptchaConfig = {
          enabled: Boolean(data.enabled && siteKey),
          siteKey: data.enabled ? siteKey : null,
          mode,
        }
        cachedConfig = resolved
        return resolved
      })
      .catch(() => {
        runtimeConfigPromise = null
        return { enabled: false, siteKey: null, mode: BUILD_MODE }
      })
  }

  return runtimeConfigPromise
}

function getApiForFlavor(flavor: ScriptFlavor): GrecaptchaApi | null {
  if (typeof window === "undefined" || !window.grecaptcha) return null
  if (flavor === "enterprise") {
    const ent = window.grecaptcha.enterprise
    return ent && typeof ent.ready === "function" && typeof ent.execute === "function" ? ent : null
  }
  const v3 = window.grecaptcha
  return typeof v3.ready === "function" && typeof v3.execute === "function"
    ? (v3 as GrecaptchaApi)
    : null
}

function loadRecaptchaScript(siteKey: string, flavor: ScriptFlavor): Promise<void> {
  if (getApiForFlavor(flavor)) {
    return Promise.resolve()
  }

  const existing = scriptPromises[flavor]
  if (existing) return existing

  const promise = withTimeout(
    new Promise<void>((resolve, reject) => {
      if (typeof window === "undefined") {
        reject(new Error("reCAPTCHA only available in the browser"))
        return
      }

      // Remove any previously failed script of another flavor to prevent global conflicts
      document
        .querySelectorAll<HTMLScriptElement>("script[data-recaptcha-flavor]")
        .forEach((el) => {
          if (el.dataset.recaptchaFlavor !== flavor) {
            el.remove()
          }
        })

      const script = document.createElement("script")
      script.dataset.recaptchaFlavor = flavor
      script.src =
        flavor === "enterprise"
          ? `https://www.google.com/recaptcha/enterprise.js?render=${encodeURIComponent(siteKey)}`
          : `https://www.google.com/recaptcha/api.js?render=${encodeURIComponent(siteKey)}`
      script.async = true
      script.defer = true
      script.onload = () => resolve()
      script.onerror = () => {
        script.remove()
        delete scriptPromises[flavor]
        reject(new Error(`Failed to load reCAPTCHA (${flavor}) script`))
      }
      document.head.appendChild(script)
    }),
    SCRIPT_TIMEOUT_MS,
    `reCAPTCHA ${flavor} script load`
  ).catch((err) => {
    delete scriptPromises[flavor]
    throw err
  })

  scriptPromises[flavor] = promise
  return promise
}

async function executeFlavor(
  siteKey: string,
  flavor: ScriptFlavor,
  action: string
): Promise<string> {
  await loadRecaptchaScript(siteKey, flavor)

  const api = getApiForFlavor(flavor)
  if (!api) {
    throw new Error(`reCAPTCHA ${flavor} API not initialized`)
  }

  await withTimeout(
    new Promise<void>((resolve) => api.ready(() => resolve())),
    SCRIPT_TIMEOUT_MS,
    `reCAPTCHA ${flavor} ready`
  )

  const token = await withTimeout(
    api.execute(siteKey, { action }),
    SCRIPT_TIMEOUT_MS,
    `reCAPTCHA ${flavor} execute`
  )

  if (!token || typeof token !== "string") {
    throw new Error(`reCAPTCHA ${flavor} returned empty token`)
  }

  return token
}

/**
 * Precarga el script de reCAPTCHA antes de que el usuario envíe el formulario
 * para que Google recoja telemetría legítima y no devuelva puntuaciones bajas.
 */
export async function preloadRecaptcha(): Promise<void> {
  if (typeof window === "undefined") return
  try {
    const config = await resolveClientConfig()
    if (!config.enabled || !config.siteKey) return

    const preferredFlavor: ScriptFlavor = config.mode === "v3" ? "v3" : "enterprise"
    await loadRecaptchaScript(config.siteKey, preferredFlavor)
  } catch {
    // Non-fatal during preload; getRecaptchaToken will retry / fall back on submit.
  }
}

/**
 * Obtiene un token de reCAPTCHA para la acción indicada.
 * - Si NEXT_PUBLIC_RECAPTCHA_SITE_KEY no se inyectó en build, la obtiene en runtime desde /api/recaptcha/config.
 * - En modo "auto", intenta Enterprise y, si falla, hace fallback automático a reCAPTCHA v3 estándar.
 */
export async function getRecaptchaToken(action: string): Promise<string | null> {
  const config = await resolveClientConfig()
  if (!config.enabled || !config.siteKey) return null

  const flavorsToTry: ScriptFlavor[] =
    config.mode === "v3"
      ? ["v3"]
      : config.mode === "enterprise"
        ? ["enterprise"]
        : ["enterprise", "v3"]

  for (const flavor of flavorsToTry) {
    try {
      return await executeFlavor(config.siteKey, flavor, action)
    } catch (error) {
      console.warn(`[reCAPTCHA] ${flavor} attempt failed:`, error)
    }
  }

  return null
}
