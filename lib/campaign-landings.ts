import crypto from "node:crypto"
import { prisma } from "@/lib/prisma"
import { sanitizeCampaignUrl } from "@/lib/email-campaigns"
import type { Prisma } from "@prisma/client"

export type LandingCtaMode =
  | "subscriptions_promo"
  | "product_checkout"
  | "custom_url"

export type LandingStatus = "draft" | "published"

export interface LandingBenefitItem {
  title: string
  description: string
}

export interface LandingProofItem {
  metric: string
  label: string
}

export interface LandingFaqItem {
  question: string
  answer: string
}

export interface CampaignLandingRecord {
  id: string
  slug: string
  title: string
  status: LandingStatus
  eyebrow: string
  headline: string
  subheadline: string
  heroImageUrl: string
  expiresAt: string | null
  offerLabel: string
  offerDescription: string
  promoCode: string
  ctaMode: LandingCtaMode
  ctaLabel: string
  targetPlanSlug: string
  targetProductId: string
  customCtaUrl: string
  benefits: LandingBenefitItem[]
  proofItems: LandingProofItem[]
  faqs: LandingFaqItem[]
  showInCreatorPortal: boolean
  createdAt: string
  updatedAt: string
}

const SETTINGS_KEY = "campaign_landings"

export function normalizeLandingSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80)
}

function normalizeLandingRecord(raw: unknown): CampaignLandingRecord | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  if (typeof r.id !== "string" || typeof r.slug !== "string" || !r.slug) return null

  const ctaModes: LandingCtaMode[] = [
    "subscriptions_promo",
    "product_checkout",
    "custom_url",
  ]
  const ctaMode = ctaModes.includes(r.ctaMode as LandingCtaMode)
    ? (r.ctaMode as LandingCtaMode)
    : "subscriptions_promo"

  const benefits: LandingBenefitItem[] = Array.isArray(r.benefits)
    ? r.benefits
        .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === "object"))
        .map((b) => ({
          title: typeof b.title === "string" ? b.title : "",
          description: typeof b.description === "string" ? b.description : "",
        }))
        .filter((b) => b.title.trim().length > 0)
    : []

  const proofItems: LandingProofItem[] = Array.isArray(r.proofItems)
    ? r.proofItems
        .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === "object"))
        .map((p) => ({
          metric: typeof p.metric === "string" ? p.metric : "",
          label: typeof p.label === "string" ? p.label : "",
        }))
        .filter((p) => p.metric.trim().length > 0 && p.label.trim().length > 0)
    : []

  const faqs: LandingFaqItem[] = Array.isArray(r.faqs)
    ? r.faqs
        .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === "object"))
        .map((f) => ({
          question: typeof f.question === "string" ? f.question : "",
          answer: typeof f.answer === "string" ? f.answer : "",
        }))
        .filter((f) => f.question.trim().length > 0 && f.answer.trim().length > 0)
    : []

  return {
    id: r.id,
    slug: normalizeLandingSlug(r.slug),
    title: typeof r.title === "string" ? r.title : r.slug,
    status: r.status === "published" ? "published" : "draft",
    eyebrow: typeof r.eyebrow === "string" ? r.eyebrow : "",
    headline: typeof r.headline === "string" ? r.headline : "",
    subheadline: typeof r.subheadline === "string" ? r.subheadline : "",
    heroImageUrl: typeof r.heroImageUrl === "string" ? r.heroImageUrl : "",
    expiresAt: typeof r.expiresAt === "string" && r.expiresAt ? r.expiresAt : null,
    offerLabel: typeof r.offerLabel === "string" ? r.offerLabel : "",
    offerDescription: typeof r.offerDescription === "string" ? r.offerDescription : "",
    promoCode: typeof r.promoCode === "string" ? r.promoCode : "",
    ctaMode,
    ctaLabel: typeof r.ctaLabel === "string" ? r.ctaLabel : "Activar oferta",
    targetPlanSlug: typeof r.targetPlanSlug === "string" ? r.targetPlanSlug : "",
    targetProductId: typeof r.targetProductId === "string" ? r.targetProductId : "",
    customCtaUrl: typeof r.customCtaUrl === "string" ? r.customCtaUrl : "",
    benefits,
    proofItems,
    faqs,
    showInCreatorPortal:
      typeof r.showInCreatorPortal === "boolean" ? r.showInCreatorPortal : true,
    createdAt: typeof r.createdAt === "string" ? r.createdAt : new Date().toISOString(),
    updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : new Date().toISOString(),
  }
}

