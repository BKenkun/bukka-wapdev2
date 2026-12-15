"use client"

import { Search, LogOut } from "lucide-react"
import { Suspense, useState, useEffect } from "react"
import Link from "next/link"
import { useSession } from "next-auth/react"
import { useSearchParams, useRouter } from "next/navigation"
import { toast } from "sonner"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { CartButton } from "@/components/cart/cart-button"
import { SearchModal } from "@/components/search/search-modal"
import { GuestMenuDropdown } from "./guest-menu-dropdown"
import { useAuthModal } from "@/components/auth/auth-modal-provider"
import { performClientSignOut } from "@/lib/client-logout"
import { useTranslations } from "@/components/locale-provider"
import { LocaleSwitcher } from "@/components/locale-switcher"
import type { GuestMenuData } from "@/lib/get-guest-menu"

interface HeaderActionsProps {
  guestMenu?: GuestMenuData | null
}

function AuthQueryParamsHandler() {
  const { openAuthModal } = useAuthModal()
  const searchParams = useSearchParams()
  const router = useRouter()
  const t = useTranslations("nav")

  useEffect(() => {
    const registered = searchParams.get("registered")
    const login = searchParams.get("login")
    const register = searchParams.get("register")
    const forgotPassword = searchParams.get("forgot-password")
    // "email-verified" (no "verified": ese parámetro lo usan los filtros de /performers)
    const emailVerified = searchParams.get("email-verified")
    const error = searchParams.get("error")

    if (registered === "true") {
      toast.success(t("accountCreatedTitle"), {
        description: t("accountCreatedDesc"),
        duration: 5000,
      })
      router.replace("/", { scroll: false })
    }

    if (emailVerified === "true") {
      toast.success(t("emailVerifiedTitle"), {
        description: t("emailVerifiedDesc"),
        duration: 5000,
      })
    }

    if (error) {
      toast.error(decodeURIComponent(error), {
        duration: 5000,
      })
    }

    if (login === "true") {
      const cb = searchParams.get("callbackUrl")
      openAuthModal({ view: "login", callbackUrl: cb })
      router.replace("/", { scroll: false })
    }

    if (register === "true") {
      openAuthModal({ view: "register" })
      router.replace("/", { scroll: false })
    }

    if (forgotPassword === "true") {
      openAuthModal({ view: "forgot-password" })
      router.replace("/", { scroll: false })
    }
  }, [searchParams, router, openAuthModal, t])

  return null
}

