import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import { hasPermission, type AdminRole } from "@/lib/admin-permissions"

export async function GET(req: NextRequest) {
  const session = await auth()
  const role = session?.user?.adminRole as AdminRole | null
  if (!session?.user?.id || !hasPermission(role, "referrals")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  await ensureDbSchemaSynced()

  const statusParam = req.nextUrl.searchParams.get("status")?.toUpperCase()
  const statusFilter =
    statusParam === "PENDING" ||
    statusParam === "APPROVED" ||
    statusParam === "REJECTED"
      ? statusParam
      : undefined

  const [applications, countsRaw] = await Promise.all([
    prisma.affiliateApplication.findMany({
      where: statusFilter ? { status: statusFilter } : undefined,
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: 200,
    }),
    prisma.affiliateApplication.groupBy({
      by: ["status"],
      _count: { _all: true },
    }),
  ])

  const counts = {
    PENDING: 0,
    APPROVED: 0,
    REJECTED: 0,
    TOTAL: 0,
  }
  for (const row of countsRaw) {
    counts[row.status] = row._count._all
    counts.TOTAL += row._count._all
  }

  // Enrich approved applications with their created referral code string if present
  const codeIds = applications
    .map((a) => a.referralCodeId)
    .filter((id): id is string => Boolean(id))

  const codesMap = new Map<string, { id: string; code: string; isActive: boolean }>()
  if (codeIds.length > 0) {
    const codes = await prisma.referralCode.findMany({
      where: { id: { in: codeIds } },
      select: { id: true, code: true, isActive: true },
    })
    for (const c of codes) codesMap.set(c.id, c)
  }

  return NextResponse.json({
    counts,
    applications: applications.map((a) => ({
      id: a.id,
      name: a.name,
      email: a.email,
      primaryPlatform: a.primaryPlatform,
      followerCount: a.followerCount,
      socialLinks: Array.isArray(a.socialLinks) ? a.socialLinks : [],
      country: a.country,
      pitch: a.pitch,
      status: a.status,
      adminNotes: a.adminNotes,
      rejectionReason: a.rejectionReason,
      reviewedBy: a.reviewedBy,
      reviewedAt: a.reviewedAt?.toISOString() ?? null,
      affiliateAccountId: a.affiliateAccountId,
      referralCodeId: a.referralCodeId,
      referralCode: a.referralCodeId ? codesMap.get(a.referralCodeId) ?? null : null,
      createdAt: a.createdAt.toISOString(),
    })),
  })
}