export async function listCampaignLandings(): Promise<CampaignLandingRecord[]> {
  const row = await prisma.siteSettings.findUnique({
    where: { key: SETTINGS_KEY },
    select: { value: true },
  })
  const rawList = Array.isArray(row?.value) ? row.value : []
  return rawList
    .map(normalizeLandingRecord)
    .filter((l): l is CampaignLandingRecord => l !== null)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
}

async function saveCampaignLandings(landings: CampaignLandingRecord[]): Promise<void> {
  await prisma.siteSettings.upsert({
    where: { key: SETTINGS_KEY },
    create: {
      key: SETTINGS_KEY,
      value: landings as unknown as Prisma.InputJsonValue,
    },
    update: {
      value: landings as unknown as Prisma.InputJsonValue,
    },
  })
}

export async function getCampaignLandingById(id: string): Promise<CampaignLandingRecord | null> {
  const all = await listCampaignLandings()
  return all.find((l) => l.id === id) ?? null
}

export async function getPublishedLandingBySlug(
  slug: string
): Promise<CampaignLandingRecord | null> {
  const normalized = normalizeLandingSlug(slug)
  if (!normalized) return null
  const all = await listCampaignLandings()
  return all.find((l) => l.slug === normalized && l.status === "published") ?? null
}

export async function listCreatorPortalLandings(
  nowMs = Date.now()
): Promise<CampaignLandingRecord[]> {
  const all = await listCampaignLandings()
  return all.filter((l) => {
    if (l.status !== "published") return false
    if (!l.showInCreatorPortal) return false
    if (l.expiresAt) {
      const expMs = new Date(l.expiresAt).getTime()
      if (!Number.isNaN(expMs) && expMs <= nowMs) return false
    }
    return true
  })
}

export interface UpsertCampaignLandingInput {
  slug: string
  title: string
  status: LandingStatus
  eyebrow?: string
  headline: string
  subheadline?: string
  heroImageUrl?: string
  expiresAt?: string | null
  offerLabel?: string
  offerDescription?: string
  promoCode?: string
  ctaMode: LandingCtaMode
  ctaLabel: string
  targetPlanSlug?: string
  targetProductId?: string
  customCtaUrl?: string
  benefits?: LandingBenefitItem[]
  proofItems?: LandingProofItem[]
  faqs?: LandingFaqItem[]
  showInCreatorPortal?: boolean
}

export async function createCampaignLanding(
  input: UpsertCampaignLandingInput
): Promise<CampaignLandingRecord> {
  const slug = normalizeLandingSlug(input.slug)
  if (!slug) {
    throw new Error("El slug es obligatorio y debe contener letras o números")
  }

  const all = await listCampaignLandings()
  if (all.some((l) => l.slug === slug)) {
    throw new Error(`Ya existe una landing con el slug "/oferta/${slug}"`)
  }

  const now = new Date().toISOString()
  const record: CampaignLandingRecord = {
    id: `lnd_${crypto.randomBytes(6).toString("hex")}`,
    slug,
    title: input.title.trim(),
    status: input.status,
    eyebrow: (input.eyebrow || "").trim(),
    headline: input.headline.trim(),
    subheadline: (input.subheadline || "").trim(),
    heroImageUrl: sanitizeCampaignUrl(input.heroImageUrl),
    expiresAt: input.expiresAt ? new Date(input.expiresAt).toISOString() : null,
    offerLabel: (input.offerLabel || "").trim(),
    offerDescription: (input.offerDescription || "").trim(),
    promoCode: (input.promoCode || "").trim().toUpperCase(),
    ctaMode: input.ctaMode,
    ctaLabel: input.ctaLabel.trim(),
    targetPlanSlug: (input.targetPlanSlug || "").trim(),
    targetProductId: (input.targetProductId || "").trim(),
    customCtaUrl: sanitizeCampaignUrl(input.customCtaUrl),
    benefits: (input.benefits || [])
      .map((b) => ({ title: b.title.trim(), description: b.description.trim() }))
      .filter((b) => b.title.length > 0),
    proofItems: (input.proofItems || [])
      .map((p) => ({ metric: p.metric.trim(), label: p.label.trim() }))
      .filter((p) => p.metric.length > 0 && p.label.length > 0),
    faqs: (input.faqs || [])
      .map((f) => ({ question: f.question.trim(), answer: f.answer.trim() }))
      .filter((f) => f.question.length > 0 && f.answer.length > 0),
    showInCreatorPortal:
      typeof input.showInCreatorPortal === "boolean" ? input.showInCreatorPortal : true,
    createdAt: now,
    updatedAt: now,
  }

  await saveCampaignLandings([record, ...all])
  return record
}

