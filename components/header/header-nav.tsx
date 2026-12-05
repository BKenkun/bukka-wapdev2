"use client"

import { useState, useRef, useMemo, useEffect } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import type {
  MegamenuPerformer,
  MegamenuPerformerMixBuckets,
  MegamenuProduct,
  MegamenuVideo,
  NavItemWithMegamenu,
} from "@/types/megamenu"
import {
  composePerformerMix,
  MAX_INFINITE_CAROUSEL_ITEMS,
  normalizeProductAutoCount,
} from "@/lib/megamenu-performer"
import { Megamenu } from "./megamenu"

function shuffleItems<T extends { id: string }>(
  pool: T[],
  avoidFirstIds?: Set<string> | null
): T[] {
  const copy = [...pool]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const tmp = copy[i]
    copy[i] = copy[j]
    copy[j] = tmp
  }
  if (avoidFirstIds && avoidFirstIds.size > 0 && copy.length > 1) {
    // Partition fresh (not recently visible) items ahead of recently visible ones while preserving random order within each group
    const fresh: T[] = []
    const recent: T[] = []
    for (const item of copy) {
      if (avoidFirstIds.has(item.id)) {
        recent.push(item)
      } else {
        fresh.push(item)
      }
    }
    if (fresh.length > 0) {
      return [...fresh, ...recent]
    }
  }
  return copy
}

function getStoredLastIds(storagePrefix: string, menuKey: string): string[] {
  try {
    const raw = window.sessionStorage.getItem(`${storagePrefix}:${menuKey}`)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : []
  } catch {
    return []
  }
}

function setStoredLastIds(storagePrefix: string, menuKey: string, ids: string[]): void {
  try {
    window.sessionStorage.setItem(`${storagePrefix}:${menuKey}`, JSON.stringify(ids))
  } catch {
    // Ignore storage failures in restricted browsing modes
  }
}

const LAST_PERFORMERS_STORAGE_PREFIX = "bukka:megamenu:last-performers"
const LAST_PRODUCTS_STORAGE_PREFIX = "bukka:megamenu:last-products"
const LAST_SECONDARY_VIDEOS_STORAGE_PREFIX = "bukka:megamenu:last-secondary-videos"

interface MixQueueState {
  scheduled: MegamenuPerformer[]
  newPublished: MegamenuPerformer[]
  published: MegamenuPerformer[]
}

interface NavLinkProps {
  href: string
  children: React.ReactNode
  openInNewTab?: boolean
  highlight?: boolean
  highlightColor?: string | null
}

interface HeaderNavProps {
  links: NavItemWithMegamenu[]
}

function NavLink({ href, children, openInNewTab, highlight, highlightColor }: NavLinkProps) {
  return (
    <Link
      href={href}
      target={openInNewTab ? "_blank" : undefined}
      rel={openInNewTab ? "noopener noreferrer" : undefined}
      className="text-sm xl:text-base leading-6 hover:opacity-80 transition-opacity whitespace-nowrap"
      style={{
        color: highlight && highlightColor ? highlightColor : "var(--header-nav-text)",
        fontSize: "var(--header-nav-font-size)",
        fontWeight: "var(--header-nav-font-weight)" as React.CSSProperties["fontWeight"],
        fontFamily: "var(--global-font)",
      }}
    >
      {children}
    </Link>
  )
}

