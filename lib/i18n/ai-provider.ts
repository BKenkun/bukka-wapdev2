import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai"
import { LOCALE_META, type AppLocale } from "./config"
import type { TranslatableFieldFormat } from "./content-types"

export type AiTranslationProviderId = "ollama" | "gemini" | "openai-compatible"

export interface AiProviderStatus {
  configured: boolean
  activeProvider: AiTranslationProviderId | null
  model: string | null
  availableProviders: AiTranslationProviderId[]
}

export interface TranslationFieldInput {
  key: string
  text: string
  format: TranslatableFieldFormat
}

export interface AiTranslationResult {
  translations: Record<string, string>
  provider: AiTranslationProviderId
  model: string
}

export class TranslationProviderUnavailableError extends Error {
  readonly code = "TRANSLATION_PROVIDER_UNCONFIGURED"
  constructor(message = "AI translation provider is not configured on the server.") {
    super(message)
    this.name = "TranslationProviderUnavailableError"
  }
}

export class TranslationProviderError extends Error {
  readonly statusCode: number
  readonly code: string
  constructor(message: string, statusCode = 502, code = "TRANSLATION_PROVIDER_ERROR") {
    super(message)
    this.name = "TranslationProviderError"
    this.statusCode = statusCode
    this.code = code
  }
}

const DEFAULT_OLLAMA_MODEL = "qwen2.5:7b"
const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen"
const DEFAULT_OPENAI_COMPAT_MODEL = "gpt-4o-mini"

function getTimeoutMs(): number {
  const parsed = Number.parseInt(process.env.AI_TRANSLATION_TIMEOUT_MS || "", 10)
  if (Number.isFinite(parsed) && parsed >= 3000 && parsed <= 120000) {
    return parsed
  }
  return 25000
}

function getValidatedEnvBaseUrl(envValue: string | undefined): string | null {
  if (!envValue) return null
  const trimmed = envValue.trim().replace(/\/+$/, "")
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null
    }
    return trimmed
  } catch {
    return null
  }
}

export function getAiTranslationProviderStatus(): AiProviderStatus {
  const ollamaUrl = getValidatedEnvBaseUrl(process.env.OLLAMA_BASE_URL)
  const geminiKey = process.env.GEMINI_API_KEY?.trim() || ""
  const openAiUrl = getValidatedEnvBaseUrl(process.env.OPENAI_COMPAT_BASE_URL)
  const openAiKey = process.env.OPENAI_COMPAT_API_KEY?.trim() || ""

  const availableProviders: AiTranslationProviderId[] = []
  if (ollamaUrl) availableProviders.push("ollama")
  if (geminiKey) availableProviders.push("gemini")
  if (openAiUrl && openAiKey) availableProviders.push("openai-compatible")

  const preferred = (process.env.AI_TRANSLATION_PROVIDER || "auto").trim().toLowerCase()

  let activeProvider: AiTranslationProviderId | null = null
  if (preferred === "ollama" && ollamaUrl) {
    activeProvider = "ollama"
  } else if (preferred === "gemini" && geminiKey) {
    activeProvider = "gemini"
  } else if (preferred === "openai-compatible" && openAiUrl && openAiKey) {
    activeProvider = "openai-compatible"
  } else if (preferred === "auto") {
    activeProvider = availableProviders[0] ?? null
  }

  let model: string | null = null
  if (activeProvider === "ollama") {
    model = process.env.OLLAMA_MODEL?.trim() || DEFAULT_OLLAMA_MODEL
  } else if (activeProvider === "gemini") {
    model = process.env.GEMINI_TRANSLATION_MODEL?.trim() || DEFAULT_GEMINI_MODEL
  } else if (activeProvider === "openai-compatible") {
    model = process.env.OPENAI_COMPAT_MODEL?.trim() || DEFAULT_OPENAI_COMPAT_MODEL
  }

  return {
    configured: activeProvider !== null,
    activeProvider,
    model,
    availableProviders,
  }
}

