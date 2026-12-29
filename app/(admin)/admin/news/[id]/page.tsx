import { prisma } from "@/lib/prisma"
import { BlogForm } from "../blog-form"
import Link from "next/link"
import { notFound } from "next/navigation"
import { IconArrowLeft } from "@tabler/icons-react"
import { Button } from "@/components/ui/button"
import {
  getEditorialPollBySource,
  getPollPublicState,
} from "@/lib/editorial-polls"

interface Props {
  params: Promise<{ id: string }>
}

export default async function EditBlogPostPage({ params }: Props) {
  const { id } = await params

  const [post, categories, poll] = await Promise.all([
    prisma.blogPost.findUnique({
      where: { id },
      select: {
        id: true,
        slug: true,
        title: true,
        excerpt: true,
        content: true,
        featuredImage: true,
        categoryId: true,
        type: true,
        status: true,
      },
    }),
    prisma.blogCategory.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    getEditorialPollBySource("blog", id),
  ])

  if (!post) {
    notFound()
  }

  const initialPoll = poll ? await getPollPublicState(poll) : null

  return (
    <div className="px-4 lg:px-6">
      <div className="mb-6">
        <Button variant="ghost" size="sm" asChild className="mb-4">
          <Link href="/admin/news">
            <IconArrowLeft className="mr-2 size-4" />
            Volver a News
          </Link>
        </Button>
        <h2 className="text-2xl font-bold">Editar Noticia</h2>
        <p className="text-muted-foreground">
          Modifica la publicación: {post.title}
        </p>
      </div>

      <BlogForm post={post} categories={categories} initialPoll={initialPoll} />
    </div>
  )
}
