import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { auth } from "@/auth"
import { getUserPlan, canUserAccessForum } from "@/lib/subscription-guard"
import { sanitizeForumHtml, stripForumHtmlToText } from "@/lib/forum-rich-text"

interface RouteParams {
  params: Promise<{ id: string }>
}

// GET - Get single forum post with replies
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params

    const post = await prisma.forumPost.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, name: true, image: true, subscriptionPlanId: true } },
        ForumCategory: { select: { id: true, slug: true, name: true } },
        ForumReply: {
          orderBy: { createdAt: "asc" },
          include: {
            user: { select: { id: true, name: true, image: true, subscriptionPlanId: true } },
          },
        },
      },
    })

    if (!post) {
      return NextResponse.json({ error: "Topic not found" }, { status: 404 })
    }

    // Increment view count
    await prisma.forumPost.update({
      where: { id },
      data: { viewCount: { increment: 1 } },
    })

    return NextResponse.json(post)
  } catch (error) {
    console.error("Error fetching forum post:", error)
    return NextResponse.json({ error: "Error fetching topic" }, { status: 500 })
  }
}

// PATCH - Update forum post
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authorized" }, { status: 401 })
    }

    const { id } = await params
    const body = await request.json()
    const { title, content, categoryId, isPinned, isLocked, poll } = body

    const existingPost = await prisma.forumPost.findUnique({
      where: { id },
      include: {
        user: { select: { id: true } },
        poll: {
          include: {
            options: {
              orderBy: { order: "asc" },
              include: { _count: { select: { votes: true } } },
            },
          },
        },
      },
    })

    if (!existingPost) {
      return NextResponse.json({ error: "Topic not found" }, { status: 404 })
    }

    // Check permissions
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { isAdmin: true, isModerator: true },
    })

    const isOwner = existingPost.authorId === session.user.id
    const isMod = Boolean(user?.isAdmin || user?.isModerator)

    // Only owner can edit title/content, only mod can pin/lock
    if (!isOwner && !isMod) {
      return NextResponse.json({ error: "Not authorized" }, { status: 403 })
    }

    // Check forum access for non-mod users
    if (!isMod) {
      const userPlan = await getUserPlan(session.user.id)
      if (!canUserAccessForum(userPlan)) {
        return NextResponse.json(
          { error: "You need a Gold subscription or higher to access the forum" },
          { status: 403 }
        )
      }
    }

    const updateData: Record<string, unknown> = {}
    const canEditContent = (isOwner && !existingPost.isLocked) || isMod

    // Owner (when unlocked) or Admin/Moderator can edit title, content, and category
    if (canEditContent) {
      if (title !== undefined) {
        if (typeof title !== "string" || title.trim().length < 5 || title.trim().length > 200) {
          return NextResponse.json(
            { error: "Title must be between 5 and 200 characters" },
            { status: 400 }
          )
        }
        updateData.title = title.trim()
      }
      if (content !== undefined) {
        if (typeof content !== "string" || content.length > 50000) {
          return NextResponse.json(
            { error: "Invalid content" },
            { status: 400 }
          )
        }
        const sanitizedContent = sanitizeForumHtml(content)
        if (stripForumHtmlToText(sanitizedContent).length < 20) {
          return NextResponse.json(
            { error: "Content must be at least 20 characters" },
            { status: 400 }
          )
        }
        updateData.content = sanitizedContent
      }
      if (categoryId !== undefined && typeof categoryId === "string" && categoryId.trim()) {
        const targetCategory = await prisma.forumCategory.findUnique({
          where: { id: categoryId },
          include: { SubscriptionPlan: true },
        })
        if (!targetCategory) {
          return NextResponse.json({ error: "Category not found" }, { status: 404 })
        }
        if (!isMod) {
          const userPlan = await getUserPlan(session.user.id)
          const userLevel = userPlan?.level ?? 0
          const requiredLevel = targetCategory.SubscriptionPlan?.level ?? 0
          if (userLevel < requiredLevel) {
            return NextResponse.json(
              { error: "Your subscription level does not allow posting in this category" },
              { status: 403 }
            )
          }
        }
        updateData.categoryId = categoryId
      }
    }

    // Mod can pin/lock
    if (isMod) {
      if (isPinned !== undefined) updateData.isPinned = Boolean(isPinned)
      if (isLocked !== undefined) updateData.isLocked = Boolean(isLocked)
    }

    // Optional poll create / update / delete (owner when unlocked, or mod/admin)
    type PollMutation =
      | { kind: "delete"; pollId: string }
      | {
          kind: "create"
          question: string
          multiple: boolean
          endsAt: Date | null
          options: string[]
        }
      | {
          kind: "update"
          pollId: string
          data: { endsAt?: Date | null; question?: string; multiple?: boolean }
        }
    let pollMutation: PollMutation | null = null

    if (poll !== undefined) {
      if (!canEditContent) {
        return NextResponse.json(
          { error: "This topic is locked and its poll cannot be modified" },
          { status: 403 }
        )
      }

      const existingPoll = existingPost.poll
      const existingVoteCount = existingPoll
        ? existingPoll.options.reduce((sum, opt) => sum + opt._count.votes, 0)
        : 0

      if (poll === null || (typeof poll === "object" && !Array.isArray(poll) && poll.action === "delete")) {
        if (!existingPoll) {
          return NextResponse.json({ error: "No poll attached to this topic" }, { status: 404 })
        }
        if (!isMod && existingVoteCount > 0) {
          return NextResponse.json(
            { error: "Cannot delete a poll that already has votes" },
            { status: 403 }
          )
        }
        pollMutation = { kind: "delete", pollId: existingPoll.id }
      } else if (typeof poll === "object" && !Array.isArray(poll)) {
        if (!existingPoll) {
          // Attach a new poll to this existing thread
          const question = typeof poll.question === "string" ? poll.question.trim() : ""
          if (question.length < 1 || question.length > 200) {
            return NextResponse.json(
              { error: "Poll question must be between 1 and 200 characters" },
              { status: 400 }
            )
          }
          if (!Array.isArray(poll.options)) {
            return NextResponse.json({ error: "Poll options are required" }, { status: 400 })
          }
          const options = poll.options
            .map((o: unknown) => (typeof o === "string" ? o.trim() : ""))
            .filter((o: string) => o.length > 0)
          if (options.length < 2 || options.length > 6) {
            return NextResponse.json(
              { error: "Poll must have between 2 and 6 options" },
              { status: 400 }
            )
          }
          if (options.some((o: string) => o.length > 100)) {
            return NextResponse.json(
              { error: "Poll options must be 100 characters or less" },
              { status: 400 }
            )
          }

          let endsAt: Date | null = null
          if (poll.endsAt !== undefined && poll.endsAt !== null && poll.endsAt !== "") {
            if (typeof poll.endsAt !== "string") {
              return NextResponse.json({ error: "Invalid poll closing date" }, { status: 400 })
            }
            const parsedEndsAt = new Date(poll.endsAt)
            if (Number.isNaN(parsedEndsAt.getTime())) {
              return NextResponse.json({ error: "Invalid poll closing date" }, { status: 400 })
            }
            if (parsedEndsAt.getTime() <= Date.now()) {
              return NextResponse.json(
                { error: "Poll closing date must be in the future" },
                { status: 400 }
              )
            }
            endsAt = parsedEndsAt
          }

          pollMutation = {
            kind: "create",
            question,
            multiple: poll.multiple === true,
            endsAt,
            options,
          }
        } else {
          // Update existing poll (closing date / close now / reopen, and question if 0 votes or mod)
          const pollUpdate: { endsAt?: Date | null; question?: string; multiple?: boolean } = {}

          if (poll.closeNow === true) {
            pollUpdate.endsAt = new Date(Date.now() - 1000)
          } else if (poll.reopen === true) {
            pollUpdate.endsAt = null
          } else if (poll.endsAt !== undefined) {
            if (poll.endsAt === null || poll.endsAt === "") {
              pollUpdate.endsAt = null
            } else if (typeof poll.endsAt === "string") {
              const parsedEndsAt = new Date(poll.endsAt)
              if (Number.isNaN(parsedEndsAt.getTime())) {
                return NextResponse.json({ error: "Invalid poll closing date" }, { status: 400 })
              }
              pollUpdate.endsAt = parsedEndsAt
            } else {
              return NextResponse.json({ error: "Invalid poll closing date" }, { status: 400 })
            }
          }

          if (poll.question !== undefined && (isMod || existingVoteCount === 0)) {
            const question = typeof poll.question === "string" ? poll.question.trim() : ""
            if (question.length < 1 || question.length > 200) {
              return NextResponse.json(
                { error: "Poll question must be between 1 and 200 characters" },
                { status: 400 }
              )
            }
            pollUpdate.question = question
          }

          if (typeof poll.multiple === "boolean" && (isMod || existingVoteCount === 0)) {
            pollUpdate.multiple = poll.multiple
          }

          if (Object.keys(pollUpdate).length > 0) {
            pollMutation = { kind: "update", pollId: existingPoll.id, data: pollUpdate }
          }
        }
      } else {
        return NextResponse.json({ error: "Invalid poll payload" }, { status: 400 })
      }
    }

    if (Object.keys(updateData).length === 0 && !pollMutation) {
      return NextResponse.json({ error: "No changes to apply" }, { status: 400 })
    }

    if (pollMutation) {
      if (pollMutation.kind === "delete") {
        await prisma.forumPoll.delete({ where: { id: pollMutation.pollId } })
      } else if (pollMutation.kind === "create") {
        await prisma.forumPoll.create({
          data: {
            postId: id,
            question: pollMutation.question,
            multiple: pollMutation.multiple,
            endsAt: pollMutation.endsAt,
            options: {
              create: pollMutation.options.map((text, index) => ({ text, order: index })),
            },
          },
        })
      } else if (pollMutation.kind === "update") {
        await prisma.forumPoll.update({
          where: { id: pollMutation.pollId },
          data: pollMutation.data,
        })
      }
    }

    const post =
      Object.keys(updateData).length > 0
        ? await prisma.forumPost.update({
            where: { id },
            data: updateData,
            include: {
              user: { select: { id: true, name: true, image: true } },
              ForumCategory: { select: { id: true, slug: true, name: true } },
              poll: {
                include: {
                  options: {
                    orderBy: { order: "asc" },
                    include: { _count: { select: { votes: true } } },
                  },
                },
              },
            },
          })
        : await prisma.forumPost.findUnique({
            where: { id },
            include: {
              user: { select: { id: true, name: true, image: true } },
              ForumCategory: { select: { id: true, slug: true, name: true } },
              poll: {
                include: {
                  options: {
                    orderBy: { order: "asc" },
                    include: { _count: { select: { votes: true } } },
                  },
                },
              },
            },
          })

    return NextResponse.json(post)
  } catch (error) {
    console.error("Error updating forum post:", error)
    return NextResponse.json({ error: "Error updating topic" }, { status: 500 })
  }
}

// DELETE - Delete forum post
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth()

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Not authorized" }, { status: 401 })
    }

    const { id } = await params

    const existingPost = await prisma.forumPost.findUnique({
      where: { id },
    })

    if (!existingPost) {
      return NextResponse.json({ error: "Topic not found" }, { status: 404 })
    }

    // Check permissions
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { isAdmin: true, isModerator: true },
    })

    const isOwner = existingPost.authorId === session.user.id
    const isMod = user?.isAdmin || user?.isModerator

    if (!isOwner && !isMod) {
      return NextResponse.json({ error: "Not authorized" }, { status: 403 })
    }

    // Check forum access for non-mod users
    if (!isMod) {
      const userPlan = await getUserPlan(session.user.id)
      if (!canUserAccessForum(userPlan)) {
        return NextResponse.json(
          { error: "You need a Gold subscription or higher to access the forum" },
          { status: 403 }
        )
      }
    }

    await prisma.forumPost.delete({ where: { id } })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Error deleting forum post:", error)
    return NextResponse.json({ error: "Error deleting topic" }, { status: 500 })
  }
}
