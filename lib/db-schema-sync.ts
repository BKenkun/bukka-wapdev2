import { prisma } from "@/lib/prisma"

const globalForSchemaSync = globalThis as unknown as {
  __dbSchemaSyncPromise?: Promise<void> | null
}

/**
 * Idempotently ensures recent schema additions exist in the target PostgreSQL database.
 * Runs once per Node.js server process via instrumentation.ts (and on-demand fallback).
 */
const SCHEMA_SYNC_STATEMENTS: string[] = [
  // Enums
  `DO $$ BEGIN
    CREATE TYPE "ReferralConversionStatus" AS ENUM ('CONFIRMED', 'REFUNDED');
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END $$;`,

  `DO $$ BEGIN
    CREATE TYPE "ReferralPayoutStatus" AS ENUM ('REQUESTED', 'APPROVED', 'PAID', 'REJECTED');
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END $$;`,

  // Performer creator portal columns
  `ALTER TABLE "Performer" ADD COLUMN IF NOT EXISTS "portalEmail" TEXT`,
  `ALTER TABLE "Performer" ADD COLUMN IF NOT EXISTS "portalPassword" TEXT`,
  `ALTER TABLE "Performer" ADD COLUMN IF NOT EXISTS "portalActive" BOOLEAN NOT NULL DEFAULT true`,
  `ALTER TABLE "Performer" ADD COLUMN IF NOT EXISTS "portalPayoutMethod" TEXT`,
  `ALTER TABLE "Performer" ADD COLUMN IF NOT EXISTS "portalPayoutDetails" TEXT`,
  `ALTER TABLE "Performer" ADD COLUMN IF NOT EXISTS "portalInviteToken" TEXT`,
  `ALTER TABLE "Performer" ADD COLUMN IF NOT EXISTS "portalInviteExpiresAt" TIMESTAMP(3)`,
  `ALTER TABLE "Performer" ADD COLUMN IF NOT EXISTS "portalTermsAcceptedAt" TIMESTAMP(3)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Performer_portalEmail_key" ON "Performer"("portalEmail")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Performer_portalInviteToken_key" ON "Performer"("portalInviteToken")`,

  // User referral, virtual profile & community badge columns
  `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "activeReferralCodeId" TEXT`,
  `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "isVirtualProfile" BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "communityRole" TEXT`,
  `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "tenureBonusMonths" INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "locale" TEXT NOT NULL DEFAULT 'en'`,
  `CREATE INDEX IF NOT EXISTS "User_activeReferralCodeId_idx" ON "User"("activeReferralCodeId")`,
  `CREATE INDEX IF NOT EXISTS "User_isVirtualProfile_idx" ON "User"("isVirtualProfile")`,

  // ReferralCode commission columns
  `ALTER TABLE "ReferralCode" ADD COLUMN IF NOT EXISTS "commissionPercent" DECIMAL(5,2) NOT NULL DEFAULT 0`,
  `ALTER TABLE "ReferralCode" ADD COLUMN IF NOT EXISTS "continueRecurringOnDisable" BOOLEAN NOT NULL DEFAULT true`,

  // ReferralConversion commission & status columns
  `ALTER TABLE "ReferralConversion" ADD COLUMN IF NOT EXISTS "status" "ReferralConversionStatus" NOT NULL DEFAULT 'CONFIRMED'`,
  `ALTER TABLE "ReferralConversion" ADD COLUMN IF NOT EXISTS "isRenewal" BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE "ReferralConversion" ADD COLUMN IF NOT EXISTS "commissionPercent" DECIMAL(5,2) NOT NULL DEFAULT 0`,
  `ALTER TABLE "ReferralConversion" ADD COLUMN IF NOT EXISTS "commissionAmount" DECIMAL(10,2) NOT NULL DEFAULT 0`,
  `ALTER TABLE "ReferralConversion" ADD COLUMN IF NOT EXISTS "refundedAt" TIMESTAMP(3)`,
  `CREATE INDEX IF NOT EXISTS "ReferralConversion_status_idx" ON "ReferralConversion"("status")`,

  // ReferralPayout table
  `CREATE TABLE IF NOT EXISTS "ReferralPayout" (
    "id" TEXT NOT NULL,
    "performerId" TEXT,
    "referralCodeId" TEXT,
    "ownerName" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "status" "ReferralPayoutStatus" NOT NULL DEFAULT 'REQUESTED',
    "paymentMethod" TEXT,
    "paymentDetails" TEXT,
    "reference" TEXT,
    "rejectionReason" TEXT,
    "adminNotes" TEXT,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approvedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "rejectedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ReferralPayout_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE INDEX IF NOT EXISTS "ReferralPayout_performerId_idx" ON "ReferralPayout"("performerId")`,
  `CREATE INDEX IF NOT EXISTS "ReferralPayout_referralCodeId_idx" ON "ReferralPayout"("referralCodeId")`,
  `CREATE INDEX IF NOT EXISTS "ReferralPayout_status_idx" ON "ReferralPayout"("status")`,
  `CREATE INDEX IF NOT EXISTS "ReferralPayout_requestedAt_idx" ON "ReferralPayout"("requestedAt")`,
  `DO $$ BEGIN
    ALTER TABLE "ReferralPayout" ADD CONSTRAINT "ReferralPayout_performerId_fkey"
      FOREIGN KEY ("performerId") REFERENCES "Performer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END $$;`,
  `DO $$ BEGIN
    ALTER TABLE "ReferralPayout" ADD CONSTRAINT "ReferralPayout_referralCodeId_fkey"
      FOREIGN KEY ("referralCodeId") REFERENCES "ReferralCode"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END $$;`,

  // PhotoComment table
  `CREATE TABLE IF NOT EXISTS "PhotoComment" (
    "id" TEXT NOT NULL,
    "photoId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "likeCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PhotoComment_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE INDEX IF NOT EXISTS "PhotoComment_photoId_idx" ON "PhotoComment"("photoId")`,
  `CREATE INDEX IF NOT EXISTS "PhotoComment_authorId_idx" ON "PhotoComment"("authorId")`,
  `DO $$ BEGIN
    ALTER TABLE "PhotoComment" ADD CONSTRAINT "PhotoComment_photoId_fkey"
      FOREIGN KEY ("photoId") REFERENCES "PerformerPhoto"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END $$;`,
  `DO $$ BEGIN
    ALTER TABLE "PhotoComment" ADD CONSTRAINT "PhotoComment_authorId_fkey"
      FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END $$;`,

  // EmailPreference table (granular unsubscribe & RFC 8058 1-click preferences)
  `CREATE TABLE IF NOT EXISTS "EmailPreference" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "allowVideos" BOOLEAN NOT NULL DEFAULT true,
    "allowPerformers" BOOLEAN NOT NULL DEFAULT true,
    "allowProducts" BOOLEAN NOT NULL DEFAULT true,
    "allowCasting" BOOLEAN NOT NULL DEFAULT true,
    "allowMarketing" BOOLEAN NOT NULL DEFAULT true,
    "unsubscribedAllAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EmailPreference_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "EmailPreference_email_key" ON "EmailPreference"("email")`,
  `CREATE INDEX IF NOT EXISTS "EmailPreference_unsubscribedAllAt_idx" ON "EmailPreference"("unsubscribedAllAt")`,

  // MegamenuConfig smart performer rotation columns (Video & Performers megamenus)
  `ALTER TABLE "MegamenuConfig" ADD COLUMN IF NOT EXISTS "performerSource" TEXT NOT NULL DEFAULT 'MANUAL'`,
  `ALTER TABLE "MegamenuConfig" ADD COLUMN IF NOT EXISTS "performerFreshnessRule" TEXT NOT NULL DEFAULT 'DAYS_3'`,
  `ALTER TABLE "MegamenuConfig" ADD COLUMN IF NOT EXISTS "performerMixCount" INTEGER NOT NULL DEFAULT 0`,
  // Ensure Categories or unrelated items that share /videos URL remain MANUAL
  `UPDATE "MegamenuConfig" mc
   SET "performerSource" = 'MANUAL',
       "updatedAt" = CURRENT_TIMESTAMP
   FROM "MenuItem" mi
   WHERE mc."menuItemId" = mi.id
     AND mc."performerSource" = 'AUTO_RECENT_OR_RANDOM'
     AND LOWER(TRIM(COALESCE(mi.label, ''))) NOT IN ('video', 'videos', 'vídeo', 'vídeos')`,
  // Enable 3-day recent-or-random spotlight on Video megamenu
  `UPDATE "MegamenuConfig" mc
   SET "performerSource" = 'AUTO_RECENT_OR_RANDOM',
       "performerFreshnessRule" = 'DAYS_3',
       "updatedAt" = CURRENT_TIMESTAMP
   FROM "MenuItem" mi
   WHERE mc."menuItemId" = mi.id
     AND mc."performerSource" = 'MANUAL'
     AND LOWER(TRIM(COALESCE(mi.label, ''))) IN ('video', 'videos', 'vídeo', 'vídeos')`,
  // Enable rotating smart mix (Coming Soon + NEW + published) across full catalog on Performers megamenu
  `UPDATE "MegamenuConfig" mc
   SET "performerSource" = 'AUTO_PERFORMERS_MIX',
       "performerMixCount" = 0,
       "updatedAt" = CURRENT_TIMESTAMP
   FROM "MenuItem" mi
   WHERE mc."menuItemId" = mi.id
     AND mc."performerSource" = 'MANUAL'
     AND (
       LOWER(TRIM(COALESCE(mi.label, ''))) IN ('performer', 'performers', 'model', 'models', 'modelo', 'modelos', 'actriz', 'actrices')
       OR LOWER(TRIM(COALESCE(mi.url, ''))) IN ('/performers', '/modelos', '/actrices')
     )`,

  // MegamenuConfig automatic rotating in-stock products columns (Shop megamenu)
  `ALTER TABLE "MegamenuConfig" ADD COLUMN IF NOT EXISTS "productSource" TEXT NOT NULL DEFAULT 'MANUAL'`,
  `ALTER TABLE "MegamenuConfig" ADD COLUMN IF NOT EXISTS "productAutoCount" INTEGER NOT NULL DEFAULT 0`,
  // Enable rotating in-stock products across full catalog on Shop megamenu by default
  `UPDATE "MegamenuConfig" mc
   SET "productSource" = 'AUTO_IN_STOCK_RANDOM',
       "productAutoCount" = 0,
       "updatedAt" = CURRENT_TIMESTAMP
   FROM "MenuItem" mi
   WHERE mc."menuItemId" = mi.id
     AND mc."productSource" = 'MANUAL'
     AND (
       LOWER(TRIM(COALESCE(mi.label, ''))) IN ('shop', 'shop live', 'tienda', 'store', 'merch')
       OR LOWER(TRIM(COALESCE(mi.url, ''))) IN ('/shop', '/tienda')
     )`,

  // MegamenuConfig secondary video carousel columns (Video megamenu second row)
  `ALTER TABLE "MegamenuConfig" ADD COLUMN IF NOT EXISTS "secondaryVideoSource" TEXT NOT NULL DEFAULT 'NONE'`,
  `ALTER TABLE "MegamenuConfig" ADD COLUMN IF NOT EXISTS "secondaryVideoTitle" TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE "MegamenuConfig" ADD COLUMN IF NOT EXISTS "secondaryVideoIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[]`,
  `ALTER TABLE "MegamenuConfig" ADD COLUMN IF NOT EXISTS "secondaryVideoCategoryId" TEXT`,
  // Enable rotating random discovery second row on Video megamenu by default
  `UPDATE "MegamenuConfig" mc
   SET "secondaryVideoSource" = 'RANDOM',
       "updatedAt" = CURRENT_TIMESTAMP
   FROM "MenuItem" mi
   WHERE mc."menuItemId" = mi.id
     AND mc."secondaryVideoSource" = 'NONE'
     AND LOWER(TRIM(COALESCE(mi.label, ''))) IN ('video', 'videos', 'vídeo', 'vídeos')`,

  // ContentTranslation table (i18n Phase 3: persistent server-side AI translation cache)
  `CREATE TABLE IF NOT EXISTS "ContentTranslation" (
    "id" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "sourceLocale" TEXT NOT NULL DEFAULT 'en',
    "targetLocale" TEXT NOT NULL,
    "sourceHash" TEXT NOT NULL,
    "translatedText" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT,
    "isManualOverride" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ContentTranslation_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "ContentTranslation_entityType_entityId_field_targetLocale_key"
    ON "ContentTranslation"("entityType", "entityId", "field", "targetLocale")`,
  `CREATE INDEX IF NOT EXISTS "ContentTranslation_entityType_entityId_targetLocale_idx"
    ON "ContentTranslation"("entityType", "entityId", "targetLocale")`,
  `CREATE INDEX IF NOT EXISTS "ContentTranslation_targetLocale_updatedAt_idx"
    ON "ContentTranslation"("targetLocale", "updatedAt")`,

  // AffiliateAccount table (external partner portal access)
  `CREATE TABLE IF NOT EXISTS "AffiliateAccount" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "portalEmail" TEXT,
    "portalPassword" TEXT,
    "portalActive" BOOLEAN NOT NULL DEFAULT true,
    "portalPayoutMethod" TEXT,
    "portalPayoutDetails" TEXT,
    "portalInviteToken" TEXT,
    "portalInviteExpiresAt" TIMESTAMP(3),
    "portalTermsAcceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AffiliateAccount_pkey" PRIMARY KEY ("id")
  )`,
  `ALTER TABLE "AffiliateAccount" ADD COLUMN IF NOT EXISTS "portalTermsAcceptedAt" TIMESTAMP(3)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "AffiliateAccount_portalEmail_key" ON "AffiliateAccount"("portalEmail")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "AffiliateAccount_portalInviteToken_key" ON "AffiliateAccount"("portalInviteToken")`,
  `CREATE INDEX IF NOT EXISTS "AffiliateAccount_name_idx" ON "AffiliateAccount"("name")`,
  `ALTER TABLE "ReferralCode" ADD COLUMN IF NOT EXISTS "affiliateAccountId" TEXT`,
  `CREATE INDEX IF NOT EXISTS "ReferralCode_affiliateAccountId_idx" ON "ReferralCode"("affiliateAccountId")`,
  `DO $$ BEGIN
    ALTER TABLE "ReferralCode" ADD CONSTRAINT "ReferralCode_affiliateAccountId_fkey"
      FOREIGN KEY ("affiliateAccountId") REFERENCES "AffiliateAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END $$;`,
  `ALTER TABLE "ReferralPayout" ADD COLUMN IF NOT EXISTS "affiliateAccountId" TEXT`,
  `CREATE INDEX IF NOT EXISTS "ReferralPayout_affiliateAccountId_idx" ON "ReferralPayout"("affiliateAccountId")`,
  `DO $$ BEGIN
    ALTER TABLE "ReferralPayout" ADD CONSTRAINT "ReferralPayout_affiliateAccountId_fkey"
      FOREIGN KEY ("affiliateAccountId") REFERENCES "AffiliateAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END $$;`,

  // AffiliateApplication enum & table (public affiliate program applications)
  `DO $$ BEGIN
    CREATE TYPE "AffiliateApplicationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END $$;`,
  `CREATE TABLE IF NOT EXISTS "AffiliateApplication" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "primaryPlatform" TEXT NOT NULL,
    "followerCount" INTEGER NOT NULL DEFAULT 0,
    "socialLinks" JSONB NOT NULL,
    "country" TEXT,
    "pitch" TEXT NOT NULL,
    "status" "AffiliateApplicationStatus" NOT NULL DEFAULT 'PENDING',
    "adminNotes" TEXT,
    "rejectionReason" TEXT,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "affiliateAccountId" TEXT,
    "referralCodeId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AffiliateApplication_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE INDEX IF NOT EXISTS "AffiliateApplication_email_idx" ON "AffiliateApplication"("email")`,
  `CREATE INDEX IF NOT EXISTS "AffiliateApplication_status_idx" ON "AffiliateApplication"("status")`,
  `CREATE INDEX IF NOT EXISTS "AffiliateApplication_createdAt_idx" ON "AffiliateApplication"("createdAt")`,
  `DO $$ BEGIN
    ALTER TABLE "AffiliateApplication" ADD CONSTRAINT "AffiliateApplication_affiliateAccountId_fkey"
      FOREIGN KEY ("affiliateAccountId") REFERENCES "AffiliateAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END $$;`,
]