export function HeaderNav({ links }: HeaderNavProps) {
  const pathname = usePathname()
  const [openMegamenu, setOpenMegamenu] = useState<string | null>(null)

  useEffect(() => {
    setOpenMegamenu(null)
  }, [pathname])
  const [selectedPerformersByKey, setSelectedPerformersByKey] = useState<
    Record<string, MegamenuPerformer[]>
  >({})
  const [selectedProductsByKey, setSelectedProductsByKey] = useState<
    Record<string, MegamenuProduct[]>
  >({})
  const [selectedSecondaryVideosByKey, setSelectedSecondaryVideosByKey] = useState<
    Record<string, MegamenuVideo[]>
  >({})
  const timeoutRef = useRef<NodeJS.Timeout | null>(null)
  const shuffleQueuesRef = useRef<Record<string, MegamenuPerformer[]>>({})
  const mixQueuesRef = useRef<Record<string, MixQueueState>>({})
  const lastShownIdsRef = useRef<Record<string, string[]>>({})
  const productQueuesRef = useRef<Record<string, MegamenuProduct[]>>({})
  const lastShownProductIdsRef = useRef<Record<string, string[]>>({})
  const secondaryVideoQueuesRef = useRef<Record<string, MegamenuVideo[]>>({})
  const lastShownSecondaryVideoIdsRef = useRef<Record<string, string[]>>({})

  const megamenuLink = openMegamenu
    ? links.find((link, index) => (link.id || String(index)) === openMegamenu)
    : null

  const pickNextRandomPerformer = (key: string, pool: MegamenuPerformer[]) => {
    if (pool.length === 0) return
    if (pool.length === 1) {
      lastShownIdsRef.current[key] = [pool[0].id]
      setStoredLastIds(LAST_PERFORMERS_STORAGE_PREFIX, key, [pool[0].id])
      setSelectedPerformersByKey((prev) => ({ ...prev, [key]: [pool[0]] }))
      return
    }

    const poolIds = new Set(pool.map((p) => p.id))
    const existingQueue = (shuffleQueuesRef.current[key] || []).filter((p) => poolIds.has(p.id))
    const lastIds = new Set(
      lastShownIdsRef.current[key] ?? getStoredLastIds(LAST_PERFORMERS_STORAGE_PREFIX, key)
    )

    const queue =
      existingQueue.length > 0 ? existingQueue : shuffleItems(pool, lastIds)

    const next = queue.shift()!
    shuffleQueuesRef.current[key] = queue
    lastShownIdsRef.current[key] = [next.id]
    setStoredLastIds(LAST_PERFORMERS_STORAGE_PREFIX, key, [next.id])
    setSelectedPerformersByKey((prev) => ({ ...prev, [key]: [next] }))
  }

  const pickNextMixPerformers = (key: string, buckets: MegamenuPerformerMixBuckets) => {
    const avoidIds = new Set(
      lastShownIdsRef.current[key] ?? getStoredLastIds(LAST_PERFORMERS_STORAGE_PREFIX, key)
    )

    const currentQueues: MixQueueState = mixQueuesRef.current[key] || {
      scheduled: [],
      newPublished: [],
      published: [],
    }

    const takeFromBucket = (
      bucketName: "scheduled" | "newPublished" | "published"
    ): MegamenuPerformer | undefined => {
      const source = buckets[bucketName]
      if (source.length === 0) return undefined
      const validIds = new Set(source.map((p) => p.id))
      let queue = currentQueues[bucketName].filter((p) => validIds.has(p.id))
      if (queue.length === 0) {
        queue = shuffleItems(source, avoidIds)
      }
      const next = queue.shift()
      currentQueues[bucketName] = queue
      return next
    }

    const nextList = composePerformerMix(buckets, {
      scheduled: () => takeFromBucket("scheduled"),
      newPublished: () => takeFromBucket("newPublished"),
      published: () => takeFromBucket("published"),
    })

    mixQueuesRef.current[key] = currentQueues
    // Remember the 3 immediately visible cards so the next open prioritizes different actresses
    const visibleIds = nextList.slice(0, 3).map((p) => p.id)
    lastShownIdsRef.current[key] = visibleIds
    setStoredLastIds(LAST_PERFORMERS_STORAGE_PREFIX, key, visibleIds)
    setSelectedPerformersByKey((prev) => ({ ...prev, [key]: nextList }))
  }

  const pickNextRandomProducts = (
    key: string,
    pool: MegamenuProduct[],
    displayCount?: number
  ) => {
    if (pool.length === 0) return
    const normalizedCount = normalizeProductAutoCount(displayCount)
    const targetCount =
      normalizedCount === 0
        ? Math.min(pool.length, MAX_INFINITE_CAROUSEL_ITEMS)
        : Math.min(normalizedCount, pool.length)
    const poolIds = new Set(pool.map((p) => p.id))
    let queue = (productQueuesRef.current[key] || []).filter((p) => poolIds.has(p.id))

    const avoidIds = new Set(
      lastShownProductIdsRef.current[key] ??
        getStoredLastIds(LAST_PRODUCTS_STORAGE_PREFIX, key)
    )

    const picked: MegamenuProduct[] = []
    const pickedIds = new Set<string>()

    if (targetCount >= pool.length) {
      // Full-catalog infinite carousel: shuffle the entire pool while pushing recently visible cards behind fresh ones
      const shuffled = shuffleItems(pool, avoidIds)
      picked.push(...shuffled.slice(0, targetCount))
      productQueuesRef.current[key] = []
    } else {
      while (picked.length < targetCount) {
        if (queue.length === 0) {
          // When refilling the shuffle bag, keep items already picked in this batch and recently visible cards at the back
          const refillAvoid = new Set<string>([...avoidIds, ...pickedIds])
          queue = shuffleItems(pool, refillAvoid)
        }
        const candidate = queue.shift()
        if (!candidate) break
        if (!pickedIds.has(candidate.id)) {
          pickedIds.add(candidate.id)
          picked.push(candidate)
        }
      }
      productQueuesRef.current[key] = queue
    }

    const visibleIds = picked.slice(0, 3).map((p) => p.id)
    lastShownProductIdsRef.current[key] = visibleIds
    setStoredLastIds(LAST_PRODUCTS_STORAGE_PREFIX, key, visibleIds)
    setSelectedProductsByKey((prev) => ({ ...prev, [key]: picked }))
  }

  const pickNextRandomSecondaryVideos = (key: string, pool: MegamenuVideo[]) => {
    if (pool.length === 0) return
    const targetCount = Math.min(12, pool.length)
    const poolIds = new Set(pool.map((v) => v.id))
    let queue = (secondaryVideoQueuesRef.current[key] || []).filter((v) => poolIds.has(v.id))

    const avoidIds = new Set(
      lastShownSecondaryVideoIdsRef.current[key] ??
        getStoredLastIds(LAST_SECONDARY_VIDEOS_STORAGE_PREFIX, key)
    )

    const picked: MegamenuVideo[] = []
    const pickedIds = new Set<string>()

    if (targetCount >= pool.length) {
      const shuffled = shuffleItems(pool, avoidIds)
      picked.push(...shuffled.slice(0, targetCount))
      secondaryVideoQueuesRef.current[key] = []
    } else {
      while (picked.length < targetCount) {
        if (queue.length === 0) {
          const refillAvoid = new Set<string>([...avoidIds, ...pickedIds])
          queue = shuffleItems(pool, refillAvoid)
        }
        const candidate = queue.shift()
        if (!candidate) break
        if (!pickedIds.has(candidate.id)) {
          pickedIds.add(candidate.id)
          picked.push(candidate)
        }
      }
      secondaryVideoQueuesRef.current[key] = queue
    }

    const visibleIds = picked.slice(0, 3).map((v) => v.id)
    lastShownSecondaryVideoIdsRef.current[key] = visibleIds
    setStoredLastIds(LAST_SECONDARY_VIDEOS_STORAGE_PREFIX, key, visibleIds)
    setSelectedSecondaryVideosByKey((prev) => ({ ...prev, [key]: picked }))
  }

  const handleMouseEnter = (key: string) => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current)
      timeoutRef.current = null
    }

    const isFreshOpen = openMegamenu !== key
    setOpenMegamenu(key)

    if (isFreshOpen) {
      const targetLink = links.find((link, index) => (link.id || String(index)) === key)
      const megamenu = targetLink?.megamenu
      if (
        megamenu?.performerMode === "random" &&
        megamenu.performerPool &&
        megamenu.performerPool.length > 0
      ) {
        pickNextRandomPerformer(key, megamenu.performerPool)
      } else if (
        megamenu?.performerMode === "mix" &&
        megamenu.performerMixBuckets
      ) {
        pickNextMixPerformers(key, megamenu.performerMixBuckets)
      }

      if (
        megamenu?.productMode === "random" &&
        megamenu.productPool &&
        megamenu.productPool.length > 0
      ) {
        pickNextRandomProducts(key, megamenu.productPool, megamenu.productDisplayCount)
      }

      if (
        megamenu?.secondaryVideoMode === "random" &&
        megamenu.secondaryVideoPool &&
        megamenu.secondaryVideoPool.length > 0
      ) {
        pickNextRandomSecondaryVideos(key, megamenu.secondaryVideoPool)
      }
    }
  }

  const handleMouseLeave = () => {
    timeoutRef.current = setTimeout(() => {
      setOpenMegamenu(null)
    }, 150)
  }

  const handleMegamenuEnter = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current)
      timeoutRef.current = null
    }
  }

  const activeMegamenuData = useMemo(() => {
    if (!openMegamenu || !megamenuLink?.megamenu) return null
    const base = megamenuLink.megamenu
    let nextData = base

    if (base.performerMode === "random" || base.performerMode === "mix") {
      const picked = selectedPerformersByKey[openMegamenu]
      if (picked && picked.length > 0) {
        nextData = {
          ...nextData,
          performers: picked,
        }
      }
    }

    if (base.productMode === "random") {
      const pickedProducts = selectedProductsByKey[openMegamenu]
      if (pickedProducts && pickedProducts.length > 0) {
        nextData = {
          ...nextData,
          products: pickedProducts,
        }
      }
    }

    if (base.secondaryVideoMode === "random") {
      const pickedSecondary = selectedSecondaryVideosByKey[openMegamenu]
      if (pickedSecondary && pickedSecondary.length > 0) {
        nextData = {
          ...nextData,
          secondaryVideos: pickedSecondary,
        }
      }
    }

    return nextData
  }, [
    openMegamenu,
    megamenuLink,
    selectedPerformersByKey,
    selectedProductsByKey,
    selectedSecondaryVideosByKey,
  ])

  return (
    <>
      <nav className="flex items-center justify-center w-full">
        <div className="flex items-center gap-[45px] flex-wrap justify-center">
          {links.map((link, index) => {
            const key = link.id || String(index)

            if (link.hasMegamenu && link.megamenu) {
              return (
                <Link
                  key={key}
                  href={link.url}
                  target={link.openInNewTab ? "_blank" : undefined}
                  rel={link.openInNewTab ? "noopener noreferrer" : undefined}
                  onMouseEnter={() => handleMouseEnter(key)}
                  onMouseLeave={handleMouseLeave}
                  className="text-sm xl:text-base leading-6 hover:opacity-80 transition-opacity whitespace-nowrap flex items-center gap-1"
                  style={{
                    color: link.highlight && link.highlightColor ? link.highlightColor : "var(--header-nav-text)",
                    fontSize: "var(--header-nav-font-size)",
                    fontWeight: "var(--header-nav-font-weight)" as React.CSSProperties["fontWeight"],
                    fontFamily: "var(--global-font)",
                  }}
                >
                  {link.label}
                  <svg
                    className={`w-3 h-3 transition-transform ${openMegamenu === key ? 'rotate-180' : ''}`}
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </Link>
              )
            }

            return (
              <NavLink
                key={key}
                href={link.url}
                openInNewTab={link.openInNewTab}
                highlight={link.highlight}
                highlightColor={link.highlightColor}
              >
                {link.label}
              </NavLink>
            )
          })}
        </div>
      </nav>

      {/* Megamenu dropdown - centered, compact */}
      {activeMegamenuData && openMegamenu && (
        <div
          className="fixed left-0 right-0 top-[72px] z-50 flex justify-center"
          onMouseEnter={handleMegamenuEnter}
          onMouseLeave={handleMouseLeave}
        >
          <div
            className="w-full shadow-lg border-b"
            style={{
              backgroundColor: "var(--global-bg)",
              borderColor: "var(--text-muted, rgba(255,255,255,0.1))",
            }}
          >
            <div className="max-w-[1400px] mx-auto">
              <Megamenu key={openMegamenu} data={activeMegamenuData} />
            </div>
          </div>
        </div>
      )}
    </>
  )
}
