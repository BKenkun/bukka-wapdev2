import { redirect } from "next/navigation"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { AccountNav } from "@/components/account-nav"
import { releaseDuePerformers } from "@/lib/performer-release"
import { isPerformerNew, isPerformerScheduled } from "@/lib/performer-status"
import { getRequestLocale, getTranslations } from "@/lib/i18n/server"
import { formatLocaleDate } from "@/lib/i18n/format"
import Link from "next/link"
import Image from "next/image"

export default async function NotificationsPage() {
  const [session, locale] = await Promise.all([auth(), getRequestLocale()])
  if (!session?.user?.id) redirect("/login")

  const [t, tCommon, tPerformers] = await Promise.all([
    getTranslations("account", locale),
    getTranslations("common", locale),
    getTranslations("performers", locale),
  ])

  await releaseDuePerformers()
  const nowMs = Date.now()

  const notifications = await prisma.performerNotify.findMany({
    where: { userId: session.user.id },
    include: {
      performer: {
        select: {
          id: true,
          slug: true,
          name: true,
          profileImage: true,
          comingSoon: true,
          comingSoonDate: true,
          releasedAt: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  })

  const waiting = notifications.filter(n => isPerformerScheduled(n.performer, nowMs))
  const available = notifications.filter(n => !isPerformerScheduled(n.performer, nowMs))

  return (
    <div className="flex-1 flex flex-col font-sans" style={{ backgroundColor: "var(--global-bg)", color: "var(--text-primary)" }}>
      <div className="flex flex-col flex-1 pt-8 pb-12">
        <AccountNav />

        <div className="mt-8 w-full">
          <h2 className="font-montserrat text-[22px] font-bold leading-[28px] mb-2" style={{ color: "var(--text-primary)" }}>
            {t("notifications.myNotifications")}
          </h2>
          <p className="text-sm mb-8" style={{ color: "var(--text-muted)" }}>
            {t("notifications.performerSubtitle")}
          </p>

          {notifications.length === 0 ? (
            <div className="text-center py-16">
              <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="mx-auto mb-4" style={{ color: "var(--text-muted)" }}>
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
              <p className="text-lg font-medium mb-2" style={{ color: "var(--text-primary)" }}>
                {t("notifications.emptyAllTitle")}
              </p>
              <p className="text-sm mb-6" style={{ color: "var(--text-muted)" }}>
                {t("notifications.emptyPerformerDesc")}
              </p>
              <Link href="/performers" className="btn-primary inline-block">
                {tPerformers("browsePerformers")}
              </Link>
            </div>
          ) : (
            <div className="space-y-8">
              {/* Waiting section */}
              {waiting.length > 0 && (
                <div>
                  <h3 className="font-montserrat text-[16px] font-semibold mb-4 flex items-center gap-2" style={{ color: "var(--text-primary)" }}>
                    <span className="w-2 h-2 rounded-full bg-amber-400" />
                    {t("notifications.waitingCount", { count: waiting.length })}
                  </h3>
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                    {waiting.map((n) => (
                      <div
                        key={n.id}
                        className="flex flex-col"
                        style={{ border: "1px solid var(--border-color)" }}
                      >
                        <Link
                          href={`/performers/${n.performer.slug}`}
                          className="group relative w-full aspect-[9/16] overflow-hidden block"
                        >
                          <Image
                            src={n.performer.profileImage || "/placeholder.jpg"}
                            alt={n.performer.name}
                            fill
                            className="object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        </Link>
                        <div className="p-3 flex flex-col gap-2">
                          <Link
                            href={`/performers/${n.performer.slug}`}
                            className="font-semibold text-sm truncate hover:underline"
                            style={{ color: "var(--text-primary)" }}
                          >
                            {n.performer.name}
                          </Link>
                          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                            {tCommon("comingSoon")}
                            {n.performer.comingSoonDate && (
                              <> — {formatLocaleDate(n.performer.comingSoonDate, locale, { dateStyle: "medium" })}</>
                            )}
                          </p>
                          <UnsubscribeButton
                            performerId={n.performer.id}
                            label={t("notifications.unsubscribe")}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Available section */}
              {available.length > 0 && (
                <div>
                  <h3 className="font-montserrat text-[16px] font-semibold mb-4 flex items-center gap-2" style={{ color: "var(--text-primary)" }}>
                    <span className="w-2 h-2 rounded-full bg-green-400" />
                    {t("notifications.availableCount", { count: available.length })}
                  </h3>
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                    {available.map((n) => (
                      <Link
                        key={n.id}
                        href={`/performers/${n.performer.slug}`}
                        className="flex flex-col hover:opacity-80 transition-opacity"
                        style={{ border: "1px solid var(--border-color)" }}
                      >
                        <div className="relative w-full aspect-[9/16] overflow-hidden">
                          <Image
                            src={n.performer.profileImage || "/placeholder.jpg"}
                            alt={n.performer.name}
                            fill
                            className="object-cover"
                          />
                          {isPerformerNew(n.performer, nowMs) && (
                            <span
                              className="absolute top-3 left-3 z-10 px-2 py-0.5 text-[10px] font-bold tracking-widest uppercase"
                              style={{ backgroundColor: "var(--brand-color, #FA4860)", color: "#FFFFFF" }}
                            >
                              {tCommon("new")}
                            </span>
                          )}
                        </div>
                        <div className="p-3 flex flex-col gap-1">
                          <p className="font-semibold text-sm truncate" style={{ color: "var(--text-primary)" }}>
                            {n.performer.name}
                          </p>
                          <p className="text-xs" style={{ color: "var(--brand-color)" }}>
                            {n.notified
                              ? n.notifiedAt
                                ? t("notifications.notifiedOn", {
                                    date: formatLocaleDate(n.notifiedAt, locale, { dateStyle: "medium" }),
                                  })
                                : t("notifications.notifiedLabel")
                              : t("notifications.availableNow")}
                          </p>
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function UnsubscribeButton({ performerId, label }: { performerId: string; label: string }) {
  return (
    <form
      action={async () => {
        "use server"
        const session = await auth()
        if (!session?.user?.id) return
        await prisma.performerNotify.deleteMany({
          where: { userId: session.user.id, performerId },
        })
      }}
    >
      <button
        type="submit"
        className="w-full text-xs px-3 py-2 transition-colors hover:opacity-80"
        style={{ backgroundColor: "var(--brand-color)", color: "#FFFFFF" }}
      >
        {label}
      </button>
    </form>
  )
}
