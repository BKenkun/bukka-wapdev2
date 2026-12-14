"use client"

import type React from "react"
import { useState } from "react"
import { useRouter } from "next/navigation"
import {
  AlertTriangle,
  Bell,
  Camera,
  Check,
  ChevronDown,
  Clock,
  Image as ImageIcon,
  Loader2,
  ShieldCheck,
  Video,
} from "lucide-react"
import { toast } from "sonner"
import { castingFormSchema } from "@/lib/validations/casting"
import {
  formatCastingDate,
  formatCastingDateRange,
  type PublicCastingSettings,
} from "@/lib/casting-dates"
import { useLocale, useTranslations } from "@/components/locale-provider"

interface CastingPageClientProps {
  settings: PublicCastingSettings
}

const inputBaseClass =
  "px-4 py-[13px] w-full border transition-colors focus:outline-none focus:border-[var(--form-input-focus-border)] bg-[var(--form-input-bg)] border-[var(--form-input-border)] text-[var(--form-input-text)]"

const labelBaseClass = "text-sm font-medium mb-2 block text-[var(--form-label-color)]"

export function CastingPageClient({ settings }: CastingPageClientProps) {
  const router = useRouter()
  const t = useTranslations("casting")
  const { intlLocale } = useLocale()
  const steps = [
    { id: 1, label: t("stepDni") },
    { id: 2, label: t("stepPhotosVideo") },
    { id: 3, label: t("stepPersonalInfo") },
    { id: 4, label: t("stepPhysical") },
    { id: 5, label: t("stepFinal") },
  ]
  const [currentStep, setCurrentStep] = useState(1)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSubmitted, setIsSubmitted] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [isUploading, setIsUploading] = useState(false)
  const [isVerifying, setIsVerifying] = useState(false)
  const [verificationPassed, setVerificationPassed] = useState(false)
  const [verificationSimilarity, setVerificationSimilarity] = useState<number | null>(null)

  // Notify-me form when casting is closed
  const [alertEmail, setAlertEmail] = useState("")
  const [isSubscribingAlert, setIsSubscribingAlert] = useState(false)
  const [alertSubscribed, setAlertSubscribed] = useState(false)

  const [formData, setFormData] = useState({
    fullName: "",
    birthDate: "",
    email: "",
    phone: "",
    gender: "",
    height: "",
    weight: "",
    bust: "",
    waist: "",
    hips: "",
    hairColor: "",
    eyeColor: "",
    skinTone: "",
    tattoos: "",
    experience: "",
    additionalInfo: "",
    socialMedia: "",
    socialMedia2: "",
  })

  const [files, setFiles] = useState<{
    dniFront: File | null
    dniBack: File | null
    generalPhotos: File[]
    presentationVideo: File | null
  }>({
    dniFront: null,
    dniBack: null,
    generalPhotos: [],
    presentationVideo: null,
  })

  const formattedOpenDate = formatCastingDate(settings.applicationsOpenDate, intlLocale)
  const formattedCloseDate = formatCastingDate(settings.applicationsCloseDate, intlLocale)
  const formattedAuditions = formatCastingDateRange(
    settings.auditionsStartDate,
    settings.auditionsEndDate,
    intlLocale
  )
  const formattedResults = formatCastingDate(settings.resultsDate, intlLocale)

  const hasAnyDate = Boolean(
    formattedOpenDate || formattedCloseDate || formattedAuditions || formattedResults
  )
  const showDatesCard = settings.showImportantDates && hasAnyDate

  const uploadFile = async (file: File, folder: string): Promise<string | null> => {
    const fd = new FormData()
    fd.append("file", file)
    fd.append("folder", folder)
    const response = await fetch("/api/upload", { method: "POST", body: fd })
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      throw new Error(errorData.error || t("errUploadFile"))
    }
    const result = await response.json()
    return result.url
  }

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    setFormData({ ...formData, [e.target.name]: e.target.value })
    if (errors[e.target.name]) {
      setErrors({ ...errors, [e.target.name]: "" })
    }
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>, fieldName: string) => {
    const selectedFiles = e.target.files
    if (!selectedFiles) return
    if (fieldName === "generalPhotos") {
      setFiles((prev) => ({ ...prev, generalPhotos: Array.from(selectedFiles) }))
    } else if (fieldName === "dniFront") {
      setFiles((prev) => ({ ...prev, dniFront: selectedFiles[0] || null }))
    } else if (fieldName === "dniBack") {
      setFiles((prev) => ({ ...prev, dniBack: selectedFiles[0] || null }))
    } else if (fieldName === "presentationVideo") {
      setFiles((prev) => ({ ...prev, presentationVideo: selectedFiles[0] || null }))
    }
  }

  const handleVerification = async () => {
    if (files.generalPhotos.length === 0) {
      toast.error(t("errUploadPhotoVerify"))
      return
    }

    setIsVerifying(true)
    try {
      const fd = new FormData()
      fd.append("dniPhoto", files.dniFront!)
      fd.append("selfiePhoto", files.generalPhotos[0])

      const res = await fetch("/api/casting/verify", { method: "POST", body: fd })
      const data = await res.json()

      if (data.serviceError) {
        toast.error(data.error || t("errVerifyService"))
        return
      }

      if (data.verified) {
        setVerificationPassed(true)
        setVerificationSimilarity(data.similarity)
        toast.success(t("toastVerifySuccess"))
        setCurrentStep(3)
      } else {
        setFiles({ dniFront: null, dniBack: null, generalPhotos: [], presentationVideo: null })
        setVerificationPassed(false)
        setVerificationSimilarity(null)
        setCurrentStep(1)

        const inputs = document.querySelectorAll('input[type="file"]') as NodeListOf<HTMLInputElement>
        inputs.forEach((input) => {
          input.value = ""
        })

        toast.error(data.error || t("errVerifyFailed"), { duration: 8000 })
      }
    } catch {
      toast.error(t("errVerifyGeneric"))
    } finally {
      setIsVerifying(false)
    }
  }

  const goNext = () => {
    if (currentStep === 1) {
      if (!files.dniFront || !files.dniBack) {
        toast.error(t("errUploadBothId"))
        return
      }
    }

    if (currentStep === 2) {
      handleVerification()
      return
    }

    if (currentStep === 3) {
      const stepErrors: Record<string, string> = {}
      if (!formData.fullName.trim()) stepErrors.fullName = t("required")
      if (!formData.email.trim()) stepErrors.email = t("required")
      if (!formData.birthDate) stepErrors.birthDate = t("required")
      if (Object.keys(stepErrors).length > 0) {
        setErrors(stepErrors)
        return
      }
    }

    setErrors({})
    setCurrentStep((prev) => Math.min(prev + 1, steps.length))
  }

  const goBack = () => setCurrentStep((prev) => Math.max(prev - 1, 1))

  const handleSubmit = async () => {
    const result = castingFormSchema.safeParse(formData)
    if (!result.success) {
      const fieldErrors: Record<string, string> = {}
      result.error.issues.forEach((err) => {
        if (err.path[0]) fieldErrors[err.path[0].toString()] = err.message
      })
      setErrors(fieldErrors)
      toast.error(t("errFixForm"))
      if (fieldErrors.fullName || fieldErrors.email || fieldErrors.birthDate || fieldErrors.phone) {
        setCurrentStep(3)
      }
      return
    }
    setErrors({})
    setIsSubmitting(true)
    setIsUploading(true)

    try {
      let dniPhotoUrl: string | null = null
      let dniBackUrl: string | null = null
      const generalPhotoUrls: string[] = []
      let videoUrl: string | null = null

      if (files.dniFront) {
        toast.info(t("uploadingDniFront"))
        dniPhotoUrl = await uploadFile(files.dniFront, "casting")
      }
      if (files.dniBack) {
        toast.info(t("uploadingDniBack"))
        dniBackUrl = await uploadFile(files.dniBack, "casting")
      }
      if (files.generalPhotos.length > 0) {
        toast.info(t("uploadingPhotos"))
        for (const photo of files.generalPhotos) {
          const url = await uploadFile(photo, "casting")
          if (url) generalPhotoUrls.push(url)
        }
      }
      if (files.presentationVideo) {
        toast.info(t("uploadingVideo"))
        videoUrl = await uploadFile(files.presentationVideo, "casting-video")
      }
      setIsUploading(false)

      toast.info(t("savingApplication"))
      const response = await fetch("/api/casting", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formData.fullName,
          email: formData.email,
          phone: formData.phone || null,
          birthDate: formData.birthDate,
          gender: formData.gender || null,
          height: formData.height || null,
          weight: formData.weight || null,
          bust: formData.bust || null,
          waist: formData.waist || null,
          hips: formData.hips || null,
          hairColor: formData.hairColor || null,
          eyeColor: formData.eyeColor || null,
          skinTone: formData.skinTone || null,
          tattoos: formData.tattoos || null,
          experience: formData.experience || null,
          additionalInfo: formData.additionalInfo || null,
          instagram: formData.socialMedia || null,
          twitter: formData.socialMedia2 || null,
          dniPhotoUrl,
          dniBackUrl,
          generalPhotos: generalPhotoUrls,
          videoUrl,
          identityVerified: verificationPassed,
          identitySimilarity: verificationSimilarity,
        }),
      })

      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || t("errSubmit"))
      }

      setIsSubmitted(true)
      toast.success(t("toastSubmitSuccess"))
    } catch (error) {
      console.error("Error:", error)
      toast.error(error instanceof Error ? error.message : t("errSubmit"))
    } finally {
      setIsSubmitting(false)
      setIsUploading(false)
    }
  }

  const handleSubscribeAlert = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!alertEmail.trim()) {
      toast.error(t("errEnterEmail"))
      return
    }
    setIsSubscribingAlert(true)
    try {
      const res = await fetch("/api/casting/notify-me", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: alertEmail.trim() }),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || t("errSubscribe"))
      }
      setAlertSubscribed(true)
      toast.success(t("toastSubscribed"))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("errSubscribe"))
    } finally {
      setIsSubscribingAlert(false)
    }
  }

  const uploadBtnStyle: React.CSSProperties = {
    backgroundColor: "var(--accent-color)",
    color: "var(--btn-primary-text)",
    borderRadius: "var(--btn-primary-radius)",
  }

  if (isSubmitted) {
    return (
      <main
        className="min-h-screen pt-8 pb-16"
        style={{
          backgroundColor: "var(--global-bg)",
          color: "var(--text-primary)",
          fontFamily: "var(--global-font)",
        }}
      >
        <div className="px-4 md:px-8 max-w-2xl mx-auto text-center">
          <div className="mb-8">
            <div
              className="w-20 h-20 flex items-center justify-center mx-auto mb-6"
              style={{
                backgroundColor: "color-mix(in srgb, var(--success-color) 18%, transparent)",
              }}
            >
              <Check className="w-10 h-10" style={{ color: "var(--success-color)" }} />
            </div>
            <h1 className="text-3xl font-bold mb-4">{t("submittedTitle")}</h1>
            <p className="text-lg mb-8" style={{ color: "var(--text-muted)" }}>
              {t("submittedDesc")}
            </p>
          </div>
          <div
            className="p-6 mb-8 border"
            style={{
              backgroundColor: "var(--surface-bg)",
              borderColor: "var(--border-color)",
            }}
          >
            <h2 className="font-semibold mb-4">{t("whatsNext")}</h2>
            <ul className="text-left space-y-3">
              {[t("nextStep1"), t("nextStep2"), t("nextStep3")].map((stepText, idx) => (
                <li key={idx} className="flex items-start gap-3">
                  <div
                    className="w-6 h-6 flex items-center justify-center text-sm font-semibold flex-shrink-0"
                    style={{
                      backgroundColor: "var(--accent-color)",
                      color: "var(--btn-primary-text)",
                    }}
                  >
                    {idx + 1}
                  </div>
                  <span style={{ color: "var(--text-secondary)" }}>{stepText}</span>
                </li>
              ))}
            </ul>
          </div>
          <button onClick={() => router.push("/")} className="btn-primary">
            {t("backToHome")}
          </button>
        </div>
      </main>
    )
  }

  return (
    <main
      className="min-h-screen pt-8 pb-16"
      style={{
        backgroundColor: "var(--global-bg)",
        color: "var(--text-primary)",
        fontFamily: "var(--global-font)",
      }}
    >
      {/* Verification overlay */}
      {isVerifying && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center">
          <div
            className="p-8 max-w-sm mx-4 text-center shadow-2xl border"
            style={{
              backgroundColor: "var(--surface-bg)",
              borderColor: "color-mix(in srgb, var(--accent-color) 40%, transparent)",
            }}
          >
            <div className="relative w-20 h-20 mx-auto mb-6 flex items-center justify-center">
              <Loader2
                className="animate-spin w-20 h-20"
                style={{ color: "var(--accent-color)" }}
              />
              <ShieldCheck
                className="w-8 h-8 absolute"
                style={{ color: "var(--accent-color)" }}
              />
            </div>
            <h3 className="text-xl font-bold mb-2">{t("verifyingTitle")}</h3>
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              {t("verifyingDesc")}
            </p>
          </div>
        </div>
      )}

      <div className="px-4 md:px-8 grid grid-cols-1 lg:grid-cols-3 gap-8 max-w-7xl mx-auto">
        {/* Sidebar */}
        <div className="lg:col-span-1">
          <div
            className="sticky top-24 border p-6 shadow-lg"
            style={{
              backgroundColor: "var(--surface-bg)",
              borderColor: "var(--border-color)",
            }}
          >
            <h2 className="text-2xl font-bold mb-6">{t("infoTitle")}</h2>

            <div
              className="mb-6 border-l-4 pl-4"
              style={{ borderLeftColor: "var(--accent-color)" }}
            >
              <h3 className="text-base font-semibold mb-4 leading-6">{t("requirementsTitle")}</h3>
              <ul className="space-y-3">
                {[t("req1"), t("req2"), t("req3"), t("req4")].map((req, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <Check
                      className="w-5 h-5 flex-shrink-0 mt-0.5"
                      style={{ color: "var(--brand-color)" }}
                    />
                    <span className="text-sm font-normal" style={{ color: "var(--text-secondary)" }}>
                      {req}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div
              className="mb-6 border-l-4 pl-4"
              style={{ borderLeftColor: "var(--accent-color)" }}
            >
              <h3 className="text-base font-semibold mb-4 leading-6">{t("processTitle")}</h3>
              <ul className="space-y-3">
                {[t("proc1"), t("proc2"), t("proc3"), t("proc4")].map((step, i) => (
                  <li key={i} className="flex items-center gap-3">
                    <div
                      className="w-10 h-10 flex items-center justify-center font-semibold flex-shrink-0"
                      style={{
                        backgroundColor: "var(--accent-color)",
                        color: "var(--btn-primary-text)",
                      }}
                    >
                      {i + 1}
                    </div>
                    <span className="text-sm" style={{ color: "var(--text-secondary)" }}>
                      {step}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {showDatesCard && (
              <div
                className="p-5 border"
                style={{
                  backgroundColor: "color-mix(in srgb, var(--brand-color) 18%, transparent)",
                  borderColor: "color-mix(in srgb, var(--brand-color) 35%, transparent)",
                }}
              >
                <div className="flex items-center gap-2 mb-4">
                  <Clock className="w-5 h-5" style={{ color: "var(--brand-color)" }} />
                  <h3
                    className="text-base font-semibold leading-normal"
                    style={{ color: "var(--brand-color)" }}
                  >
                    {t("importantDates")}
                  </h3>
                </div>
                <div className="space-y-2">
                  {formattedOpenDate && settings.closedReason === "not_yet_open" && (
                    <p className="text-sm leading-5">
                      <span className="font-bold">{t("applicationsOpen")}</span>{" "}
                      <span className="font-normal">{formattedOpenDate}</span>
                    </p>
                  )}
                  {formattedCloseDate && (
                    <p className="text-sm leading-5">
                      <span className="font-bold">{t("applicationsClose")}</span>{" "}
                      <span className="font-normal">{formattedCloseDate}</span>
                    </p>
                  )}
                  {formattedAuditions && (
                    <p className="text-sm leading-5">
                      <span className="font-bold">{t("auditions")}</span>{" "}
                      <span className="font-normal">{formattedAuditions}</span>
                    </p>
                  )}
                  {formattedResults && (
                    <p className="text-sm leading-5">
                      <span className="font-bold">{t("results")}</span>{" "}
                      <span className="font-normal">{formattedResults}</span>
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Main form area OR Closed Campaign notice */}
        <div className="lg:col-span-2">
          {!settings.isEffectivelyOpen ? (
            <div
              className="border p-8 md:p-10 space-y-6"
              style={{
                backgroundColor: "var(--surface-bg)",
                borderColor: "var(--border-color)",
              }}
            >
              <div className="flex items-center gap-3">
                <div
                  className="w-12 h-12 flex items-center justify-center flex-shrink-0"
                  style={{
                    backgroundColor: "color-mix(in srgb, var(--brand-color) 18%, transparent)",
                  }}
                >
                  <Clock className="w-6 h-6" style={{ color: "var(--brand-color)" }} />
                </div>
                <div>
                  <p
                    className="text-xs uppercase tracking-wider font-semibold"
                    style={{ color: "var(--brand-color)" }}
                  >
                    {settings.closedReason === "not_yet_open"
                      ? t("upcomingCasting")
                      : t("applicationsClosed")}
                  </p>
                  <h1 className="text-2xl md:text-3xl font-bold">{settings.campaignName}</h1>
                </div>
              </div>

              <p className="text-base leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                {settings.closedReason === "not_yet_open" && formattedOpenDate
                  ? t("upcomingNotice", {
                      campaign: settings.campaignName,
                      date: formattedOpenDate,
                    })
                  : settings.closedMessage || t("closedDefaultNotice")}
              </p>

              <div
                className="pt-6 border-t"
                style={{ borderColor: "var(--border-color)" }}
              >
                <div className="flex items-center gap-2 mb-3">
                  <Bell className="w-4 h-4" style={{ color: "var(--accent-color)" }} />
                  <h2 className="text-sm font-semibold uppercase tracking-wide">
                    {t("getNotifiedTitle")}
                  </h2>
                </div>

                {alertSubscribed ? (
                  <div
                    className="flex items-center gap-3 p-4 border"
                    style={{
                      backgroundColor: "color-mix(in srgb, var(--success-color) 14%, transparent)",
                      borderColor: "color-mix(in srgb, var(--success-color) 40%, transparent)",
                    }}
                  >
                    <Check className="w-5 h-5 flex-shrink-0" style={{ color: "var(--success-color)" }} />
                    <p className="text-sm" style={{ color: "var(--text-primary)" }}>
                      {t("subscribedNotice")}
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleSubscribeAlert} className="flex flex-col sm:flex-row gap-3">
                    <input
                      type="email"
                      required
                      value={alertEmail}
                      onChange={(e) => setAlertEmail(e.target.value)}
                      placeholder={t("emailInputPlaceholder")}
                      className={`${inputBaseClass} flex-1`}
                    />
                    <button
                      type="submit"
                      disabled={isSubscribingAlert}
                      className="btn-primary whitespace-nowrap flex items-center justify-center gap-2"
                    >
                      {isSubscribingAlert && <Loader2 className="w-4 h-4 animate-spin" />}
                      {t("notifyMe")}
                    </button>
                  </form>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Step indicator */}
              <div className="mb-8">
                <div className="flex items-center justify-between mb-2">
                  {steps.map((step) => {
                    const isCompleted = step.id < currentStep
                    const isCurrent = step.id === currentStep
                    return (
                      <div key={step.id} className="flex flex-col items-center flex-1">
                        <div
                          className="w-10 h-10 flex items-center justify-center text-sm font-bold transition-colors"
                          style={{
                            backgroundColor: isCompleted
                              ? "var(--success-color)"
                              : isCurrent
                                ? "var(--accent-color)"
                                : "var(--surface-bg)",
                            color:
                              isCompleted || isCurrent
                                ? "var(--btn-primary-text)"
                                : "var(--text-muted)",
                            border:
                              !isCompleted && !isCurrent
                                ? "1px solid var(--border-color)"
                                : undefined,
                          }}
                        >
                          {isCompleted ? <Check className="w-5 h-5" /> : step.id}
                        </div>
                        <span
                          className={`text-xs mt-1.5 text-center ${isCurrent ? "font-semibold" : ""}`}
                          style={{
                            color: isCurrent ? "var(--accent-color)" : "var(--text-muted)",
                          }}
                        >
                          {step.label}
                        </span>
                      </div>
                    )
                  })}
                </div>
                {/* Progress bar */}
                <div
                  className="w-full h-1 mt-3"
                  style={{ backgroundColor: "var(--surface-bg)" }}
                >
                  <div
                    className="h-full transition-all duration-300"
                    style={{
                      width: `${((currentStep - 1) / (steps.length - 1)) * 100}%`,
                      backgroundColor: "var(--accent-color)",
                    }}
                  />
                </div>
              </div>

              {/* STEP 1: DNI (Front + Back) */}
              {currentStep === 1 && (
                <div className="space-y-6">
                  <div>
                    <h1 className="text-2xl font-bold mb-2">{t("step1Title")}</h1>
                    <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                      {t("step1Desc")}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* DNI Front */}
                    <div
                      className="flex flex-col items-center justify-center border-2 border-dashed p-8 min-h-[250px]"
                      style={{
                        borderColor: "var(--form-input-border)",
                        backgroundColor: "var(--surface-bg)",
                      }}
                    >
                      <Camera className="w-12 h-12 mb-3" style={{ color: "var(--text-muted)" }} />
                      <p className="text-center text-base font-medium mb-1">{t("dniFrontTitle")}</p>
                      <p className="text-center text-xs mb-4" style={{ color: "var(--text-muted)" }}>
                        {t("dniFrontHint")}
                      </p>
                      <input
                        id="dniFront"
                        type="file"
                        name="dniFront"
                        accept="image/*"
                        onChange={(e) => handleFileChange(e, "dniFront")}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => document.getElementById("dniFront")?.click()}
                        className="px-6 py-2.5 text-sm font-medium transition-opacity hover:opacity-90"
                        style={uploadBtnStyle}
                      >
                        {t("selectFile")}
                      </button>
                      {files.dniFront && (
                        <div className="mt-3 flex items-center gap-2">
                          <Check className="w-4 h-4" style={{ color: "var(--success-color)" }} />
                          <p
                            className="text-xs truncate max-w-[180px]"
                            style={{ color: "var(--success-color)" }}
                          >
                            {files.dniFront.name}
                          </p>
                        </div>
                      )}
                    </div>

                    {/* DNI Back */}
                    <div
                      className="flex flex-col items-center justify-center border-2 border-dashed p-8 min-h-[250px]"
                      style={{
                        borderColor: "var(--form-input-border)",
                        backgroundColor: "var(--surface-bg)",
                      }}
                    >
                      <Camera className="w-12 h-12 mb-3" style={{ color: "var(--text-muted)" }} />
                      <p className="text-center text-base font-medium mb-1">{t("dniBackTitle")}</p>
                      <p className="text-center text-xs mb-4" style={{ color: "var(--text-muted)" }}>
                        {t("dniBackHint")}
                      </p>
                      <input
                        id="dniBack"
                        type="file"
                        name="dniBack"
                        accept="image/*"
                        onChange={(e) => handleFileChange(e, "dniBack")}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => document.getElementById("dniBack")?.click()}
                        className="px-6 py-2.5 text-sm font-medium transition-opacity hover:opacity-90"
                        style={uploadBtnStyle}
                      >
                        {t("selectFile")}
                      </button>
                      {files.dniBack && (
                        <div className="mt-3 flex items-center gap-2">
                          <Check className="w-4 h-4" style={{ color: "var(--success-color)" }} />
                          <p
                            className="text-xs truncate max-w-[180px]"
                            style={{ color: "var(--success-color)" }}
                          >
                            {files.dniBack.name}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Info note about verification */}
                  <div
                    className="flex items-start gap-3 border p-4"
                    style={{
                      backgroundColor: "color-mix(in srgb, var(--accent-color) 12%, transparent)",
                      borderColor: "color-mix(in srgb, var(--accent-color) 35%, transparent)",
                    }}
                  >
                    <ShieldCheck
                      className="w-5 h-5 flex-shrink-0 mt-0.5"
                      style={{ color: "var(--accent-color)" }}
                    />
                    <div>
                      <p className="text-sm font-semibold mb-1" style={{ color: "var(--accent-color)" }}>
                        {t("verifyNoteTitle")}
                      </p>
                      <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                        {t("verifyNoteDesc")}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 2: Photos & Video */}
              {currentStep === 2 && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-2xl font-bold mb-2">{t("step2Title")}</h2>
                    <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                      {t("step2Desc")}
                    </p>
                  </div>

                  {/* General photos */}
                  <div
                    className="flex flex-col items-center justify-center border-2 border-dashed p-8 min-h-[200px]"
                    style={{
                      borderColor: "var(--form-input-border)",
                      backgroundColor: "var(--surface-bg)",
                    }}
                  >
                    <ImageIcon className="w-12 h-12 mb-3" style={{ color: "var(--text-muted)" }} />
                    <p className="text-center text-base font-medium mb-1">{t("generalPhotosTitle")}</p>
                    <p className="text-center text-xs mb-4" style={{ color: "var(--text-muted)" }}>
                      {t("generalPhotosHint")}
                    </p>
                    <input
                      id="generalPhotos"
                      type="file"
                      name="generalPhotos"
                      accept="image/*"
                      multiple
                      onChange={(e) => handleFileChange(e, "generalPhotos")}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => document.getElementById("generalPhotos")?.click()}
                      className="px-6 py-2 text-sm font-medium transition-opacity hover:opacity-90"
                      style={uploadBtnStyle}
                    >
                      {t("selectFiles")}
                    </button>
                    {files.generalPhotos.length > 0 && (
                      <p className="text-xs mt-2" style={{ color: "var(--success-color)" }}>
                        {t("filesSelected", { count: files.generalPhotos.length })}
                      </p>
                    )}
                  </div>

                  {/* Body reference image */}
                  <div className="flex justify-center">
                    <img
                      src="/images/imagen-corporal.png"
                      alt={t("bodyReferenceAlt")}
                      className="w-[30%] h-auto"
                    />
                  </div>

                  {/* Presentation video */}
                  <div
                    className="flex flex-col items-center justify-center border-2 border-dashed p-8 min-h-[200px]"
                    style={{
                      borderColor: "var(--form-input-border)",
                      backgroundColor: "var(--surface-bg)",
                    }}
                  >
                    <Video className="w-12 h-12 mb-3" style={{ color: "var(--text-muted)" }} />
                    <p className="text-center text-base font-medium mb-4">{t("presentationVideoTitle")}</p>
                    <input
                      id="presentationVideo"
                      type="file"
                      name="presentationVideo"
                      accept="video/mp4,video/*"
                      onChange={(e) => handleFileChange(e, "presentationVideo")}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => document.getElementById("presentationVideo")?.click()}
                      className="px-6 py-2 text-sm font-medium mb-2 transition-opacity hover:opacity-90"
                      style={uploadBtnStyle}
                    >
                      {t("selectVideo")}
                    </button>
                    <p className="text-xs text-center" style={{ color: "var(--text-muted)" }}>
                      {t("videoFormatHint")}
                    </p>
                    <p className="text-xs text-center" style={{ color: "var(--text-muted)" }}>
                      {t("videoIntroHint")}
                    </p>
                    {files.presentationVideo && (
                      <div className="mt-2 flex items-center gap-2">
                        <Check className="w-4 h-4" style={{ color: "var(--success-color)" }} />
                        <p className="text-xs" style={{ color: "var(--success-color)" }}>
                          {files.presentationVideo.name}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Verification notice */}
                  <div
                    className="flex items-start gap-3 border p-4"
                    style={{
                      backgroundColor: "color-mix(in srgb, var(--warning-color) 12%, transparent)",
                      borderColor: "color-mix(in srgb, var(--warning-color) 35%, transparent)",
                    }}
                  >
                    <AlertTriangle
                      className="w-5 h-5 flex-shrink-0 mt-0.5"
                      style={{ color: "var(--warning-color)" }}
                    />
                    <div>
                      <p className="text-sm font-semibold mb-1" style={{ color: "var(--warning-color)" }}>
                        {t("autoVerifyTitle")}
                      </p>
                      <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                        {t("autoVerifyDesc")}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 3: Personal Info */}
              {currentStep === 3 && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-2xl font-bold mb-2">{t("step3Title")}</h2>
                    <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                      {t("requiredFieldsNote")}
                    </p>
                  </div>

                  {verificationPassed && (
                    <div
                      className="flex items-center gap-3 border p-4"
                      style={{
                        backgroundColor: "color-mix(in srgb, var(--success-color) 12%, transparent)",
                        borderColor: "color-mix(in srgb, var(--success-color) 35%, transparent)",
                      }}
                    >
                      <div
                        className="w-8 h-8 flex items-center justify-center flex-shrink-0"
                        style={{
                          backgroundColor: "color-mix(in srgb, var(--success-color) 20%, transparent)",
                        }}
                      >
                        <Check className="w-5 h-5" style={{ color: "var(--success-color)" }} />
                      </div>
                      <div>
                        <p className="text-sm font-semibold" style={{ color: "var(--success-color)" }}>
                          {t("identityVerifiedTitle")}
                        </p>
                        <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                          {t("identityVerifiedDesc")}
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className={labelBaseClass}>{t("fullNameLabel")}</label>
                      <input
                        type="text"
                        name="fullName"
                        placeholder={t("fullNamePlaceholder")}
                        value={formData.fullName}
                        onChange={handleInputChange}
                        className={inputBaseClass}
                        style={errors.fullName ? { borderColor: "var(--error-color)" } : undefined}
                      />
                      {errors.fullName && (
                        <p className="text-sm mt-1" style={{ color: "var(--error-color)" }}>
                          {errors.fullName}
                        </p>
                      )}
                    </div>
                    <div>
                      <label className={labelBaseClass}>{t("dobLabel")}</label>
                      <input
                        type="date"
                        name="birthDate"
                        value={formData.birthDate}
                        onChange={handleInputChange}
                        className={inputBaseClass}
                        style={errors.birthDate ? { borderColor: "var(--error-color)" } : undefined}
                      />
                      {errors.birthDate && (
                        <p className="text-sm mt-1" style={{ color: "var(--error-color)" }}>
                          {errors.birthDate}
                        </p>
                      )}
                    </div>
                    <div>
                      <label className={labelBaseClass}>{t("emailLabel")}</label>
                      <input
                        type="email"
                        name="email"
                        placeholder={t("emailPlaceholder")}
                        value={formData.email}
                        onChange={handleInputChange}
                        className={inputBaseClass}
                        style={errors.email ? { borderColor: "var(--error-color)" } : undefined}
                      />
                      {errors.email && (
                        <p className="text-sm mt-1" style={{ color: "var(--error-color)" }}>
                          {errors.email}
                        </p>
                      )}
                    </div>
                    <div>
                      <label className={labelBaseClass}>{t("phoneLabel")}</label>
                      <input
                        type="tel"
                        name="phone"
                        placeholder={t("phonePlaceholder")}
                        value={formData.phone}
                        onChange={handleInputChange}
                        className={inputBaseClass}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 4: Physical Characteristics & Appearance */}
              {currentStep === 4 && (
                <div className="space-y-8">
                  <div>
                    <h2 className="text-2xl font-bold mb-2">{t("step4Title")}</h2>
                    <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                      {t("optionalFieldsNote")}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className={labelBaseClass}>{t("genderLabel")}</label>
                      <div className="relative">
                        <select
                          name="gender"
                          value={formData.gender}
                          onChange={handleInputChange}
                          className={`${inputBaseClass} appearance-none cursor-pointer pr-10`}
                        >
                          <option value="">{t("genderLabel")}</option>
                          <option value="Masculino">{t("genderMale")}</option>
                          <option value="Femenino">{t("genderFemale")}</option>
                          <option value="Otro">{t("genderOther")}</option>
                        </select>
                        <ChevronDown
                          className="w-4 h-4 pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2"
                          style={{ color: "var(--form-input-text)" }}
                        />
                      </div>
                    </div>
                    <div>
                      <label className={labelBaseClass}>{t("heightLabel")}</label>
                      <div className="relative">
                        <select
                          name="height"
                          value={formData.height}
                          onChange={handleInputChange}
                          className={`${inputBaseClass} appearance-none cursor-pointer pr-10`}
                        >
                          <option value="">{t("heightLabel")}</option>
                          <option value="150-160">150-160 cm</option>
                          <option value="160-170">160-170 cm</option>
                          <option value="170-180">170-180 cm</option>
                          <option value="180+">180+ cm</option>
                        </select>
                        <ChevronDown
                          className="w-4 h-4 pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2"
                          style={{ color: "var(--form-input-text)" }}
                        />
                      </div>
                    </div>
                    <div>
                      <label className={labelBaseClass}>{t("weightLabel")}</label>
                      <input
                        type="text"
                        name="weight"
                        placeholder={t("weightLabel")}
                        value={formData.weight}
                        onChange={handleInputChange}
                        className={inputBaseClass}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className={labelBaseClass}>{t("bustLabel")}</label>
                      <input
                        type="text"
                        name="bust"
                        placeholder={t("bustLabel")}
                        value={formData.bust}
                        onChange={handleInputChange}
                        className={inputBaseClass}
                      />
                    </div>
                    <div>
                      <label className={labelBaseClass}>{t("waistLabel")}</label>
                      <input
                        type="text"
                        name="waist"
                        placeholder={t("waistLabel")}
                        value={formData.waist}
                        onChange={handleInputChange}
                        className={inputBaseClass}
                      />
                    </div>
                    <div>
                      <label className={labelBaseClass}>{t("hipsLabel")}</label>
                      <input
                        type="text"
                        name="hips"
                        placeholder={t("hipsLabel")}
                        value={formData.hips}
                        onChange={handleInputChange}
                        className={inputBaseClass}
                      />
                    </div>
                  </div>

                  <h3 className="text-lg font-semibold">{t("appearanceTitle")}</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className={labelBaseClass}>{t("hairColorLabel")}</label>
                      <div className="relative">
                        <select
                          name="hairColor"
                          value={formData.hairColor}
                          onChange={handleInputChange}
                          className={`${inputBaseClass} appearance-none cursor-pointer pr-10`}
                        >
                          <option value="">{t("hairColorLabel")}</option>
                          <option value="Negro">{t("colorBlack")}</option>
                          <option value="Castaño">{t("colorBrown")}</option>
                          <option value="Rubio">{t("colorBlonde")}</option>
                          <option value="Rojo">{t("colorRed")}</option>
                        </select>
                        <ChevronDown
                          className="w-4 h-4 pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2"
                          style={{ color: "var(--form-input-text)" }}
                        />
                      </div>
                    </div>
                    <div>
                      <label className={labelBaseClass}>{t("eyeColorLabel")}</label>
                      <div className="relative">
                        <select
                          name="eyeColor"
                          value={formData.eyeColor}
                          onChange={handleInputChange}
                          className={`${inputBaseClass} appearance-none cursor-pointer pr-10`}
                        >
                          <option value="">{t("eyeColorLabel")}</option>
                          <option value="Negro">{t("colorBlack")}</option>
                          <option value="Marrón">{t("colorBrown")}</option>
                          <option value="Verde">{t("colorGreen")}</option>
                          <option value="Azul">{t("colorBlue")}</option>
                        </select>
                        <ChevronDown
                          className="w-4 h-4 pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2"
                          style={{ color: "var(--form-input-text)" }}
                        />
                      </div>
                    </div>
                    <div>
                      <label className={labelBaseClass}>{t("skinToneLabel")}</label>
                      <div className="relative">
                        <select
                          name="skinTone"
                          value={formData.skinTone}
                          onChange={handleInputChange}
                          className={`${inputBaseClass} appearance-none cursor-pointer pr-10`}
                        >
                          <option value="">{t("skinToneLabel")}</option>
                          <option value="Claro">{t("skinFair")}</option>
                          <option value="Medio">{t("skinMedium")}</option>
                          <option value="Oscuro">{t("skinDark")}</option>
                        </select>
                        <ChevronDown
                          className="w-4 h-4 pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2"
                          style={{ color: "var(--form-input-text)" }}
                        />
                      </div>
                    </div>
                    <div>
                      <label className={labelBaseClass}>{t("tattoosLabel")}</label>
                      <input
                        type="text"
                        name="tattoos"
                        placeholder={t("tattoosPlaceholder")}
                        value={formData.tattoos}
                        onChange={handleInputChange}
                        className={inputBaseClass}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 5: Experience, Additional Info & Social Media */}
              {currentStep === 5 && (
                <div className="space-y-8">
                  <div>
                    <h2 className="text-2xl font-bold mb-2">{t("step5Title")}</h2>
                    <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                      {t("step5Desc")}
                    </p>
                  </div>

                  <div>
                    <label className={labelBaseClass}>{t("experienceLabel")}</label>
                    <div className="relative">
                      <select
                        name="experience"
                        value={formData.experience}
                        onChange={handleInputChange}
                        className={`${inputBaseClass} appearance-none cursor-pointer pr-10`}
                      >
                        <option value="">{t("expNone")}</option>
                        <option value="1-2">{t("exp1to2")}</option>
                        <option value="3-5">{t("exp3to5")}</option>
                        <option value="5+">{t("exp5plus")}</option>
                      </select>
                      <ChevronDown
                        className="w-4 h-4 pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2"
                        style={{ color: "var(--form-input-text)" }}
                      />
                    </div>
                  </div>

                  <div>
                    <label className={labelBaseClass}>{t("additionalInfoLabel")}</label>
                    <textarea
                      name="additionalInfo"
                      placeholder={t("additionalInfoPlaceholder")}
                      value={formData.additionalInfo}
                      onChange={handleInputChange}
                      rows={5}
                      className={`${inputBaseClass} resize-none`}
                    />
                  </div>

                  <div>
                    <h3 className="text-lg font-semibold mb-4">{t("socialMediaTitle")}</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className={labelBaseClass}>Instagram</label>
                        <input
                          type="url"
                          name="socialMedia"
                          placeholder={t("instagramPlaceholder")}
                          value={formData.socialMedia}
                          onChange={handleInputChange}
                          className={inputBaseClass}
                        />
                      </div>
                      <div>
                        <label className={labelBaseClass}>OnlyFans</label>
                        <input
                          type="url"
                          name="socialMedia2"
                          placeholder={t("onlyFansPlaceholder")}
                          value={formData.socialMedia2}
                          onChange={handleInputChange}
                          className={inputBaseClass}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Navigation buttons */}
              <div className="flex justify-between mt-10">
                {currentStep > 1 ? (
                  <button
                    type="button"
                    onClick={goBack}
                    disabled={isVerifying}
                    className="btn-secondary px-8 disabled:opacity-50"
                  >
                    {t("back")}
                  </button>
                ) : (
                  <div />
                )}

                {currentStep < steps.length ? (
                  <button
                    type="button"
                    onClick={goNext}
                    disabled={isVerifying}
                    className="btn-primary px-8 disabled:opacity-50 flex items-center gap-2"
                  >
                    {isVerifying ? (
                      <>
                        <Loader2 className="animate-spin h-4 w-4" />
                        {t("verifying")}
                      </>
                    ) : (
                      t("next")
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={isSubmitting || isUploading}
                    className="btn-primary px-8 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                  >
                    {isSubmitting || isUploading ? (
                      <>
                        <Loader2 className="animate-spin h-5 w-5" />
                        {isUploading ? t("uploadingFiles") : t("submitting")}
                      </>
                    ) : (
                      t("submitApplication")
                    )}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </main>
  )
}
