"use client"

import * as React from "react"
import { ShieldCheck } from "lucide-react"

interface AgeVerificationModalProps {
  enabled?: boolean
  okysafeEnabled?: boolean
  title?: string
  description?: string
  enterButtonText?: string
  exitButtonText?: string
  exitUrl?: string
  initialError?: string
  onVerified?: () => void
}

export function AgeVerificationModal({
  enabled = true,
  okysafeEnabled = true,
  title = "This is an Adult Website",
  description = "This website contains age-restricted material, including nudity and explicit depictions of sexual activity. By entering, you affirm that you are at least 18 years of age or the age of majority in the jurisdiction from which you are accessing the website, and that you consent to viewing sexually explicit content.",
  enterButtonText = "Yes, I'm older than 18",
  exitButtonText = "I am under 18 - Exit",
  exitUrl = "https://www.google.com",
  initialError = "",
  onVerified,
}: AgeVerificationModalProps) {
  const [email, setEmail] = React.useState("")
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const [error, setError] = React.useState(initialError)

  React.useEffect(() => {
    if (initialError) {
      setError(initialError)
    }
  }, [initialError])

  // Lock background page scroll while age gate is active
  React.useEffect(() => {
    if (!enabled) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [enabled])

  const handleOkySafeSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setIsSubmitting(true)

    try {
      const res = await fetch("/api/verification/okysafe/initiate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      })

      const data = await res.json()

      if (!res.ok) {
        setError(data.error || "Error starting verification")
        return
      }

      if (data.alreadyVerified) {
        onVerified?.()
        return
      }

      if (data.verificationUrl) {
        window.location.href = data.verificationUrl
      }
    } catch {
      setError("Connection error. Please try again.")
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleSimpleAccept = () => {
    onVerified?.()
  }

  const handleReject = () => {
    window.location.href = exitUrl
  }

  if (!enabled) {
    return null
  }

  const currentYear = new Date().getFullYear()

  // Simple +18 age verification (OkySafe disabled)
  if (!okysafeEnabled) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="age-gate-title"
        className="fixed inset-0 z-[100] h-[100dvh] w-full overflow-y-auto overscroll-contain bg-[#121212] text-white"
        style={{ fontFamily: "var(--global-font, Montserrat, sans-serif)" }}
      >
        <div className="min-h-full w-full flex items-center justify-center p-3 sm:p-6 md:p-8">
          <div className="my-auto w-full max-w-[580px] bg-[#1C1C1C] border border-white/10 p-5 sm:p-8 md:p-10 shadow-2xl">
            {/* Brand Wordmark */}
            <p
              className="text-center font-black tracking-[0.06em] text-white leading-none"
              style={{ fontSize: "clamp(26px, 5vw, 40px)" }}
            >
              BUKKAKERY
            </p>

            {/* Warning Subtitle */}
            <h1
              id="age-gate-title"
              className="mt-2.5 text-center font-bold uppercase tracking-[0.08em] text-[#5BA8C8] [text-wrap:balance]"
              style={{ fontSize: "clamp(12px, 2.2vw, 15px)" }}
            >
              WARNING: THIS WEBSITE IS FOR ADULTS ONLY!
            </h1>

            <div className="my-4 sm:my-5 h-px w-full bg-white/10" />

            {/* Legal text */}
            <div className="text-white/80 space-y-3 text-[13px] sm:text-[14px] leading-relaxed">
              <p>
                This Website is for use solely by individuals who are at least 18 years of age and
                have reached the age of majority or age of consent as determined by the laws of the
                jurisdiction from which they are accessing the Website. Accessing this Website while
                underage might be prohibited by law.
              </p>
              <p>
                In accordance with 47 U.S.C. &sect; 230(d), you are notified that parental control
                protections (including computer hardware, software, or filtering services) are
                commercially available that might help in limiting access to material that is harmful
                to minors.
              </p>
            </div>

            {/* Statement */}
            <p className="mt-4 sm:mt-5 text-white font-bold text-[12px] sm:text-[13px] leading-snug uppercase tracking-[0.02em]">
              By clicking &ldquo;{enterButtonText}&rdquo; below, you state that the following facts
              are accurate:
            </p>

            {/* Bullet points */}
            <ul className="mt-3 text-white/80 space-y-1.5 sm:space-y-2 list-disc pl-5 text-[12.5px] sm:text-[13.5px] leading-relaxed">
              <li>
                You are at least 18 years of age and have reached the age of majority or age of
                consent in your jurisdiction.
              </li>
              <li>
                You will promptly leave this Website if sexually explicit content offends you.
              </li>
              <li>
                You will not hold the Website&rsquo;s owners or its employees responsible for any
                materials located on the Website.
              </li>
              <li>
                You acknowledge that the Website&rsquo;s Terms of Service govern your use of the
                Website, and you have reviewed and agree to be bound by it.
              </li>
            </ul>

            {/* Disagree text */}
            <p className="mt-4 text-white/70 text-[12.5px] sm:text-[13.5px] leading-relaxed">
              If you disagree with the above, click &ldquo;No&rdquo; below to leave the Website.
            </p>

            {/* Responsive Actions */}
            <div className="mt-5 sm:mt-7 flex flex-col-reverse sm:flex-row gap-3">
              <button
                type="button"
                onClick={handleReject}
                className="w-full sm:flex-1 min-h-[46px] px-4 py-3 border border-white/25 text-white font-semibold text-sm cursor-pointer transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                No
              </button>
              <button
                type="button"
                onClick={handleSimpleAccept}
                className="w-full sm:flex-1 min-h-[46px] px-4 py-3 font-semibold text-sm text-white cursor-pointer transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5BA8C8]"
                style={{ backgroundColor: "#5BA8C8" }}
              >
                {enterButtonText || "Yes, I'm older than 18"}
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // OkySafe age verification flow
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="okysafe-gate-title"
      className="fixed inset-0 z-[100] h-[100dvh] w-full overflow-y-auto overscroll-contain bg-[#0A0A0A] text-white"
      style={{ fontFamily: "var(--global-font, Montserrat, sans-serif)" }}
    >
      <div className="min-h-full w-full flex items-center justify-center p-4 sm:p-6 md:p-8">
        <div className="my-auto w-full max-w-[560px] bg-[#141414] border border-white/10 p-6 sm:p-8 md:p-10 text-center shadow-2xl">
          {/* Brand Wordmark */}
          <p
            className="text-[#FA4860] font-black tracking-[0.06em] leading-none mb-5 sm:mb-6"
            style={{ fontSize: "clamp(26px, 5vw, 40px)" }}
          >
            BUKKAKERY
          </p>

          {/* Subtle verification kicker */}
          <div className="inline-flex items-center justify-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-white/60 mb-3">
            <ShieldCheck className="size-4 text-[#FA4860] shrink-0" />
            <span>Age Verification</span>
          </div>

          {/* Title */}
          <h1
            id="okysafe-gate-title"
            className="text-white font-bold mb-4 [text-wrap:balance]"
            style={{
              fontSize: "clamp(20px, 3.8vw, 30px)",
              lineHeight: 1.2,
            }}
          >
            {title}
          </h1>

          {/* Description */}
          <p className="text-white/75 mb-6 sm:mb-7 text-[13.5px] sm:text-[15px] leading-relaxed max-w-lg mx-auto">
            {description}
          </p>

          {/* Verification Form */}
          <form onSubmit={handleOkySafeSubmit} className="w-full max-w-md mx-auto space-y-3.5">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Your email"
              required
              autoComplete="email"
              disabled={isSubmitting}
              className="w-full min-h-[46px] px-4 py-3 bg-white/10 border border-white/20 text-white placeholder-white/50 text-base outline-none focus:border-[#FA4860] transition-colors"
            />

            {error && (
              <p className="text-[#FA4860] text-sm font-medium" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={isSubmitting || !email}
              className="btn-primary w-full min-h-[46px] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? "Verifying..." : "Verify My Age"}
            </button>

            <button
              type="button"
              onClick={handleReject}
              className="btn-secondary w-full min-h-[46px]"
            >
              {exitButtonText}
            </button>
          </form>

          {/* Footer */}
          <div className="mt-6 sm:mt-8 pt-5 border-t border-white/10">
            <p className="text-white/40 text-xs">
              &copy; Bukkakery.com, {currentYear}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