export async function updateCampaignLanding(
  id: string,
  input: Partial<UpsertCampaignLandingInput>
): Promise<CampaignLandingRecord | null> {
  const all = await listCampaignLandings()
  const idx = all.findIndex((l) => l.id === id)
  if (idx === -1) return null

  const current = all[idx]
  let nextSlug = current.slug
  if (input.slug !== undefined) {
    nextSlug = normalizeLandingSlug(input.slug)
    if (!nextSlug) {
      throw new Error("El slug es obligatorio")
    }
    if (all.some((l) => l.id !== id && l.slug === nextSlug)) {
      throw new Error(`Ya existe otra landing con el slug "/oferta/${nextSlug}"`)
    }
  }

  const updated: CampaignLandingRecord = {
    ...current,
    slug: nextSlug,
    ...(input.title !== undefined ? { title: input.title.trim() } : {}),
    ...(input.status !== undefined ? { status: input.status } : {}),
    ...(input.eyebrow !== undefined ? { eyebrow: input.eyebrow.trim() } : {}),
    ...(input.headline !== undefined ? { headline: input.headline.trim() } : {}),
    ...(input.subheadline !== undefined ? { subheadline: input.subheadline.trim() } : {}),
    ...(input.heroImageUrl !== undefined
      ? { heroImageUrl: sanitizeCampaignUrl(input.heroImageUrl) }
      : {}),
    ...(input.expiresAt !== undefined
      ? { expiresAt: input.expiresAt ? new Date(input.expiresAt).toISOString() : null }
      : {}),
    ...(input.offerLabel !== undefined ? { offerLabel: input.offerLabel.trim() } : {}),
    ...(input.offerDescription !== undefined
      ? { offerDescription: input.offerDescription.trim() }
      : {}),
    ...(input.promoCode !== undefined
      ? { promoCode: input.promoCode.trim().toUpperCase() }
      : {}),
    ...(input.ctaMode !== undefined ? { ctaMode: input.ctaMode } : {}),
    ...(input.ctaLabel !== undefined ? { ctaLabel: input.ctaLabel.trim() } : {}),
    ...(input.targetPlanSlug !== undefined
      ? { targetPlanSlug: input.targetPlanSlug.trim() }
      : {}),
    ...(input.targetProductId !== undefined
      ? { targetProductId: input.targetProductId.trim() }
      : {}),
    ...(input.customCtaUrl !== undefined
      ? { customCtaUrl: sanitizeCampaignUrl(input.customCtaUrl) }
      : {}),
    ...(input.benefits !== undefined
      ? {
          benefits: input.benefits
            .map((b) => ({ title: b.title.trim(), description: b.description.trim() }))
            .filter((b) => b.title.length > 0),
        }
      : {}),
    ...(input.proofItems !== undefined
      ? {
          proofItems: input.proofItems
            .map((p) => ({ metric: p.metric.trim(), label: p.label.trim() }))
            .filter((p) => p.metric.length > 0 && p.label.length > 0),
        }
      : {}),
    ...(input.faqs !== undefined
      ? {
          faqs: input.faqs
            .map((f) => ({ question: f.question.trim(), answer: f.answer.trim() }))
            .filter((f) => f.question.length > 0 && f.answer.length > 0),
        }
      : {}),
    ...(typeof input.showInCreatorPortal === "boolean"
      ? { showInCreatorPortal: input.showInCreatorPortal }
      : {}),
    updatedAt: new Date().toISOString(),
  }

  all[idx] = updated
  await saveCampaignLandings(all)
  return updated
}

export async function deleteCampaignLanding(id: string): Promise<boolean> {
  const all = await listCampaignLandings()
  if (!all.some((l) => l.id === id)) return false
  await saveCampaignLandings(all.filter((l) => l.id !== id))
  return true
}