export function HeaderActions({ guestMenu }: HeaderActionsProps) {
  const [mounted, setMounted] = useState(false)
  const [isSearchOpen, setIsSearchOpen] = useState(false)
  const [isSigningOut, setIsSigningOut] = useState(false)
  const { data: session, status } = useSession()
  const { openAuthModal } = useAuthModal()
  const t = useTranslations("nav")

  useEffect(() => {
    setMounted(true)
  }, [])

  const handleSignOut = async () => {
    if (isSigningOut) return
    setIsSigningOut(true)
    await performClientSignOut({ redirectTo: "/" })
  }

  return (
    <>
      <div className="flex items-center gap-1.5 sm:gap-[11px]">
        {/* Language switcher */}
        <LocaleSwitcher variant="header" align="end" />

        {/* Search icon - opens modal */}
        <button
          onClick={() => setIsSearchOpen(true)}
          className="p-0.5 sm:p-1 hover:opacity-80 transition-opacity cursor-pointer"
          style={{ color: "var(--header-nav-text)" }}
          aria-label="Search"
        >
          <Search className="w-[17px] h-[17px] sm:w-5 sm:h-5" />
        </button>

        {!mounted || status === "loading" ? (
          <div className="w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-zinc-400/40 animate-pulse" />
        ) : session?.user ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                aria-label={t("userMenu")}
                className="p-0.5 sm:p-1 cursor-pointer hover:opacity-80 transition-opacity"
                style={{ color: "var(--header-nav-text)" }}
              >
                <svg className="w-[17px] h-[16px] sm:w-5 sm:h-[19px]" viewBox="0 0 20 19" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path
                    d="M19.4082 17.6276C17.9803 15.1591 15.78 13.3891 13.2122 12.5501C14.4824 11.7939 15.4692 10.6417 16.0212 9.27048C16.5731 7.89922 16.6597 6.38468 16.2676 4.95945C15.8755 3.53422 15.0264 2.27711 13.8506 1.38117C12.6749 0.485228 11.2376 0 9.75941 0C8.28122 0 6.84391 0.485228 5.66818 1.38117C4.49246 2.27711 3.64334 3.53422 3.25123 4.95945C2.85911 6.38468 2.94569 7.89922 3.49765 9.27048C4.04961 10.6417 5.03644 11.7939 6.3066 12.5501C3.73878 13.3882 1.53847 15.1582 0.110659 17.6276C0.0582987 17.7129 0.0235684 17.8079 0.00851736 17.9069C-0.00653367 18.006 -0.00160057 18.107 0.0230256 18.2041C0.0476518 18.3011 0.0914723 18.3923 0.151901 18.4722C0.212331 18.552 0.288144 18.619 0.37487 18.6691C0.461595 18.7192 0.557476 18.7514 0.656854 18.7638C0.756232 18.7763 0.857095 18.7687 0.953492 18.7415C1.04989 18.7143 1.13987 18.6681 1.21812 18.6056C1.29637 18.5431 1.3613 18.4656 1.4091 18.3776C3.17535 15.3251 6.29722 13.5026 9.75941 13.5026C13.2216 13.5026 16.3435 15.3251 18.1097 18.3776C18.1575 18.4656 18.2225 18.5431 18.3007 18.6056C18.379 18.6681 18.4689 18.7143 18.5653 18.7415C18.6617 18.7687 18.7626 18.7763 18.862 18.7638C18.9613 18.7514 19.0572 18.7192 19.1439 18.6691C19.2307 18.619 19.3065 18.552 19.3669 18.4722C19.4273 18.3923 19.4712 18.3011 19.4958 18.2041C19.5204 18.107 19.5254 18.006 19.5103 17.9069C19.4952 17.8079 19.4605 17.7129 19.4082 17.6276ZM4.50941 6.75255C4.50941 5.7142 4.81732 4.69917 5.39419 3.83581C5.97107 2.97245 6.79101 2.29954 7.75032 1.90218C8.70963 1.50482 9.76523 1.40086 10.7836 1.60343C11.802 1.806 12.7375 2.30601 13.4717 3.04024C14.2059 3.77447 14.706 4.70993 14.9085 5.72833C15.1111 6.74673 15.0071 7.80233 14.6098 8.76164C14.2124 9.72095 13.5395 10.5409 12.6762 11.1178C11.8128 11.6946 10.7978 12.0026 9.75941 12.0026C8.36748 12.0011 7.03299 11.4475 6.04874 10.4632C5.0645 9.47897 4.5109 8.14448 4.50941 6.75255Z"
                    fill="currentColor"
                  />
                </svg>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56" style={{ backgroundColor: "var(--global-bg)", borderColor: "var(--footer-border-color)" }}>
              <div className="px-2 py-1.5">
                <p className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>{session.user.name || t("user")}</p>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>{session.user.email}</p>
              </div>
              <DropdownMenuSeparator style={{ backgroundColor: "var(--footer-border-color)" }} />
              <DropdownMenuItem asChild style={{ color: "var(--text-primary)" }}>
                <Link href="/my-account">{t("myAccount")}</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild style={{ color: "var(--text-primary)" }}>
                <Link href="/my-account/favorites">{t("favorites")}</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild style={{ color: "var(--text-primary)" }}>
                <Link href="/my-account/settings">{t("settings")}</Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator style={{ backgroundColor: "var(--footer-border-color)" }} />
              <DropdownMenuItem
                disabled={isSigningOut}
                onSelect={(e) => {
                  e.preventDefault()
                  void handleSignOut()
                }}
                className="cursor-pointer"
                style={{ color: "var(--brand-color)" }}
              >
                <LogOut className="mr-2 h-4 w-4" />
                {isSigningOut ? t("loggingOut") : t("logOut")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <GuestMenuDropdown
            menuData={guestMenu || null}
            onLoginClick={() => openAuthModal({ view: "login" })}
            onRegisterClick={() => openAuthModal({ view: "register" })}
          />
        )}

        <CartButton />
      </div>

      <Suspense fallback={null}>
        <AuthQueryParamsHandler />
      </Suspense>
      <SearchModal open={isSearchOpen} onOpenChange={setIsSearchOpen} />
    </>
  )
}
