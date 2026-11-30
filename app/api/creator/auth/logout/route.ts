import { NextRequest, NextResponse } from "next/server"
import {
  clearCreatorSessionCookie,
  verifySameOriginRequest,
} from "@/lib/creator-auth"

export async function POST(req: NextRequest) {
  if (!verifySameOriginRequest(req)) {
    return NextResponse.json({ error: "Origen no permitido" }, { status: 403 })
  }

  const res = NextResponse.json({ ok: true })
  clearCreatorSessionCookie(res, req)
  return res
}
