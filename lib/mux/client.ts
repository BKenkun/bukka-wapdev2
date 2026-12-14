import Mux from "@mux/mux-node"

const muxTokenId = process.env.MUX_TOKEN_ID?.trim()
const muxTokenSecret = process.env.MUX_TOKEN_SECRET?.trim()

// Configurar cliente Mux
export const mux = new Mux({
  tokenId: muxTokenId,
  tokenSecret: muxTokenSecret,
})

// Helper para leer credenciales de firma JWT dinámicamente en runtime
function getMuxSigningCredentials(): { keyId: string; keySecret: string } | null {
  const keyId = process.env.MUX_SIGNING_KEY_ID?.trim()
  const rawSecret = process.env.MUX_SIGNING_KEY_PRIVATE?.trim()
  if (!keyId || !rawSecret) {
    return null
  }
  const keySecret = rawSecret.includes("\\n") ? rawSecret.replace(/\\n/g, "\n") : rawSecret
  return { keyId, keySecret }
}

/**
 * Indica si las claves de firma JWT de Mux están configuradas en el entorno.
 */
export function isMuxSigningConfigured(): boolean {
  return getMuxSigningCredentials() !== null
}

export interface CreateUploadResult {
  uploadUrl: string
  uploadId: string
}

/**
 * Crea un nuevo upload para subir un video a Mux
 */
export async function createMuxUpload(): Promise<CreateUploadResult> {
  const upload = await mux.video.uploads.create({
    cors_origin: process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
    new_asset_settings: {
      playback_policy: ["signed"], // URLs firmadas para protección
      encoding_tier: "smart",
      master_access: "temporary", // Permite descargas temporales
      mp4_support: "capped-1080p", // Habilita rendition MP4 capped-1080p para descarga
    },
  })

  return {
    uploadUrl: upload.url,
    uploadId: upload.id,
  }
}

/**
 * Obtiene información de un asset de Mux
 */
export async function getMuxAsset(assetId: string) {
  return await mux.video.assets.retrieve(assetId)
}

/**
 * Elimina un asset de Mux
 */
export async function deleteMuxAsset(assetId: string) {
  return await mux.video.assets.delete(assetId)
}

/**
 * Genera una URL de playback firmada para un video
 */
export async function getSignedPlaybackUrl(
  playbackId: string,
  userId?: string
): Promise<string> {
  const creds = getMuxSigningCredentials()
  if (!creds) {
    throw new Error("MUX_SIGNING_KEY_ID or MUX_SIGNING_KEY_PRIVATE not configured")
  }

  // Crear JWT para playback firmado
  const token = await mux.jwt.signPlaybackId(playbackId, {
    keyId: creds.keyId,
    keySecret: creds.keySecret,
    type: "video",
    expiration: "30m",
    params: {
      // Metadatos opcionales para analytics
      ...(userId && { viewer_id: userId }),
    },
  })

  return `https://stream.mux.com/${playbackId}.m3u8?token=${token}`
}

/**
 * Resoluciones máximas soportadas por Mux
 */
export type MuxMaxResolution = "720p" | "1080p" | "1440p" | "2160p"

/**
 * Convierte el formato de calidad del plan a formato Mux
 */
export function planQualityToMuxResolution(quality: string): MuxMaxResolution {
  switch (quality.toLowerCase()) {
    case "4k":
    case "2160p":
      return "2160p"
    case "1440p":
      return "1440p"
    case "1080p":
      return "1080p"
    case "720p":
    default:
      return "720p"
  }
}

/**
 * Genera un token de playback para el reproductor con restricción de calidad
 */
export async function getPlaybackToken(
  playbackId: string,
  userId?: string,
  maxResolution?: MuxMaxResolution
): Promise<string> {
  const creds = getMuxSigningCredentials()
  if (!creds) {
    throw new Error("MUX_SIGNING_KEY_ID or MUX_SIGNING_KEY_PRIVATE not configured")
  }

  return await mux.jwt.signPlaybackId(playbackId, {
    keyId: creds.keyId,
    keySecret: creds.keySecret,
    type: "video",
    expiration: "30m",
    params: {
      ...(userId && { viewer_id: userId }),
      // Restricción de resolución máxima basada en suscripción
      ...(maxResolution && { max_resolution: maxResolution }),
    },
  })
}

/**
 * Genera un token para thumbnails firmados
 */
export async function getThumbnailToken(playbackId: string): Promise<string> {
  const creds = getMuxSigningCredentials()
  if (!creds) {
    throw new Error("MUX_SIGNING_KEY_ID or MUX_SIGNING_KEY_PRIVATE not configured")
  }

  return await mux.jwt.signPlaybackId(playbackId, {
    keyId: creds.keyId,
    keySecret: creds.keySecret,
    type: "thumbnail",
    expiration: "2h",
  })
}