function buildSystemPrompt(
  targetLocale: AppLocale,
  isUgc: boolean,
  hasHtmlFields: boolean
): string {
  const targetLangName = LOCALE_META[targetLocale]?.nativeName || targetLocale
  const rules = [
    `You are a professional website localization translator for Bukkakery.`,
    `Translate every field value in the provided JSON object into natural, idiomatic ${targetLangName} (locale code: "${targetLocale}").`,
    `Return ONLY a valid JSON object with the exact same keys as the input JSON object. Do not wrap in markdown code fences and do not add commentary.`,
    `Preserve brand names (such as "Bukkakery"), performer/stage names, @usernames, #hashtags, URLs, emails, and numeric values verbatim unless translation is strictly appropriate.`,
    isUgc
      ? `The input is user-generated community content and may already be written in ${targetLangName} or another language. If a field is already written in ${targetLangName}, return it unchanged.`
      : `Maintain the editorial tone, formatting, line breaks, and conciseness of the original copy.`,
  ]

  if (hasHtmlFields) {
    rules.push(
      `For fields marked as HTML, preserve all safe HTML tags (such as <p>, <h2>, <h3>, <strong>, <em>, <ul>, <ol>, <li>, <blockquote>, <br>, <a>) and their href/attributes intact; translate only the human-readable text inside tags. Never add <script> or event handler attributes.`
    )
  }

  return rules.join("\n")
}

function buildUserPayload(fields: TranslationFieldInput[]): string {
  const htmlKeys = fields.filter((f) => f.format === "html").map((f) => f.key)
  const inputObj: Record<string, string> = {}
  for (const field of fields) {
    inputObj[field.key] = field.text
  }

  const header =
    htmlKeys.length > 0
      ? `HTML fields (preserve tags): ${htmlKeys.join(", ")}\nInput JSON:\n`
      : `Input JSON:\n`

  return `${header}${JSON.stringify(inputObj)}`
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const trimmed = raw.trim()
  // Strip optional markdown code fences if a local LLM includes them
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim()

  try {
    const parsed = JSON.parse(unfenced)
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    // Try extracting the outermost JSON object block
    const firstBrace = unfenced.indexOf("{")
    const lastBrace = unfenced.lastIndexOf("}")
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      const candidate = unfenced.slice(firstBrace, lastBrace + 1)
      const parsed = JSON.parse(candidate)
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>
      }
    }
  }

  throw new TranslationProviderError("AI provider returned an invalid JSON translation payload.")
}

function validateTranslations(
  parsed: Record<string, unknown>,
  fields: TranslationFieldInput[]
): Record<string, string> {
  const result: Record<string, string> = {}
  for (const field of fields) {
    const value = parsed[field.key]
    if (typeof value !== "string" || !value.trim()) {
      throw new TranslationProviderError(
        `AI provider response missing translated field "${field.key}".`
      )
    }
    result[field.key] = value.trim()
  }
  return result
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new TranslationProviderError("AI translation provider timed out.", 504, "TRANSLATION_TIMEOUT")
    }
    throw new TranslationProviderError(
      `AI translation provider unreachable: ${error instanceof Error ? error.message : "network error"}`,
      502,
      "TRANSLATION_NETWORK_ERROR"
    )
  } finally {
    clearTimeout(timer)
  }
}

async function translateViaOllama(
  fields: TranslationFieldInput[],
  targetLocale: AppLocale,
  isUgc: boolean,
  model: string
): Promise<Record<string, string>> {
  const baseUrl = getValidatedEnvBaseUrl(process.env.OLLAMA_BASE_URL)
  if (!baseUrl) {
    throw new TranslationProviderUnavailableError("OLLAMA_BASE_URL is not configured.")
  }

  const hasHtml = fields.some((f) => f.format === "html")
  const systemPrompt = buildSystemPrompt(targetLocale, isUgc, hasHtml)
  const userContent = buildUserPayload(fields)

  const response = await fetchWithTimeout(
    `${baseUrl}/api/chat`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        stream: false,
        format: "json",
        options: {
          temperature: 0.1,
        },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userContent },
        ],
      }),
    },
    getTimeoutMs()
  )

  if (!response.ok) {
    const errorText = await response.text().catch(() => "")
    throw new TranslationProviderError(
      `Ollama request failed (${response.status}): ${errorText.slice(0, 200)}`,
      response.status >= 500 ? 502 : response.status
    )
  }

  const data = (await response.json()) as {
    message?: { content?: string }
    response?: string
  }
  const rawContent = data?.message?.content ?? data?.response ?? ""
  const parsed = extractJsonObject(rawContent)
  return validateTranslations(parsed, fields)
}

