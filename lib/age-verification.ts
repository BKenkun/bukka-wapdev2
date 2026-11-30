import { prisma } from "@/lib/prisma"

export const AGE_VERIFICATION_SETTINGS_KEY = "age_verification_settings"
export const AGE_VERIFIED_COOKIE_NAME = "age-verified"

export interface AgeVerificationSettings {
  enabled: boolean
  okysafeEnabled: boolean
  title: string
  description: string
  enterButtonText: string
  exitButtonText: string
  exitUrl: string
}

export const DEFAULT_AGE_VERIFICATION_SETTINGS: AgeVerificationSettings = {
  enabled: true,
  okysafeEnabled: true,
  title: "This is an Adult Website",
  description:
    "This website contains age-restricted material, including nudity and explicit depictions of sexual activity. By entering, you affirm that you are at least 18 years of age or the age of majority in the jurisdiction from which you are accessing the website, and that you consent to viewing sexually explicit content.",
  enterButtonText: "Yes, I'm older than 18",
  exitButtonText: "I am under 18 - Exit",
  exitUrl: "https://www.google.com",
}

export async function getAgeVerificationSettings(): Promise<AgeVerificationSettings> {
  try {
    const settings = await prisma.siteSettings.findUnique({
      where: { key: AGE_VERIFICATION_SETTINGS_KEY },
    })

    if (!settings?.value || typeof settings.value !== "object") {
      return DEFAULT_AGE_VERIFICATION_SETTINGS
    }

    return {
      ...DEFAULT_AGE_VERIFICATION_SETTINGS,
      ...(settings.value as Partial<AgeVerificationSettings>),
    }
  } catch (error) {
    console.error("Error fetching age verification settings:", error)
    return DEFAULT_AGE_VERIFICATION_SETTINGS
  }
}
