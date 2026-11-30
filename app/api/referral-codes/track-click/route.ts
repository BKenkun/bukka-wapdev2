import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { normalizeCode } from "@/lib/referral-codes"

function getUtcTodayDate(): Date {
  const isoDay = new Date().toISOString().slice(0, 10)
  return new Date(`${isoDay}T00:00:00.000Z`)
}

export async function POST(req: NextRequest) {
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 })
  }

  const code =
    typeof (body as { code?: unknown })?.code === "string"
      ? normalizeCode((body as { code: string }).code)
      : ""

  if (!code) return NextResponse.json({ ok: false }, { status: 400 })

  const referral = await prisma.referralCode.findFirst({
    where: { code, isActive: true },
    select: { id: true },
  })

  if (!referral) {
    return NextResponse.json({ ok: false })
  }

  const today = getUtcTodayDate()

  await prisma.$transaction([
    prisma.referralCode.update({
      where: { id: referral.id },
      data: { totalClicks: { increment: 1 } },
    }),
    prisma.referralDailyStat.upsert({
      where: {
        referralCodeId_date: {
          referralCodeId: referral.id,
          date: today,
        },
      },
      create: {
        referralCodeId: referral.id,
        date: today,
        clicks: 1,
      },
      update: {
        clicks: { increment: 1 },
      },
    }),
  ])

  return NextResponse.json({ ok: true })
}
