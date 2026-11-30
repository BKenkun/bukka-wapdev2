import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { hasPermission, type AdminRole } from "@/lib/admin-permissions"
import { getOrCreateEditorialPerformerUser } from "@/lib/editorial-profiles"
import { z } from "zod"

function canPostEditorial(role: AdminRole | null | undefined) {
  return hasPermission(role, "forum") || hasPermission(role, "videos")
}

const createEditorialSchema = z.object({
  identityType: z.enum(["performer", "profile"]),
  performerId: z.string().min(1).optional(),
  profileId: z.string().min(1).optional(),
  targetType: z.enum(["video", "photo", "forum_reply", "forum_post"]),
  videoId: z.string().min(1).optional(),
  photoId: z.string().min(1).optional(),
  parentId: z.string().min(1).nullable().optional(),
  forumPostId: z.string().min(1).optional(),
  forumCategoryId: z.string().min(1).optional(),
  title: z.string().trim().max(180).optional(),
  content: z.string().trim().min(1, "El mensaje no puede estar vacío").max(4000),
  createdAt: z.string().optional().nullable(),
})

export async function GET(req: NextRequest) {
  const session = await auth()
  const role = session?.user?.adminRole as AdminRole | null
  if (!session?.user?.id || !canPostEditorial(role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { searchParams } = new URL(req.url)
  const mode = searchParams.get("mode") || "recent"

  if (mode === "videos") {
    const q = searchParams.get("q")?.trim() || ""
    const videos = await prisma.video.findMany({
      where: q
        ? {
            OR: [
              { title: { contains: q, mode: "insensitive" } },
              { slug: { contains: q, mode: "insensitive" } },
            ],
          }
        : undefined,
      orderBy: { createdAt: "desc" },
      take: 25,
      select: {
        id: true,
        slug: true,
        title: true,
        thumbnailUrl: true,
        status: true,
        _count: { select: { comments: true } },
      },
    })
    return NextResponse.json({ videos })
  }

  if (mode === "video-comments") {
    const videoId = searchParams.get("videoId") || ""
    if (!videoId) return NextResponse.json({ comments: [] })
    const comments = await prisma.comment.findMany({
      where: { videoId, parentId: null },
      orderBy: { createdAt: "desc" },
      take: 40,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            image: true,
            isPerformer: true,
            isVirtualProfile: true,
          },
        },
        other_Comment: {
          orderBy: { createdAt: "asc" },
          include: {
            user: {
              select: {
                id: true,
                name: true,
                image: true,
                isPerformer: true,
                isVirtualProfile: true,
              },
            },
          },
        },
      },
    })
    return NextResponse.json({
      comments: comments.map((c) => ({
        id: c.id,
        content: c.content,
        createdAt: c.createdAt.toISOString(),
        author: c.user,
        replies: c.other_Comment.map((r) => ({
          id: r.id,
          content: r.content,
          createdAt: r.createdAt.toISOString(),
          author: r.user,
        })),
      })),
    })
  }

  if (mode === "performer-photos") {
    const performerId = searchParams.get("performerId") || ""
    if (!performerId) return NextResponse.json({ photos: [] })
    const photos = await prisma.performerPhoto.findMany({
      where: { performerId },
      orderBy: { order: "asc" },
      select: {
        id: true,
        imageUrl: true,
        caption: true,
        _count: { select: { comments: true } },
      },
    })
    return NextResponse.json({ photos })
  }

  if (mode === "photo-comments") {
    const photoId = searchParams.get("photoId") || ""
    if (!photoId) return NextResponse.json({ comments: [] })
    const comments = await prisma.photoComment.findMany({
      where: { photoId },
      orderBy: { createdAt: "desc" },
      take: 40,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            image: true,
            isPerformer: true,
            isVirtualProfile: true,
          },
        },
      },
    })
    return NextResponse.json({
      comments: comments.map((c) => ({
        id: c.id,
        content: c.content,
        createdAt: c.createdAt.toISOString(),
        author: c.user,
      })),
    })
  }

  if (mode === "forum") {
    const [categories, posts] = await Promise.all([
      prisma.forumCategory.findMany({
        orderBy: { order: "asc" },
        select: { id: true, name: true, slug: true },
      }),
      prisma.forumPost.findMany({
        orderBy: { createdAt: "desc" },
        take: 30,
        select: {
          id: true,
          title: true,
          replyCount: true,
          createdAt: true,
          ForumCategory: { select: { id: true, name: true, slug: true } },
          user: { select: { name: true, isPerformer: true } },
        },
      }),
    ])
    return NextResponse.json({
      categories,
      posts: posts.map((p) => ({
        ...p,
        createdAt: p.createdAt.toISOString(),
      })),
    })
  }

  // Default: recent activity across video & photo comments
  const [videoComments, photoComments] = await Promise.all([
    prisma.comment.findMany({
      orderBy: { createdAt: "desc" },
      take: 30,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            image: true,
            isPerformer: true,
            isVirtualProfile: true,
          },
        },
        video: { select: { id: true, title: true, slug: true } },
      },
    }),
    prisma.photoComment.findMany({
      orderBy: { createdAt: "desc" },
      take: 30,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            image: true,
            isPerformer: true,
            isVirtualProfile: true,
          },
        },
        photo: {
          select: {
            id: true,
            imageUrl: true,
            performer: { select: { name: true, slug: true } },
          },
        },
      },
    }),
  ])

  const combined = [
    ...videoComments.map((c) => ({
      id: c.id,
      targetType: "video" as const,
      content: c.content,
      createdAt: c.createdAt.toISOString(),
      author: c.user,
      targetLabel: `Vídeo: ${c.video.title}`,
      targetUrl: `/videos/${c.video.slug}`,
    })),
    ...photoComments.map((c) => ({
      id: c.id,
      targetType: "photo" as const,
      content: c.content,
      createdAt: c.createdAt.toISOString(),
      author: c.user,
      targetLabel: `Foto de ${c.photo.performer.name}`,
      targetUrl: `/modelos/${c.photo.performer.slug}`,
    })),
  ]
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, 40)

  return NextResponse.json({ recent: combined })
}

