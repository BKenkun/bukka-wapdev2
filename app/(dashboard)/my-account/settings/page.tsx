"use client"

import { useState, useEffect, useMemo } from "react"
import Link from "next/link"
import { useSession } from "next-auth/react"
import { useRouter } from "next/navigation"
import { AccountNav } from "@/components/account-nav"
import { toast } from "sonner"
import { z } from "zod"
import {
  Award,
  Bell,
  Check,
  Clock,
  Lock,
  RefreshCw,
  Shield,
  X,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import {
  COMMUNITY_ROLE_OPTIONS,
  RELATIONSHIP_STATUS_OPTIONS,
  TENURE_GRACE_PERIOD_DAYS,
  TENURE_TIERS,
  resolveUserBadges,
  type CommunityRoleKey,
  type RelationshipStatusKey,
  type ResolvedUserBadges,
  type TenureProgress,
} from "@/lib/user-badges"
import { CommunityAuthorHeader } from "@/components/user-badge-strip"

const profileSchema = z.object({
  nombre: z
    .string()
    .min(1, "Name is required")
    .max(100, "Name cannot exceed 100 characters"),
  username: z
    .string()
    .min(3, "Username must be at least 3 characters")
    .max(30, "Username cannot exceed 30 characters")
    .regex(/^[a-zA-Z0-9_]+$/, "Only letters, numbers, and underscores")
    .optional()
    .or(z.literal("")),
  bio: z
    .string()
    .max(500, "Bio cannot exceed 500 characters")
    .optional()
    .or(z.literal("")),
})

const passwordSchema = z
  .object({
    actual: z.string().min(1, "Current password is required"),
    nueva: z
      .string()
      .min(8, "At least 8 characters")
      .regex(/[a-z]/, "Must contain at least one lowercase letter")
      .regex(/[A-Z]/, "Must contain at least one uppercase letter")
      .regex(/\d/, "Must contain at least one number"),
    confirmar: z.string().min(1, "Please confirm the new password"),
  })
  .refine((data) => data.nueva === data.confirmar, {
    message: "Passwords do not match",
    path: ["confirmar"],
  })

interface UserData {
  id: string
  email: string
  name: string | null
  username: string | null
  bio: string | null
  isFounder: boolean
  isPerformer: boolean
  isAdmin: boolean
  isModerator: boolean
  performerSlug: string | null
  relationshipStatus: RelationshipStatusKey | null
  communityRole: CommunityRoleKey | null
  totalComments: number
  badges: ResolvedUserBadges
  tenureProgress: TenureProgress
  canCustomizeBadges: boolean
  subscriptionPlan: {
    id: string
    slug: string
    name: string
    level: number
    isFree?: boolean
  } | null
  subscriptionStart: string | null
  subscriptionEnd: string | null
  notifyEmail: boolean
  notifyNewContent: boolean
  notifySubscription: boolean
  notifyMarketing: boolean
}

interface FormErrors {
  nombre?: string
  username?: string
  bio?: string
}

interface PasswordErrors {
  actual?: string
  nueva?: string
  confirmar?: string
}

export default function ConfiguracionPage() {
  const { data: session, status, update } = useSession()
  const router = useRouter()
  const userId = session?.user?.id ?? null

  const [saving, setSaving] = useState(false)
  const [savingBadges, setSavingBadges] = useState(false)
  const [savingPassword, setSavingPassword] = useState(false)
  const [savingNotifications, setSavingNotifications] = useState(false)
  const [loadingUser, setLoadingUser] = useState(true)

  const [formErrors, setFormErrors] = useState<FormErrors>({})
  const [passwordErrors, setPasswordErrors] = useState<PasswordErrors>({})

  const [formData, setFormData] = useState({
    nombre: "",
    email: "",
    username: "",
    bio: "",
  })

  const [badgeConfig, setBadgeConfig] = useState<{
    relationshipStatus: RelationshipStatusKey | ""
    communityRole: CommunityRoleKey | ""
  }>({
    relationshipStatus: "",
    communityRole: "",
  })

  const [userMeta, setUserMeta] = useState<{
    id: string
    isFounder: boolean
    isPerformer: boolean
    isAdmin: boolean
    isModerator: boolean
    performerSlug: string | null
    totalComments: number
    badges: ResolvedUserBadges
    tenureProgress: TenureProgress
    canCustomizeBadges: boolean
  } | null>(null)

  const [passwordData, setPasswordData] = useState({
    actual: "",
    nueva: "",
    confirmar: "",
  })

  const [notifications, setNotifications] = useState({
    email: true,
    newContent: true,
    subscription: false,
    marketing: false,
  })

  const [subscriptionData, setSubscriptionData] = useState<{
    plan: UserData["subscriptionPlan"]
    start: string | null
    end: string | null
  } | null>(null)

  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/?login=true")
    }
  }, [status, router])

  useEffect(() => {
    if (!userId) return
    const controller = new AbortController()

    const fetchUserData = async () => {
      setLoadingUser(true)
      try {
        const res = await fetch("/api/user", { signal: controller.signal })
        if (res.ok) {
          const data = await res.json()
          const user: UserData = data.user
          setFormData({
            nombre: user.name || "",
            email: user.email || "",
            username: user.username || "",
            bio: user.bio || "",
          })
          setBadgeConfig({
            relationshipStatus: user.relationshipStatus || "",
            communityRole: user.communityRole || "",
          })
          setUserMeta({
            id: user.id,
            isFounder: user.isFounder,
            isPerformer: user.isPerformer,
            isAdmin: user.isAdmin,
            isModerator: user.isModerator,
            performerSlug: user.performerSlug,
            totalComments: user.totalComments ?? 0,
            badges: user.badges,
            tenureProgress: user.tenureProgress,
            canCustomizeBadges: user.canCustomizeBadges,
          })
          setNotifications({
            email: user.notifyEmail,
            newContent: user.notifyNewContent,
            subscription: user.notifySubscription,
            marketing: user.notifyMarketing,
          })
          setSubscriptionData({
            plan: user.subscriptionPlan,
            start: user.subscriptionStart,
            end: user.subscriptionEnd,
          })
        }
      } catch (error) {
        if ((error as { name?: string })?.name !== "AbortError") {
          console.error("Error fetching user data:", error)
        }
      } finally {
        setLoadingUser(false)
      }
    }

    void fetchUserData()
    return () => controller.abort()
  }, [userId])

  // Live preview of badges reflecting unsaved dropdown changes immediately
  const previewBadges = useMemo<ResolvedUserBadges>(() => {
    if (!userMeta) return { primary: null, custom: null }
    const customResolved = resolveUserBadges({
      relationshipStatus: badgeConfig.relationshipStatus || null,
      communityRole: badgeConfig.communityRole || null,
    })
    return {
      primary: userMeta.badges.primary,
      custom: customResolved.custom,
    }
  }, [userMeta, badgeConfig.relationshipStatus, badgeConfig.communityRole])

  const passwordRequirements = [
    { text: "At least 8 characters", met: passwordData.nueva.length >= 8 },
    {
      text: "Contains uppercase and lowercase letters",
      met: /[a-z]/.test(passwordData.nueva) && /[A-Z]/.test(passwordData.nueva),
    },
    { text: "Contains at least one number", met: /\d/.test(passwordData.nueva) },
  ]

  const validateProfile = () => {
    const result = profileSchema.safeParse(formData)
    if (!result.success) {
      const errors: FormErrors = {}
      result.error.errors.forEach((err) => {
        const field = err.path[0] as keyof FormErrors
        errors[field] = err.message
      })
      setFormErrors(errors)
      return false
    }
    setFormErrors({})
    return true
  }

  const validatePassword = () => {
    const result = passwordSchema.safeParse(passwordData)
    if (!result.success) {
      const errors: PasswordErrors = {}
      result.error.errors.forEach((err) => {
        const field = err.path[0] as keyof PasswordErrors
        errors[field] = err.message
      })
      setPasswordErrors(errors)
      return false
    }
    setPasswordErrors({})
    return true
  }

  const handleSaveProfile = async () => {
    if (!validateProfile()) {
      toast.error("Please fix the form errors")
      return
    }

    setSaving(true)
    try {
      const res = await fetch("/api/user", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formData.nombre,
          username: formData.username || undefined,
          bio: formData.bio || null,
        }),
      })

      if (res.ok) {
        toast.success("Profile updated successfully")
        await update()
      } else {
        const data = await res.json()
        if (data.error === "Username already taken") {
          setFormErrors({ ...formErrors, username: "This username is already taken" })
          toast.error("This username is already taken")
        } else {
          toast.error(data.error || "Error updating profile")
        }
      }
    } catch (error) {
      console.error("Error saving profile:", error)
      toast.error("Error saving changes")
    } finally {
      setSaving(false)
    }
  }

  const handleSaveBadges = async () => {
    if (!userMeta?.canCustomizeBadges) {
      toast.error("An active paid subscription is required to customize badges")
      return
    }

    setSavingBadges(true)
    try {
      const res = await fetch("/api/user", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          relationshipStatus: badgeConfig.relationshipStatus || null,
          communityRole: badgeConfig.communityRole || null,
        }),
      })

      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        if (data.user?.badges) {
          setUserMeta((prev) =>
            prev ? { ...prev, badges: data.user.badges } : prev
          )
        }
        toast.success("Your badge has been set!")
      } else {
        toast.error(data.error || "Could not update badge")
      }
    } catch (error) {
      console.error("Error saving badges:", error)
      toast.error("Error saving community badge")
    } finally {
      setSavingBadges(false)
    }
  }

  const handleChangePassword = async () => {
    if (!validatePassword()) {
      toast.error("Please fix the form errors")
      return
    }

    setSavingPassword(true)
    try {
      const res = await fetch("/api/user/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: passwordData.actual,
          newPassword: passwordData.nueva,
          confirmPassword: passwordData.confirmar,
        }),
      })

      if (res.ok) {
        toast.success("Password updated successfully")
        setPasswordData({ actual: "", nueva: "", confirmar: "" })
        setPasswordErrors({})
      } else {
        const data = await res.json()
        if (data.error === "Current password is incorrect") {
          setPasswordErrors({ ...passwordErrors, actual: "Current password is incorrect" })
          toast.error("Current password is incorrect")
        } else {
          toast.error(data.error || "Error changing password")
        }
      }
    } catch (error) {
      console.error("Error changing password:", error)
      toast.error("Error changing password")
    } finally {
      setSavingPassword(false)
    }
  }

  const handleSaveNotifications = async () => {
    setSavingNotifications(true)
    try {
      const res = await fetch("/api/user", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          notifyEmail: notifications.email,
          notifyNewContent: notifications.newContent,
          notifySubscription: notifications.subscription,
          notifyMarketing: notifications.marketing,
        }),
      })

      if (res.ok) {
        toast.success("Notification preferences updated")
      } else {
        toast.error("Error saving preferences")
      }
    } catch (error) {
      console.error("Error saving notifications:", error)
      toast.error("Error saving preferences")
    } finally {
      setSavingNotifications(false)
    }
  }

  const handleFormChange = (field: keyof typeof formData, value: string) => {
    setFormData({ ...formData, [field]: value })
    if (formErrors[field as keyof FormErrors]) {
      setFormErrors({ ...formErrors, [field]: undefined })
    }
  }

  const handlePasswordChange = (field: keyof typeof passwordData, value: string) => {
    setPasswordData({ ...passwordData, [field]: value })
    if (passwordErrors[field as keyof PasswordErrors]) {
      setPasswordErrors({ ...passwordErrors, [field]: undefined })
    }
  }

  const formatDate = (dateString: string | null) => {
    if (!dateString) return "N/A"
    return new Date(dateString).toLocaleDateString("en-US", {
      day: "numeric",
      month: "long",
      year: "numeric",
    })
  }

  const inputBaseStyles =
    "w-full border text-sm px-4 py-3 outline-none transition-colors rounded-none"
  const inputErrorStyles = "border-red-500 focus:border-red-500"
  const inputNormalStyles = "focus:border-[var(--brand-color)]"

  const inputThemeStyle: React.CSSProperties = {
    backgroundColor: "var(--form-input-bg, var(--global-bg))",
    borderColor: "var(--form-input-border, var(--border-color))",
    color: "var(--form-input-text, var(--text-primary))",
  }

  const displayName =
    formData.username.trim() ||
    formData.nombre.trim() ||
    session?.user?.name ||
    "member"

  const selectedRoleOption = COMMUNITY_ROLE_OPTIONS.find(
    (r) => r.key === badgeConfig.communityRole
  )

  return (
    <div
      className="flex-1 flex flex-col font-sans"
      style={{ backgroundColor: "var(--global-bg)", color: "var(--text-primary)" }}
    >
      <div className="flex flex-col flex-1 pt-8 pb-16">
        <AccountNav />

        {/* Personal Information */}
        <section className="mt-8 w-full">
          <h2
            className="font-montserrat text-[20px] font-semibold leading-[28px] mb-1.5"
            style={{ color: "var(--text-primary)" }}
          >
            Personal Information
          </h2>
          <p
            className="font-montserrat text-[14px] font-normal leading-[22px] mb-6"
            style={{ color: "var(--text-muted)" }}
          >
            Update your public username and account details. Community identity is powered by badges rather than profile photos.
          </p>

          <div
            className="p-6 md:p-8"
            style={{
              backgroundColor: "var(--surface-bg)",
              border: "1px solid var(--border-color)",
            }}
          >
            <div className="flex flex-col gap-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="nombre" style={{ color: "var(--text-primary)" }}>
                    Name
                  </Label>
                  <input
                    id="nombre"
                    type="text"
                    value={formData.nombre}
                    onChange={(e) => handleFormChange("nombre", e.target.value)}
                    className={`${inputBaseStyles} ${formErrors.nombre ? inputErrorStyles : inputNormalStyles}`}
                    style={inputThemeStyle}
                    placeholder="Your name"
                  />
                  {formErrors.nombre && (
                    <span className="text-red-500 text-xs">{formErrors.nombre}</span>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <Label htmlFor="username" style={{ color: "var(--text-primary)" }}>
                    Username
                  </Label>
                  <input
                    id="username"
                    type="text"
                    value={formData.username}
                    onChange={(e) => handleFormChange("username", e.target.value)}
                    className={`${inputBaseStyles} ${formErrors.username ? inputErrorStyles : inputNormalStyles}`}
                    style={inputThemeStyle}
                    placeholder="Your public username"
                  />
                  {formErrors.username && (
                    <span className="text-red-500 text-xs">{formErrors.username}</span>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <Label htmlFor="email" style={{ color: "var(--text-primary)" }}>
                  Email
                </Label>
                <input
                  id="email"
                  type="email"
                  value={formData.email}
                  disabled
                  className={`${inputBaseStyles} opacity-65 cursor-not-allowed`}
                  style={inputThemeStyle}
                />
                <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                  Email cannot be changed
                </span>
              </div>

              <div className="flex flex-col gap-2">
                <Label htmlFor="bio" style={{ color: "var(--text-primary)" }}>
                  Bio
                </Label>
                <textarea
                  id="bio"
                  value={formData.bio}
                  onChange={(e) => handleFormChange("bio", e.target.value)}
                  className={`${inputBaseStyles} resize-none ${formErrors.bio ? inputErrorStyles : inputNormalStyles}`}
                  style={inputThemeStyle}
                  placeholder="Tell the community about yourself..."
                  rows={3}
                />
                {formErrors.bio && (
                  <span className="text-red-500 text-xs">{formErrors.bio}</span>
                )}
                <span className="text-xs tabular-nums" style={{ color: "var(--text-muted)" }}>
                  {formData.bio.length}/500 characters
                </span>
              </div>

              <Button
                onClick={handleSaveProfile}
                disabled={saving}
                className="self-start bg-[var(--brand-color)] hover:opacity-90 text-white px-8 rounded-none cursor-pointer"
              >
                {saving ? "Saving..." : "Save Changes"}
              </Button>
            </div>
          </div>
        </section>

        {/* Community Badges */}
        <section id="badges" className="mt-10 w-full scroll-mt-24">
          <div className="flex items-center gap-2.5 mb-1.5">
            <Award className="w-5 h-5" style={{ color: "var(--brand-color)" }} />
            <h2
              className="font-montserrat text-[20px] font-semibold leading-[28px]"
              style={{ color: "var(--text-primary)" }}
            >
              Community Badges
            </h2>
          </div>
          <p
            className="font-montserrat text-[14px] font-normal leading-[22px] mb-6"
            style={{ color: "var(--text-muted)" }}
          >
            Stand out in video comments, photo galleries, and the forum with your loyalty rank and Bukkakery identity badge.
          </p>

          <div
            className="p-6 md:p-8 flex flex-col gap-8"
            style={{
              backgroundColor: "var(--surface-bg)",
              border: "1px solid var(--border-color)",
            }}
          >
            {/* Live Comment Preview */}
            <div>
              <p
                className="font-montserrat text-[11px] font-bold uppercase tracking-[0.14em] mb-3"
                style={{ color: "var(--text-muted)" }}
              >
                Live Comment Preview
              </p>
              <div
                className="p-5"
                style={{
                  backgroundColor: "var(--global-bg)",
                  border: "1px solid var(--border-color)",
                }}
              >
                <CommunityAuthorHeader
                  author={{
                    id: userMeta?.id || "preview",
                    name: displayName,
                    isPerformer: userMeta?.isPerformer ?? false,
                    isFounder: userMeta?.isFounder ?? false,
                    performerSlug: userMeta?.performerSlug ?? null,
                    totalComments: userMeta?.totalComments ?? 0,
                    badges: previewBadges,
                  }}
                  timestamp="Just now"
                  size="sm"
                  interactive={false}
                />
                <p
                  className="font-montserrat text-[14px] leading-[22px] mt-3"
                  style={{ color: "var(--text-secondary)" }}
                >
                  This is how your name, loyalty badge, and community role will appear across Bukkakery comments and discussions.
                </p>
              </div>
            </div>

            {/* Loyalty Tenure Progress */}
            {!loadingUser && userMeta && (
              <div
                className="pt-6"
                style={{ borderTop: "1px solid var(--border-color)" }}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                  <div>
                    <h3
                      className="font-montserrat text-[15px] font-semibold"
                      style={{ color: "var(--text-primary)" }}
                    >
                      Membership Loyalty Rank
                    </h3>
                    <p
                      className="font-montserrat text-[13px] mt-0.5"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {userMeta.badges.primary
                        ? userMeta.badges.primary.tooltip
                        : "Stay subscribed continuously for 3 months to unlock your first loyalty badge."}
                    </p>
                  </div>
                  <span
                    className="font-montserrat text-[13px] font-semibold tabular-nums whitespace-nowrap shrink-0"
                    style={{ color: "var(--text-primary)" }}
                  >
                    {userMeta.tenureProgress.activeMonths}{" "}
                    {userMeta.tenureProgress.activeMonths === 1 ? "month" : "months"} active
                  </span>
                </div>

                {/* Progress Bar */}
                <div
                  className="w-full h-2 overflow-hidden mb-3"
                  style={{ backgroundColor: "var(--border-color)" }}
                >
                  <div
                    className="h-full transition-all duration-300"
                    style={{
                      width: `${userMeta.tenureProgress.progressPercent}%`,
                      backgroundColor: "var(--brand-color)",
                    }}
                  />
                </div>

                {/* Tier Milestones */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
                  {TENURE_TIERS.map((tier) => {
                    const unlocked = userMeta.tenureProgress.activeMonths >= tier.minMonths
                    return (
                      <div
                        key={tier.kind}
                        className="p-3"
                        style={{
                          backgroundColor: "var(--global-bg)",
                          border: unlocked
                            ? "1px solid var(--brand-color)"
                            : "1px solid var(--border-color)",
                          opacity: unlocked ? 1 : 0.72,
                        }}
                      >
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <span
                            className="font-montserrat text-[11px] font-bold uppercase tracking-[0.08em]"
                            style={{
                              color: unlocked ? "var(--brand-color)" : "var(--text-primary)",
                            }}
                          >
                            {tier.label}
                          </span>
                          {unlocked && (
                            <Check className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--brand-color)" }} />
                          )}
                        </div>
                        <span
                          className="font-montserrat text-[12px] tabular-nums block"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {tier.minMonths}+ months
                        </span>
                      </div>
                    )
                  })}
                </div>

                <p
                  className="font-montserrat text-[12px] mt-3 flex items-center gap-1.5"
                  style={{ color: "var(--text-muted)" }}
                >
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  Includes a {TENURE_GRACE_PERIOD_DAYS}-day billing grace period so short card renewal issues never reset your loyalty streak.
                </p>
              </div>
            )}

            {/* Custom Community Role & Status Configurator */}
            <div
              className="pt-6"
              style={{ borderTop: "1px solid var(--border-color)" }}
            >
              <div className="mb-4">
                <h3
                  className="font-montserrat text-[15px] font-semibold"
                  style={{ color: "var(--text-primary)" }}
                >
                  Custom Identity Badge
                </h3>
                <p
                  className="font-montserrat text-[13px] mt-0.5"
                  style={{ color: "var(--text-muted)" }}
                >
                  Optional status icon and Bukkakery role displayed beside your username. You can update or clear it at any time while subscribed.
                </p>
              </div>

              {!loadingUser && userMeta && !userMeta.canCustomizeBadges && (
                <div
                  className="p-4 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  style={{
                    backgroundColor: "var(--global-bg)",
                    border: "1px solid var(--border-color)",
                  }}
                >
                  <div className="flex items-start gap-3">
                    <Lock
                      className="w-5 h-5 mt-0.5 shrink-0"
                      style={{ color: "var(--brand-color)" }}
                    />
                    <div>
                      <p
                        className="font-montserrat text-[14px] font-semibold"
                        style={{ color: "var(--text-primary)" }}
                      >
                        Active paid membership required to set or edit custom badges
                      </p>
                      <p
                        className="font-montserrat text-[12px] mt-1"
                        style={{ color: "var(--text-muted)" }}
                      >
                        Upgrade to Premium, Gold, Platinum, or Diamond to customize your community identity badge. Previously set badges remain visible on your past comments.
                      </p>
                    </div>
                  </div>
                  <Link
                    href="/my-account/subscription"
                    className="btn-primary text-[13px] px-5 py-2.5 whitespace-nowrap shrink-0 text-center"
                  >
                    Upgrade Plan
                  </Link>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="relationship-status" style={{ color: "var(--text-primary)" }}>
                    Relationship Status (optional icon)
                  </Label>
                  <select
                    id="relationship-status"
                    value={badgeConfig.relationshipStatus}
                    disabled={!userMeta?.canCustomizeBadges || savingBadges}
                    onChange={(e) =>
                      setBadgeConfig((prev) => ({
                        ...prev,
                        relationshipStatus: e.target.value as RelationshipStatusKey | "",
                      }))
                    }
                    className={`${inputBaseStyles} disabled:opacity-55 disabled:cursor-not-allowed`}
                    style={inputThemeStyle}
                  >
                    <option value="">None</option>
                    {RELATIONSHIP_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-2">
                  <Label htmlFor="community-role" style={{ color: "var(--text-primary)" }}>
                    Bukkakery Community Role
                  </Label>
                  <select
                    id="community-role"
                    value={badgeConfig.communityRole}
                    disabled={!userMeta?.canCustomizeBadges || savingBadges}
                    onChange={(e) =>
                      setBadgeConfig((prev) => ({
                        ...prev,
                        communityRole: e.target.value as CommunityRoleKey | "",
                      }))
                    }
                    className={`${inputBaseStyles} disabled:opacity-55 disabled:cursor-not-allowed`}
                    style={inputThemeStyle}
                  >
                    <option value="">None (hide custom badge)</option>
                    {COMMUNITY_ROLE_OPTIONS.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  {selectedRoleOption && (
                    <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                      {selectedRoleOption.description}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 mt-6">
                <Button
                  onClick={handleSaveBadges}
                  disabled={!userMeta?.canCustomizeBadges || savingBadges}
                  className="bg-[var(--brand-color)] hover:opacity-90 text-white px-8 rounded-none cursor-pointer disabled:opacity-50"
                >
                  {savingBadges ? "Saving..." : "Save Badge"}
                </Button>

                {userMeta?.canCustomizeBadges &&
                  (badgeConfig.relationshipStatus || badgeConfig.communityRole) && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={savingBadges}
                      onClick={() =>
                        setBadgeConfig({ relationshipStatus: "", communityRole: "" })
                      }
                      className="rounded-none bg-transparent cursor-pointer"
                      style={{
                        borderColor: "var(--border-color)",
                        color: "var(--text-secondary)",
                      }}
                    >
                      Clear Selection
                    </Button>
                  )}
              </div>
            </div>
          </div>
        </section>

        {/* Password & Security */}
        <section className="mt-10 w-full">
          <div className="flex items-center gap-2.5 mb-1.5">
            <Shield className="w-5 h-5" style={{ color: "var(--accent-color)" }} />
            <h2
              className="font-montserrat text-[20px] font-semibold leading-[28px]"
              style={{ color: "var(--text-primary)" }}
            >
              Password & Security
            </h2>
          </div>
          <p
            className="font-montserrat text-[14px] font-normal leading-[22px] mb-6"
            style={{ color: "var(--text-muted)" }}
          >
            Manage your password and account security settings
          </p>

          <div
            className="p-6 md:p-8"
            style={{
              backgroundColor: "var(--surface-bg)",
              border: "1px solid var(--border-color)",
            }}
          >
            <div className="flex flex-col gap-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="password-actual" style={{ color: "var(--text-primary)" }}>
                    Current Password
                  </Label>
                  <input
                    id="password-actual"
                    type="password"
                    value={passwordData.actual}
                    onChange={(e) => handlePasswordChange("actual", e.target.value)}
                    className={`${inputBaseStyles} ${passwordErrors.actual ? inputErrorStyles : inputNormalStyles}`}
                    style={inputThemeStyle}
                    placeholder="Enter current password"
                  />
                  {passwordErrors.actual && (
                    <span className="text-red-500 text-xs">{passwordErrors.actual}</span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="password-nueva" style={{ color: "var(--text-primary)" }}>
                    New Password
                  </Label>
                  <input
                    id="password-nueva"
                    type="password"
                    value={passwordData.nueva}
                    onChange={(e) => handlePasswordChange("nueva", e.target.value)}
                    className={`${inputBaseStyles} ${passwordErrors.nueva ? inputErrorStyles : inputNormalStyles}`}
                    style={inputThemeStyle}
                    placeholder="Enter new password"
                  />
                  {passwordErrors.nueva && (
                    <span className="text-red-500 text-xs">{passwordErrors.nueva}</span>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <Label htmlFor="password-confirmar" style={{ color: "var(--text-primary)" }}>
                    Confirm Password
                  </Label>
                  <input
                    id="password-confirmar"
                    type="password"
                    value={passwordData.confirmar}
                    onChange={(e) => handlePasswordChange("confirmar", e.target.value)}
                    className={`${inputBaseStyles} ${passwordErrors.confirmar ? inputErrorStyles : inputNormalStyles}`}
                    style={inputThemeStyle}
                    placeholder="Confirm new password"
                  />
                  {passwordErrors.confirmar && (
                    <span className="text-red-500 text-xs">{passwordErrors.confirmar}</span>
                  )}
                </div>
              </div>

              <div>
                <h4
                  className="font-montserrat text-[14px] font-semibold mb-3"
                  style={{ color: "var(--text-primary)" }}
                >
                  Password Requirements:
                </h4>
                <ul className="flex flex-col gap-2">
                  {passwordRequirements.map((req, index) => (
                    <li key={index} className="flex items-center gap-2.5">
                      {req.met ? (
                        <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                      ) : (
                        <X className="w-4 h-4 shrink-0" style={{ color: "var(--brand-color)" }} />
                      )}
                      <span
                        className="font-montserrat text-[13px]"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {req.text}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <Button
                onClick={handleChangePassword}
                disabled={
                  savingPassword ||
                  !passwordData.actual ||
                  !passwordData.nueva ||
                  !passwordData.confirmar
                }
                className="self-start bg-[var(--brand-color)] hover:opacity-90 text-white px-8 rounded-none cursor-pointer"
              >
                {savingPassword ? "Changing..." : "Change Password"}
              </Button>
            </div>
          </div>
        </section>

        {/* Subscription Management */}
        <section className="mt-10 w-full">
          <h2
            className="font-montserrat text-[20px] font-semibold leading-normal mb-6"
            style={{ color: "var(--text-primary)" }}
          >
            Subscription Management
          </h2>

          {subscriptionData?.plan && (
            <div
              className="p-6 mb-6"
              style={{
                backgroundColor: "var(--surface-bg)",
                border: "1px solid var(--border-color)",
              }}
            >
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                    Current plan
                  </p>
                  <p className="text-xl font-semibold" style={{ color: "var(--brand-color)" }}>
                    {subscriptionData.plan.name}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                    Valid until
                  </p>
                  <p className="font-medium" style={{ color: "var(--text-primary)" }}>
                    {formatDate(subscriptionData.end)}
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div
              className="p-6 md:p-8 flex flex-col justify-between"
              style={{
                backgroundColor: "var(--surface-bg)",
                border: "1px solid var(--border-color)",
              }}
            >
              <div>
                <div className="flex items-start gap-4 mb-4">
                  <div
                    className="w-[44px] h-[44px] flex items-center justify-center flex-shrink-0"
                    style={{
                      backgroundColor: "color-mix(in srgb, var(--accent-color) 15%, transparent)",
                    }}
                  >
                    <RefreshCw className="w-5 h-5" style={{ color: "var(--accent-color)" }} />
                  </div>
                  <div>
                    <h3
                      className="font-montserrat text-[16px] font-semibold leading-[24px]"
                      style={{ color: "var(--text-primary)" }}
                    >
                      Renew early
                    </h3>
                    <p className="font-montserrat text-[13px]" style={{ color: "var(--text-muted)" }}>
                      Extend your subscription now
                    </p>
                  </div>
                </div>
                <p
                  className="font-montserrat text-[14px] leading-[21px] mb-6"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Renew your subscription early to ensure uninterrupted service and keep your continuous loyalty badge streak active.
                </p>
              </div>
              <Button
                className="w-full bg-[var(--brand-color)] text-white font-semibold py-3 hover:opacity-90 rounded-none cursor-pointer"
                onClick={() => router.push("/my-account/subscription")}
              >
                Renew Now
              </Button>
            </div>

            <div
              className="p-6 md:p-8 flex flex-col justify-between"
              style={{
                backgroundColor: "var(--surface-bg)",
                border: "1px solid var(--border-color)",
              }}
            >
              <div>
                <div className="flex items-start gap-4 mb-4">
                  <div
                    className="w-[44px] h-[44px] flex items-center justify-center flex-shrink-0"
                    style={{
                      backgroundColor: "color-mix(in srgb, var(--brand-color) 14%, transparent)",
                    }}
                  >
                    <X className="w-5 h-5" style={{ color: "var(--brand-color)" }} />
                  </div>
                  <div>
                    <h3
                      className="font-montserrat text-[16px] font-semibold leading-[24px]"
                      style={{ color: "var(--text-primary)" }}
                    >
                      Cancel subscription
                    </h3>
                    <p className="font-montserrat text-[13px]" style={{ color: "var(--text-muted)" }}>
                      End your subscription
                    </p>
                  </div>
                </div>
                <p
                  className="font-montserrat text-[14px] leading-[21px] mb-6"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Cancel your subscription at any time. You will continue to have access until the end of your current billing period.
                </p>
              </div>
              <Button
                variant="outline"
                className="w-full border-[var(--brand-color)] bg-transparent text-[var(--brand-color)] font-semibold py-3 hover:bg-[var(--brand-color)]/10 rounded-none cursor-pointer"
                onClick={() => toast.info("Contact support to cancel your subscription")}
              >
                Cancel Subscription
              </Button>
            </div>
          </div>
        </section>

        {/* Notification Preferences */}
        <section className="mt-10 w-full">
          <div className="flex items-center gap-2.5 mb-1.5">
            <Bell className="w-5 h-5" style={{ color: "var(--accent-color)" }} />
            <h2
              className="font-montserrat text-[20px] font-semibold leading-[28px]"
              style={{ color: "var(--text-primary)" }}
            >
              Notification Preferences
            </h2>
          </div>
          <p
            className="font-montserrat text-[14px] font-normal leading-[22px] mb-6"
            style={{ color: "var(--text-muted)" }}
          >
            Choose how you want to be notified
          </p>

          <div
            className="p-6 md:p-8"
            style={{
              backgroundColor: "var(--surface-bg)",
              border: "1px solid var(--border-color)",
            }}
          >
            <div className="flex flex-col gap-6">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h4
                    className="font-montserrat text-[15px] font-medium leading-[22px]"
                    style={{ color: "var(--text-primary)" }}
                  >
                    Email Notifications
                  </h4>
                  <p className="font-montserrat text-[13px]" style={{ color: "var(--text-muted)" }}>
                    Receive updates via email
                  </p>
                </div>
                <Switch
                  checked={notifications.email}
                  onCheckedChange={(checked) => setNotifications({ ...notifications, email: checked })}
                />
              </div>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <h4
                    className="font-montserrat text-[15px] font-medium leading-[22px]"
                    style={{ color: "var(--text-primary)" }}
                  >
                    New Content Alerts
                  </h4>
                  <p className="font-montserrat text-[13px]" style={{ color: "var(--text-muted)" }}>
                    Get notified when new content is available
                  </p>
                </div>
                <Switch
                  checked={notifications.newContent}
                  onCheckedChange={(checked) => setNotifications({ ...notifications, newContent: checked })}
                />
              </div>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <h4
                    className="font-montserrat text-[15px] font-medium leading-[22px]"
                    style={{ color: "var(--text-primary)" }}
                  >
                    Subscription Reminders
                  </h4>
                  <p className="font-montserrat text-[13px]" style={{ color: "var(--text-muted)" }}>
                    Reminders about subscription renewals
                  </p>
                </div>
                <Switch
                  checked={notifications.subscription}
                  onCheckedChange={(checked) => setNotifications({ ...notifications, subscription: checked })}
                />
              </div>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <h4
                    className="font-montserrat text-[15px] font-medium leading-[22px]"
                    style={{ color: "var(--text-primary)" }}
                  >
                    Marketing Communications
                  </h4>
                  <p className="font-montserrat text-[13px]" style={{ color: "var(--text-muted)" }}>
                    Promotional offers and updates
                  </p>
                </div>
                <Switch
                  checked={notifications.marketing}
                  onCheckedChange={(checked) => setNotifications({ ...notifications, marketing: checked })}
                />
              </div>

              <Button
                onClick={handleSaveNotifications}
                disabled={savingNotifications}
                className="self-start bg-[var(--brand-color)] hover:opacity-90 text-white px-8 rounded-none mt-2 cursor-pointer"
              >
                {savingNotifications ? "Saving..." : "Save Preferences"}
              </Button>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