/**
 * Opciones para personalizar el GIF animado
 */
export interface GifOptions {
  start?: number      // Tiempo de inicio en segundos
  end?: number        // Tiempo de fin en segundos
  fps?: number        // Frames por segundo (8-30)
  width?: number      // Ancho en pixels
}

/**
 * Genera un token para GIFs animados firmados
 */
export async function getGifToken(playbackId: string): Promise<string> {
  const creds = getMuxSigningCredentials()
  if (!creds) {
    throw new Error("MUX_SIGNING_KEY_ID or MUX_SIGNING_KEY_PRIVATE not configured")
  }

  return await mux.jwt.signPlaybackId(playbackId, {
    keyId: creds.keyId,
    keySecret: creds.keySecret,
    type: "gif",
    expiration: "2h",
  })
}

/**
 * Genera URL de thumbnail
 */
export function getThumbnailUrl(playbackId: string, token?: string): string {
  const baseUrl = `https://image.mux.com/${playbackId}/thumbnail.jpg`
  return token ? `${baseUrl}?token=${token}` : baseUrl
}

/**
 * Genera URL de GIF animado con opciones personalizables
 * @deprecated Usar getVideoPreviewUrl para mejor calidad
 */
export function getGifUrl(
  playbackId: string,
  token?: string,
  options?: GifOptions
): string {
  const params = new URLSearchParams()

  if (token) {
    params.set("token", token)
  }

  if (options?.start !== undefined) {
    params.set("start", options.start.toString())
  }

  if (options?.end !== undefined) {
    params.set("end", options.end.toString())
  }

  if (options?.fps !== undefined) {
    // Mux soporta fps entre 8 y 30
    const fps = Math.max(8, Math.min(30, options.fps))
    params.set("fps", fps.toString())
  }

  if (options?.width !== undefined) {
    params.set("width", options.width.toString())
  }

  const baseUrl = `https://image.mux.com/${playbackId}/animated.gif`
  const queryString = params.toString()

  return queryString ? `${baseUrl}?${queryString}` : baseUrl
}

/**
 * Indica si las claves de API de Mux están configuradas para consultar assets.
 */
export function isMuxApiConfigured(): boolean {
  return Boolean(process.env.MUX_TOKEN_ID?.trim() && process.env.MUX_TOKEN_SECRET?.trim())
}

/**
 * Genera URL de WebP animado de Mux (fallback universal que funciona incluso sin renditions MP4)
 */
export function getAnimatedWebpUrl(
  playbackId: string,
  token?: string,
  options?: GifOptions
): string {
  const params = new URLSearchParams()

  if (token) {
    params.set("token", token)
  }

  const start = Math.max(0, options?.start ?? 0)
  // Mux limita animated.webp/gif a un máximo de 10 segundos por clip
  const rawEnd = options?.end !== undefined ? options.end : start + 6
  const end = Math.max(start + 1, Math.min(rawEnd, start + 10))

  params.set("start", start.toString())
  params.set("end", end.toString())
  params.set("fps", Math.max(8, Math.min(30, options?.fps ?? 15)).toString())
  params.set("width", (options?.width ?? 640).toString())

  return `https://image.mux.com/${playbackId}/animated.webp?${params.toString()}`
}

export type MuxMp4PreviewQuality = "capped-1080p" | "low" | "medium" | "high"

/**
 * Genera URL de video MP4 para preview (mejor calidad que GIF)
 * Usa el rendition MP4 de Mux con token firmado.
 * Por defecto usa "capped-1080p" porque createMuxUpload() crea assets con mp4_support: "capped-1080p".
 */
export function getVideoPreviewUrl(
  playbackId: string,
  token?: string,
  quality: MuxMp4PreviewQuality = "capped-1080p"
): string {
  const baseUrl = `https://stream.mux.com/${playbackId}/${quality}.mp4`
  return token ? `${baseUrl}?token=${token}` : baseUrl
}

/**
 * Genera token para video MP4 (válido 2h para que los previews en hover no caduquen a los 5 minutos)
 */
export async function getVideoToken(playbackId: string): Promise<string> {
  const creds = getMuxSigningCredentials()
  if (!creds) {
    throw new Error("MUX_SIGNING_KEY_ID or MUX_SIGNING_KEY_PRIVATE not configured")
  }

  return await mux.jwt.signPlaybackId(playbackId, {
    keyId: creds.keyId,
    keySecret: creds.keySecret,
    type: "video",
    expiration: "2h",
  })
}

export interface ResolvedMuxPreview {
  previewUrl: string
  format: "mp4" | "image"
  quality: string
}

const RENDITION_CACHE_TTL_MS = 10 * 60 * 1000
const AUTH_BACKOFF_MS = 10 * 60 * 1000

