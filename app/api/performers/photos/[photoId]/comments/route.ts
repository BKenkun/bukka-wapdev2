import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { ensureDbSchemaSynced } from "@/lib/db-schema-sync"
import {
  COMMUNITY_AUTHOR_SELECT,
  serializeCommunityAuthor,
} from "@/lib/community-author"

interface RouteParams {
  params: Promise<{ photoId: string }>
}

export async function GET(
  _req: NextRequest,
  { params }: RouteParams
) {
  try {
    await ensureDbSchemaSynced()
    const { photoId } = await params
    const photo = await prisma.performerPhoto.findUnique({
      where: { id: photoId },
      select: { id: true },
    })
    if (!photo) {
      return NextResponse.json({ error: "Photo not found" }, { status: 404 })
    }

    const comments = await prisma.photoComment.findMany({
      where: { photoId },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        user: { select: COMMUNITY_AUTHOR_SELECT },
      },
    })

    const now = new Date()
    return NextResponse.json({
      comments: comments.map((c) => ({
        id: c.id,
        content: c.content,
        likeCount: c.likeCount,
        createdAt: c.createdAt.toISOString(),
        author: serializeCommunityAuthor(c.user, now),
      })),
    })
  } catch (error) {
    console.error("[PhotoComments GET]", error)
    return NextResponse.json(
      { error: "Error fetching photo comments" },
      { status: 500 }
    )
  }
}

export async function POST(
  req: NextRequest,
  { params }: RouteParams
) {
  try {
    await ensureDbSchemaSynced()
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { photoId } = await params
    let body: unknown
    try {
      body = await req.json()
    } catch {
      return NextResponse.json({ error: "JSON inválido" }, { status: 400 })
    }

    const content =
      typeof (body as { content?: unknown })?.content === "string"
        ? (body as { content: string }).content.trim()
        : ""

    if (!content) {
      return NextResponse.json(
        { error: "El comentario no puede estar vacío" },
        { status: 400 }
      )
    }

    if (content.length > 1500) {
      return NextResponse.json(
        { error: "Comentario demasiado largo (máx. 1500 caracteres)" },
        { status: 400 }
      )
    }

    const photo = await prisma.performerPhoto.findUnique({
      where: { id: photoId },
      select: { id: true },
    })
    if (!photo) {
      return NextResponse.json({ error: "Photo not found" }, { status: 404 })
    }

    const created = await prisma.photoComment.create({
      data: {
        photoId,
        authorId: session.user.id,
        content,
      },
      include: {
        user: { select: COMMUNITY_AUTHOR_SELECT },
      },
    })

    return NextResponse.json({
      comment: {
        id: created.id,
        content: created.content,
        likeCount: created.likeCount,
        createdAt: created.createdAt.toISOString(),
        author: serializeCommunityAuthor(created.user),
      },
    })
  } catch (error) {
    console.error("[PhotoComments POST]", error)
    return NextResponse.json(
      { error: "Error creating photo comment" },
      { status: 500 }
    )
  }
}
