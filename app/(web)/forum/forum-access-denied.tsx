import Link from "next/link"
import { Check, Lock } from "lucide-react"
import { SectionHeader } from "@/components/section-header"

interface ForumAccessDeniedProps {
  isLoggedIn: boolean
  currentPlanName?: string | null
}

export function ForumAccessDenied({ isLoggedIn, currentPlanName }: ForumAccessDeniedProps) {
  return (
    <div
      className="flex-1 flex flex-col font-sans"
      style={{ backgroundColor: "var(--global-bg)", color: "var(--text-primary)" }}
    >
      <div className="w-full max-w-[1400px] mx-auto px-4 md:px-8 pt-6 md:pt-8 pb-16 flex-1 flex flex-col">
        <div className="mb-8 md:mb-10">
          <SectionHeader title="COMMUNITY FORUM" />
        </div>

        <div className="flex flex-1 items-center justify-center py-6 md:py-10">
          <div
            className="w-full max-w-xl p-6 sm:p-10 text-center"
            style={{
              backgroundColor: "var(--surface-bg)",
              border: "1px solid var(--border-color)",
            }}
          >
            <div
              className="w-16 h-16 mx-auto mb-6 flex items-center justify-center"
              style={{
                backgroundColor: "color-mix(in srgb, var(--brand-color) 12%, transparent)",
                border: "1px solid color-mix(in srgb, var(--brand-color) 30%, transparent)",
              }}
            >
              <Lock className="w-7 h-7" style={{ color: "var(--brand-color)" }} />
            </div>

            <p
              className="font-montserrat text-[11px] font-semibold uppercase tracking-[0.16em] mb-2"
              style={{ color: "var(--brand-color)" }}
            >
              Members Only
            </p>

            <h1
              className="font-montserrat text-[22px] md:text-[26px] font-bold leading-tight mb-3"
              style={{ color: "var(--text-primary)" }}
            >
              Exclusive Forum Access
            </h1>

            <p
              className="font-montserrat text-[14px] md:text-[15px] leading-[24px] mb-5"
              style={{ color: "var(--text-secondary)" }}
            >
              The community forum is available exclusively for{" "}
              <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
                Gold
              </span>
              ,{" "}
              <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
                Platinum
              </span>{" "}
              and{" "}
              <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
                Diamond
              </span>{" "}
              members.
            </p>

            {isLoggedIn ? (
              <>
                <p
                  className="font-montserrat text-[13px] mb-6"
                  style={{ color: "var(--text-muted)" }}
                >
                  Current plan:{" "}
                  <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
                    {currentPlanName || "Free"}
                  </span>
                </p>
                <Link href="/my-account/subscription" className="btn-primary inline-flex items-center justify-center w-full sm:w-auto">
                  Upgrade Plan
                </Link>
              </>
            ) : (
              <>
                <p
                  className="font-montserrat text-[13px] mb-6"
                  style={{ color: "var(--text-muted)" }}
                >
                  Sign in or create an account to join the community.
                </p>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                  <Link href="/?login=true" className="btn-primary inline-flex items-center justify-center w-full sm:w-auto">
                    Sign In
                  </Link>
                  <Link href="/?register=true" className="btn-secondary inline-flex items-center justify-center w-full sm:w-auto">
                    Register
                  </Link>
                </div>
              </>
            )}

            <div
              className="mt-8 pt-6 text-left"
              style={{ borderTop: "1px solid var(--border-color)" }}
            >
              <p
                className="font-montserrat text-[11px] font-semibold uppercase tracking-[0.14em] mb-4 text-center"
                style={{ color: "var(--text-muted)" }}
              >
                Included with forum access
              </p>
              <div className="flex flex-col gap-2.5 max-w-sm mx-auto">
                {[
                  "Participate in member-only discussions",
                  "Create new topics, polls, and replies",
                  "Connect directly with performers and members",
                ].map((text) => (
                  <div key={text} className="flex items-start gap-2.5">
                    <Check
                      className="w-4 h-4 flex-shrink-0 mt-0.5"
                      style={{ color: "var(--brand-color)" }}
                    />
                    <span
                      className="font-montserrat text-[13px] leading-[20px]"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {text}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
