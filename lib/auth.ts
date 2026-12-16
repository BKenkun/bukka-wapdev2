import NextAuth from "next-auth"
import Credentials from "next-auth/providers/credentials"
import { compare } from "bcryptjs"
import { prisma } from "@/lib/prisma"
import { authConfig } from "./auth.config"
import { mergeGuestCartIntoUser } from "@/lib/cart-session"

interface SubscriptionPlanData {
  id: string
  slug: string
  name: string
  level: number
  isFree?: boolean
  maxVideoQuality: string
  canComment: boolean
  canAccessForum: boolean
  canDownload: boolean
  canAccessExclusive: boolean
  canAccessLimitedEdition: boolean
  shopDiscount: number
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          return null
        }

        const email = String(credentials.email).trim()
        const password = String(credentials.password)

        if (!email || !password) {
          return null
        }

        const user = await prisma.user.findFirst({
          where: {
            email: {
              equals: email,
              mode: "insensitive",
            },
          },
          select: {
            id: true,
            email: true,
            name: true,
            image: true,
            password: true,
            isAdmin: true,
            adminRole: true,
            isVirtualProfile: true,
            subscriptionEnd: true,
            locale: true,
            SubscriptionPlan: {
              select: {
                id: true,
                slug: true,
                name: true,
                level: true,
                isFree: true,
                maxVideoQuality: true,
                canComment: true,
                canAccessForum: true,
                canDownload: true,
                canAccessExclusive: true,
                canAccessLimitedEdition: true,
                shopDiscount: true,
              },
            },
          },
        })

        if (!user || !user.password || user.isVirtualProfile) {
          return null
        }

        const isPasswordValid = await compare(password, user.password)

        if (!isPasswordValid) {
          return null
        }

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          image: user.image,
          isAdmin: user.isAdmin,
          adminRole: user.adminRole,
          SubscriptionPlan: user.SubscriptionPlan,
          subscriptionEnd: user.subscriptionEnd,
          locale: user.locale,
        }
      },
    }),
  ],
  events: {
    async signIn({ user }) {
      if (user?.id) {
        await mergeGuestCartIntoUser(user.id)
      }
    },
  },
  callbacks: {
    ...authConfig.callbacks,
    async jwt({ token, user, trigger }) {
      if (user) {
        token.id = user.id
        token.isAdmin = user.isAdmin
        token.adminRole = user.adminRole
        token.SubscriptionPlan = user.SubscriptionPlan
        token.subscriptionEnd = user.subscriptionEnd
        token.signedInAt = Date.now()
        token.locale = user.locale || "en"
      }
      // Refresh subscription info when session is updated
      if (trigger === "update" && token.id) {
        const freshUser = await prisma.user.findUnique({
          where: { id: token.id as string },
          select: {
            name: true,
            image: true,
            adminRole: true,
            subscriptionEnd: true,
            locale: true,
            SubscriptionPlan: {
              select: {
                id: true,
                slug: true,
                name: true,
                level: true,
                isFree: true,
                maxVideoQuality: true,
                canComment: true,
                canAccessForum: true,
                canDownload: true,
                canAccessExclusive: true,
                canAccessLimitedEdition: true,
                shopDiscount: true,
              },
            },
          },
        })
        if (freshUser) {
          token.name = freshUser.name
          token.picture = freshUser.image
          token.adminRole = freshUser.adminRole
          token.SubscriptionPlan = freshUser.SubscriptionPlan
          token.subscriptionEnd = freshUser.subscriptionEnd
          token.locale = freshUser.locale || "en"
        }
      }
      return token
    },
  },
})