async function isSchemaAlreadySynced(): Promise<boolean> {
  try {
    const rows = await prisma.$queryRawUnsafe<Array<{ ok: boolean }>>(`
      SELECT (
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'User' AND column_name = 'tenureBonusMonths'
        )
        AND EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'User' AND column_name = 'communityRole'
        )
        AND EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'User' AND column_name = 'locale'
        )
        AND EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'Performer' AND column_name = 'portalInviteExpiresAt'
        )
        AND EXISTS (
          SELECT 1 FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'PhotoComment'
        )
        AND EXISTS (
          SELECT 1 FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'ReferralPayout'
        )
        AND EXISTS (
          SELECT 1 FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'EmailPreference'
        )
        AND EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'MegamenuConfig' AND column_name = 'performerMixCount'
        )
        AND EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'MegamenuConfig' AND column_name = 'productAutoCount'
        )
        AND EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'MegamenuConfig' AND column_name = 'secondaryVideoSource'
        )
        AND EXISTS (
          SELECT 1 FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'ContentTranslation'
        )
        AND EXISTS (
          SELECT 1 FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'AffiliateAccount'
        )
        AND EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'ReferralCode' AND column_name = 'affiliateAccountId'
        )
        AND EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'ReferralPayout' AND column_name = 'affiliateAccountId'
        )
        AND EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'Performer' AND column_name = 'portalTermsAcceptedAt'
        )
        AND EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'AffiliateAccount' AND column_name = 'portalTermsAcceptedAt'
        )
        AND EXISTS (
          SELECT 1 FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'AffiliateApplication'
        )
      ) AS ok
    `)
    return Boolean(rows?.[0]?.ok)
  } catch {
    return false
  }
}

async function runSchemaSync(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    return
  }

  if (await isSchemaAlreadySynced()) {
    return
  }

  for (const sql of SCHEMA_SYNC_STATEMENTS) {
    await prisma.$executeRawUnsafe(sql)
  }
}

export function ensureDbSchemaSynced(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    return Promise.resolve()
  }

  if (!globalForSchemaSync.__dbSchemaSyncPromise) {
    globalForSchemaSync.__dbSchemaSyncPromise = runSchemaSync().catch((error) => {
      console.error("[db-schema-sync] Failed to sync schema:", error)
      globalForSchemaSync.__dbSchemaSyncPromise = null
    })
  }

  return globalForSchemaSync.__dbSchemaSyncPromise
}