async function translateViaGemini(
  fields: TranslationFieldInput[],
  targetLocale: AppLocale,
  isUgc: boolean,
  model: string
): Promise<Record<string, string>> {
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) {
    throw new TranslationProviderUnavailableError("GEMINI_API_KEY is not configured.")
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  })

  const hasHtml = fields.some((f) => f.format === "html")
  const systemInstruction = buildSystemPrompt(targetLocale, isUgc, hasHtml)
  const userContent = buildUserPayload(fields)

  const properties: Record<string, { type: Type; description: string }> = {}
  const required: string[] = []
  for (const field of fields) {
    properties[field.key] = {
      type: Type.STRING,
      description: `Translated text for field "${field.key}" in locale "${targetLocale}".`,
    }
    required.push(field.key)
  }

  const isGemini4 = model.startsWith("gemini-4-")

  let rawText = ""
  try {
    const response = await ai.models.generateContent({
      model,
      contents: userContent,
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties,
          required,
        },
        ...(isGemini4
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {}),
      },
    })
    rawText = (response.text ?? "").trim()
  } catch (error) {
    const errObj = error as { status?: number; message?: string }
    const status = typeof errObj?.status === "number" ? errObj.status : 502
    const mappedStatus = status === 429 ? 429 : 502
    throw new TranslationProviderError(
      `Gemini request failed (${status}): ${(errObj?.message || "unknown error").slice(0, 200)}`,
      mappedStatus,
      status === 429 ? "TRANSLATION_RATE_LIMITED" : "TRANSLATION_PROVIDER_ERROR"
    )
  }

  if (!rawText) {
    throw new TranslationProviderError("Gemini returned an empty translation response.", 502)
  }

  const parsed = extractJsonObject(rawText)
  return validateTranslations(parsed, fields)
}

async function translateViaOpenAiCompat(
  fields: TranslationFieldInput[],
  targetLocale: AppLocale,
  isUgc: boolean,
  model: string
): Promise<Record<string, string>> {
  const baseUrl = getValidatedEnvBaseUrl(process.env.OPENAI_COMPAT_BASE_URL)
  const apiKey = process.env.OPENAI_COMPAT_API_KEY?.trim()
  if (!baseUrl || !apiKey) {
    throw new TranslationProviderUnavailableError(
      "OPENAI_COMPAT_BASE_URL or OPENAI_COMPAT_API_KEY is not configured."
    )
  }

  const hasHtml = fields.some((f) => f.format === "html")
  const systemPrompt = buildSystemPrompt(targetLocale, isUgc, hasHtml)
  const userContent = buildUserPayload(fields)

  const response = await fetchWithTimeout(
    `${baseUrl}/chat/completions`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userContent },
        ],
      }),
    },
    getTimeoutMs()
  )

  if (!response.ok) {
    const errorText = await response.text().catch(() => "")
    throw new TranslationProviderError(
      `OpenAI-compatible request failed (${response.status}): ${errorText.slice(0, 200)}`,
      response.status >= 500 ? 502 : response.status
    )
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  const rawContent = data?.choices?.[0]?.message?.content ?? ""
  const parsed = extractJsonObject(rawContent)
  return validateTranslations(parsed, fields)
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn()
    } catch (error) {
      lastError = error
      if (error instanceof TranslationProviderUnavailableError) {
        throw error
      }
      if (error instanceof TranslationProviderError && error.statusCode < 500 && error.statusCode !== 429) {
        throw error
      }
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 400 * attempt))
      }
    }
  }
  throw lastError
}

/**
 * Translates one or more fields of an entity in a single AI provider call.
 */
export async function translateFieldsWithAi(params: {
  fields: TranslationFieldInput[]
  targetLocale: AppLocale
  isUgc: boolean
}): Promise<AiTranslationResult> {
  const { fields, targetLocale, isUgc } = params
  if (fields.length === 0) {
    const status = getAiTranslationProviderStatus()
    return {
      translations: {},
      provider: status.activeProvider ?? "ollama",
      model: status.model ?? "none",
    }
  }

  const status = getAiTranslationProviderStatus()
  if (!status.configured || !status.activeProvider || !status.model) {
    throw new TranslationProviderUnavailableError()
  }

  const { activeProvider, model } = status

  const translations = await withRetry(async () => {
    switch (activeProvider) {
      case "ollama":
        return translateViaOllama(fields, targetLocale, isUgc, model)
      case "gemini":
        return translateViaGemini(fields, targetLocale, isUgc, model)
      case "openai-compatible":
        return translateViaOpenAiCompat(fields, targetLocale, isUgc, model)
    }
  })

  return {
    translations,
    provider: activeProvider,
    model,
  }
}