export async function POST(req: NextRequest) {
  const session = await auth()
  const role = session?.user?.adminRole as AdminRole | null
  if (!session?.user?.id || !canPostEditorial(role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 })
  }

  const parsed = createEditorialSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Datos inválidos" },
      { status: 400 }
    )
  }

  const d = parsed.data
  let authorId: string | null = null

  if (d.identityType === "performer") {
    if (!d.performerId) {
      return NextResponse.json(
        { error: "Selecciona una actriz" },
        { status: 400 }
      )
    }
    const resolved = await getOrCreateEditorialPerformerUser(d.performerId)
    if (!resolved) {
      return NextResponse.json(
        { error: "Actriz no encontrada" },
        { status: 404 }
      )
    }
    authorId = resolved.userId
  } else {
    if (!d.profileId) {
      return NextResponse.json(
        { error: "Selecciona un perfil de comunidad" },
        { status: 400 }
      )
    }
    const profile = await prisma.user.findFirst({
      where: { id: d.profileId, isVirtualProfile: true },
      select: { id: true },
    })
    if (!profile) {
      return NextResponse.json(
        { error: "Perfil de comunidad no encontrado" },
        { status: 404 }
      )
    }
    authorId = profile.id
  }

  let customDate: Date | undefined
  if (d.createdAt) {
    const dt = new Date(d.createdAt)
    if (!Number.isNaN(dt.getTime()) && dt.getTime() <= Date.now() + 60_000) {
      customDate = dt
    }
  }

  if (d.targetType === "video") {
    if (!d.videoId) {
      return NextResponse.json({ error: "Selecciona un vídeo" }, { status: 400 })
    }
    const video = await prisma.video.findUnique({
      where: { id: d.videoId },
      select: { id: true },
    })
    if (!video) {
      return NextResponse.json({ error: "Vídeo no encontrado" }, { status: 404 })
    }
    if (d.parentId) {
      const parent = await prisma.comment.findFirst({
        where: { id: d.parentId, videoId: video.id },
        select: { id: true },
      })
      if (!parent) {
        return NextResponse.json(
          { error: "Comentario padre no encontrado" },
          { status: 404 }
        )
      }
    }

    const comment = await prisma.comment.create({
      data: {
        content: d.content,
        authorId,
        videoId: video.id,
        parentId: d.parentId || null,
        ...(customDate ? { createdAt: customDate } : {}),
      },
    })
    return NextResponse.json({ ok: true, id: comment.id }, { status: 201 })
  }

  if (d.targetType === "photo") {
    if (!d.photoId) {
      return NextResponse.json({ error: "Selecciona una foto" }, { status: 400 })
    }
    const photo = await prisma.performerPhoto.findUnique({
      where: { id: d.photoId },
      select: { id: true },
    })
    if (!photo) {
      return NextResponse.json({ error: "Foto no encontrada" }, { status: 404 })
    }

    const photoComment = await prisma.photoComment.create({
      data: {
        content: d.content,
        authorId,
        photoId: photo.id,
        ...(customDate ? { createdAt: customDate } : {}),
      },
    })
    return NextResponse.json({ ok: true, id: photoComment.id }, { status: 201 })
  }

  if (d.targetType === "forum_reply") {
    if (!d.forumPostId) {
      return NextResponse.json(
        { error: "Selecciona un tema del foro" },
        { status: 400 }
      )
    }
    const post = await prisma.forumPost.findUnique({
      where: { id: d.forumPostId },
      select: { id: true },
    })
    if (!post) {
      return NextResponse.json(
        { error: "Tema del foro no encontrado" },
        { status: 404 }
      )
    }

    const replyDate = customDate ?? new Date()
    const [reply] = await prisma.$transaction([
      prisma.forumReply.create({
        data: {
          content: d.content,
          authorId,
          postId: post.id,
          createdAt: replyDate,
        },
      }),
      prisma.forumPost.update({
        where: { id: post.id },
        data: {
          replyCount: { increment: 1 },
          lastReplyAt: replyDate,
        },
      }),
    ])
    return NextResponse.json({ ok: true, id: reply.id }, { status: 201 })
  }

  if (d.targetType === "forum_post") {
    if (!d.forumCategoryId || !d.title?.trim()) {
      return NextResponse.json(
        { error: "Selecciona categoría y título para el tema del foro" },
        { status: 400 }
      )
    }
    const category = await prisma.forumCategory.findUnique({
      where: { id: d.forumCategoryId },
      select: { id: true },
    })
    if (!category) {
      return NextResponse.json(
        { error: "Categoría del foro no encontrada" },
        { status: 404 }
      )
    }

    const post = await prisma.forumPost.create({
      data: {
        title: d.title.trim(),
        content: d.content,
        authorId,
        categoryId: category.id,
        ...(customDate ? { createdAt: customDate } : {}),
      },
    })
    return NextResponse.json({ ok: true, id: post.id }, { status: 201 })
  }

  return NextResponse.json({ error: "Tipo no soportado" }, { status: 400 })
}

export async function DELETE(req: NextRequest) {
  const session = await auth()
  const role = session?.user?.adminRole as AdminRole | null
  if (!session?.user?.id || !canPostEditorial(role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { searchParams } = new URL(req.url)
  const id = searchParams.get("id")
  const targetType = searchParams.get("targetType")

  if (!id || (targetType !== "video" && targetType !== "photo")) {
    return NextResponse.json({ error: "Parámetros inválidos" }, { status: 400 })
  }

  if (targetType === "video") {
    await prisma.comment.delete({ where: { id } }).catch(() => null)
  } else {
    await prisma.photoComment.delete({ where: { id } }).catch(() => null)
  }

  return NextResponse.json({ ok: true })
}
