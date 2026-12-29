import Link from "next/link"
import { prisma } from "@/lib/prisma"
import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { IconEdit, IconEye, IconPin, IconLock, IconChartBar } from "@tabler/icons-react"

export default async function AdminForumPage() {
  const [categories, posts, stats, totalPolls] = await Promise.all([
    prisma.forumCategory.findMany({
      orderBy: { order: "asc" },
      include: {
        _count: { select: { ForumPost: true } },
      },
    }),
    prisma.forumPost.findMany({
      orderBy: { createdAt: "desc" },
      take: 20,
      include: {
        user: { select: { name: true, email: true } },
        ForumCategory: { select: { name: true } },
        poll: {
          select: {
            id: true,
            question: true,
            endsAt: true,
            options: {
              select: {
                _count: { select: { votes: true } },
              },
            },
          },
        },
      },
    }),
    prisma.forumPost.aggregate({
      _count: true,
      _sum: { viewCount: true, replyCount: true },
    }),
    prisma.forumPoll.count(),
  ])

  const now = Date.now()

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Foro</h1>
          <p className="text-muted-foreground">Gestiona categorías, temas y encuestas del foro</p>
        </div>
        <Link href="/admin/forum/categories">
          <Button variant="outline">
            <IconEdit className="mr-2 size-4" />
            Gestionar Categorías
          </Button>
        </Link>
      </div>

      {/* Stats */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Total Temas</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">{stats._count.toLocaleString()}</div>
            <p className="text-xs text-muted-foreground mt-1 tabular-nums">
              {totalPolls} {totalPolls === 1 ? "con encuesta" : "con encuestas"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Total Respuestas</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {(stats._sum.replyCount || 0).toLocaleString()}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Total Vistas</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">
              {(stats._sum.viewCount || 0).toLocaleString()}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Categorías</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold tabular-nums">{categories.length}</div>
          </CardContent>
        </Card>
      </div>

      {/* Categories Overview */}
      <Card>
        <CardHeader>
          <CardTitle>Categorías</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <Badge key={cat.id} variant="secondary" className="text-sm">
                {cat.name} ({cat._count.ForumPost})
              </Badge>
            ))}
            {categories.length === 0 && (
              <p className="text-muted-foreground">
                No hay categorías.{" "}
                <Link href="/admin/forum/categories" className="text-primary underline">
                  Crear una
                </Link>
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Recent Posts */}
      <div>
        <h2 className="text-lg font-semibold mb-4">Temas Recientes</h2>
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Título</TableHead>
                <TableHead>Autor</TableHead>
                <TableHead>Categoría</TableHead>
                <TableHead>Vistas</TableHead>
                <TableHead>Respuestas</TableHead>
                <TableHead>Fecha</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {posts.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                    No hay temas en el foro.
                  </TableCell>
                </TableRow>
              ) : (
                posts.map((post) => {
                  const pollVotes = post.poll
                    ? post.poll.options.reduce((sum, opt) => sum + opt._count.votes, 0)
                    : 0
                  const pollClosed = Boolean(
                    post.poll?.endsAt && new Date(post.poll.endsAt).getTime() < now
                  )

                  return (
                    <TableRow key={post.id}>
                      <TableCell className="font-medium max-w-[300px]">
                        <div className="flex items-center gap-2">
                          {post.isPinned && <IconPin className="size-4 text-orange-500 shrink-0" />}
                          {post.isLocked && <IconLock className="size-4 text-gray-500 shrink-0" />}
                          <span className="truncate">{post.title}</span>
                        </div>
                        {post.poll && (
                          <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                            <IconChartBar className="size-3.5 text-primary shrink-0" />
                            <span>
                              {pollClosed ? "Encuesta cerrada" : "Encuesta"} · {pollVotes}{" "}
                              {pollVotes === 1 ? "voto" : "votos"}
                            </span>
                          </div>
                        )}
                      </TableCell>
                      <TableCell>{post.user.name || post.user.email}</TableCell>
                      <TableCell>{post.ForumCategory.name}</TableCell>
                      <TableCell className="tabular-nums">{post.viewCount.toLocaleString()}</TableCell>
                      <TableCell className="tabular-nums">{post.replyCount}</TableCell>
                      <TableCell className="tabular-nums">
                        {new Date(post.createdAt).toLocaleDateString("es-ES")}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Link href={`/forum/${post.id}`} target="_blank">
                            <Button variant="ghost" size="icon" aria-label="Ver en el foro">
                              <IconEye className="size-4" />
                            </Button>
                          </Link>
                          <Link href={`/admin/forum/posts/${post.id}`}>
                            <Button variant="ghost" size="icon" aria-label="Moderar tema">
                              <IconEdit className="size-4" />
                            </Button>
                          </Link>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  )
}

