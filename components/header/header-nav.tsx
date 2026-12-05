"use client"

import { useState, useRef, useMemo } from "react"
import Link from "next/link"
import type { MegamenuPerformer, NavItemWithMegamenu } from "@/types/megamenu"
import { Megamenu } from "./megamenu"

function shufflePerformers(pool: MegamenuPerformer[], avoidFirstId?: string | null): MegamenuPerformer[] {
  const copy = [...pool]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const tmp = copy[i]
    copy[i] = copy[j]
    copy[j] = tmp
  }
  if (avoidFirstId && copy.length > 1 && copy[0].id === avoidFirstId) {
    const swapIdx = 1 + Math.floor(Math.random() * (copy.length - 1))
    const tmp = copy[0]
    copy[0] = copy[swapIdx]
    copy[swapIdx] = tmp
  }
  return copy
}

function getStoredLastPerformerId(menuKey: string): string | null {
  try {
    return window.sessionStorage.getItem(`bukka:megamenu:last-performer:${menuKey}`)
  } catch {
    return null
  }
}

function setStoredLastPerformerId(menuKey: string, performerId: string): void {
  try {
    window.sessionStorage.setItem(`bukka:megamenu:last-performer:${menuKey}`, performerId)
  } catch {
    // Ignore storage failures in restricted browsing modes
  }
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
  const [openMegamenu, setOpenMegamenu] = useState<string | null>(null)
  const [selectedPerformerByKey, setSelectedPerformerByKey] = useState<Record<string, MegamenuPerformer>>({})
  const timeoutRef = useRef<NodeJS.Timeout | null>(null)
  const shuffleQueuesRef = useRef<Record<string, MegamenuPerformer[]>>({})
  const lastShownIdRef = useRef<Record<string, string | null>>({})

  const megamenuLink = openMegamenu
    ? links.find((link, index) => (link.id || String(index)) === openMegamenu)
    : null

  const pickNextRandomPerformer = (key: string, pool: MegamenuPerformer[]) => {
    if (pool.length === 0) return
    if (pool.length === 1) {
      lastShownIdRef.current[key] = pool[0].id
      setStoredLastPerformerId(key, pool[0].id)
      setSelectedPerformerByKey((prev) => ({ ...prev, [key]: pool[0] }))
      return
    }

    const poolIds = new Set(pool.map((p) => p.id))
    const existingQueue = (shuffleQueuesRef.current[key] || []).filter((p) => poolIds.has(p.id))
    const lastId = lastShownIdRef.current[key] ?? getStoredLastPerformerId(key)

    const queue =
      existingQueue.length > 0 ? existingQueue : shufflePerformers(pool, lastId)

    const next = queue.shift()!
    shuffleQueuesRef.current[key] = queue
    lastShownIdRef.current[key] = next.id
    setStoredLastPerformerId(key, next.id)
    setSelectedPerformerByKey((prev) => ({ ...prev, [key]: next }))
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
      if (
        targetLink?.megamenu?.performerMode === "random" &&
        targetLink.megamenu.performerPool &&
        targetLink.megamenu.performerPool.length > 0
      ) {
        pickNextRandomPerformer(key, targetLink.megamenu.performerPool)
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
    if (base.performerMode === "random") {
      const picked = selectedPerformerByKey[openMegamenu]
      if (picked) {
        return {
          ...base,
          performers: [picked],
        }
      }
    }
    return base
  }, [openMegamenu, megamenuLink, selectedPerformerByKey])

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
      {activeMegamenuData && (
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
              <Megamenu data={activeMegamenuData} />
            </div>
          </div>
        </div>
      )}
    </>
  )
}