const renditionCache = new Map<string, { mp4Name: string | null; checkedAt: number }>()
let muxApiAuthBackoffUntil = 0

function getMuxErrorStatus(error: unknown): number | null {
  if (!error || typeof error !== "object") return null
  const err = error as { status?: unknown; statusCode?: unknown; message?: unknown }
  if (typeof err.status === "number") return err.status
  if (typeof err.statusCode === "number") return err.statusCode
  if (typeof err.message === "string") {
    const match = /\b(401|403|404|429)\b/.exec(err.message)
    if (match) return Number(match[1])
  }
  return null
}

/**
 * Resuelve la mejor URL de preview realmente disponible en un asset de Mux:
 * 1. Consulta static_renditions del asset (si MUX_TOKEN_ID/SECRET existen y son válidos) para elegir el MP4 real
 *    (soporta tanto assets modernos capped-1080p.mp4 como legacy medium.mp4/low.mp4/high.mp4).
 * 2. Si el asset no tiene ningún MP4 estático listo, cae automáticamente a animated.webp firmado.
 * 3. Si la API de Mux devuelve 401/403 o no es accesible, aplica backoff y cae directamente a capped-1080p.mp4 firmado.
 */
export async function resolveMuxPreviewMedia(
  assetId: string | null | undefined,
  playbackId: string,
  options?: { start?: number; end?: number }
): Promise<ResolvedMuxPreview> {
  const now = Date.now()

  if (assetId && isMuxApiConfigured() && now >= muxApiAuthBackoffUntil) {
    const cached = renditionCache.get(assetId)
    let chosenName: string | null | undefined =
      cached && now - cached.checkedAt < RENDITION_CACHE_TTL_MS ? cached.mp4Name : undefined

    if (chosenName === undefined) {
      try {
        const asset = await getMuxAsset(assetId)
        const staticFiles = asset.static_renditions?.files ?? []
        const readyMp4s = staticFiles.filter(
          (f) => f.name?.endsWith(".mp4") && (f.status === "ready" || !f.status)
        )

        // Para hover previews preferimos archivos ligeros si existen (legacy standard), o capped-1080p.mp4
        const preferenceOrder = [
          "medium.mp4",
          "low.mp4",
          "capped-1080p.mp4",
          "high.mp4",
        ]

        const chosen =
          preferenceOrder
            .map((name) => readyMp4s.find((f) => f.name === name))
            .find((f): f is NonNullable<typeof f> => Boolean(f)) ?? readyMp4s[0]

        chosenName = chosen?.name ?? null
        renditionCache.set(assetId, { mp4Name: chosenName, checkedAt: now })
      } catch (error) {
        const status = getMuxErrorStatus(error)
        if (status === 401 || status === 403) {
          // Credenciales de API Mux inválidas o sin permiso para este entorno: evitar reintentos repetidos
          muxApiAuthBackoffUntil = Date.now() + AUTH_BACKOFF_MS
        }
        chosenName = undefined
      }
    }

    if (chosenName) {
      const token = await getVideoToken(playbackId)
      return {
        previewUrl: `https://stream.mux.com/${playbackId}/${chosenName}?token=${token}`,
        format: "mp4",
        quality: chosenName,
      }
    }

    if (chosenName === null) {
      // El asset existe pero no tiene renditions MP4 listos: usar animated.webp firmado
      const gifToken = await getGifToken(playbackId)
      return {
        previewUrl: getAnimatedWebpUrl(playbackId, gifToken, {
          start: options?.start,
          end: options?.end,
          fps: 15,
          width: 640,
        }),
        format: "image",
        quality: "animated.webp",
      }
    }
  }

  // Fallback directo si no se pudo consultar el asset: capped-1080p.mp4
  const token = await getVideoToken(playbackId)
  return {
    previewUrl: getVideoPreviewUrl(playbackId, token, "capped-1080p"),
    format: "mp4",
    quality: "capped-1080p.mp4",
  }
}

/**
 * Crea un clip de preview del video
 */
export async function createPreviewClip(
  assetId: string,
  startTime: number = 0,
  endTime: number = 30
) {
  // Mux no tiene una API directa para clips, pero podemos usar storyboards
  // o crear assets con input_url que referencien el tiempo
  // Por ahora retornamos info del asset para usar en el player
  const asset = await getMuxAsset(assetId)
  return {
    playbackId: asset.playback_ids?.[0]?.id,
    duration: asset.duration,
    previewStart: startTime,
    previewEnd: endTime,
  }
}

/**
 * Verifica el estado de un upload
 */
export async function getUploadStatus(uploadId: string) {
  const upload = await mux.video.uploads.retrieve(uploadId)
  return {
    status: upload.status,
    assetId: upload.asset_id,
  }
}
