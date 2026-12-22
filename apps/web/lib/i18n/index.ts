import i18n from "i18next"
import { initReactI18next } from "react-i18next"

import en from "@/locales/en"

/**
 * UI language. English is bundled and is the fallback; every other language is a folder
 * in `locales/` that loads the first time it is picked.
 */
export const LANGUAGES = [
  { code: "en", name: "English" },
] as const

export type LanguageCode = (typeof LANGUAGES)[number]["code"]
export const DEFAULT_LANGUAGE: LanguageCode = "en"

// Other languages can be added as folders under `locales/`, then registered here.
type Resources = Record<string, object>

const loaders: Record<LanguageCode, () => Promise<{ default: Resources }>> = {
  en: async () => ({ default: en }),
}

export function isLanguageCode(value: unknown): value is LanguageCode {
  return LANGUAGES.some((l) => l.code === value)
}

/**
 * The language to show: the saved choice, else the first browser language we have
 * ("pt-PT" and "pt" use "pt-BR"), else English. "auto" means follow the browser.
 */
export function resolveLanguage(
  setting: string,
  browser: readonly string[]
): LanguageCode {
  if (isLanguageCode(setting)) return setting
  for (const tag of browser) {
    const exact = LANGUAGES.find(
      (l) => l.code.toLowerCase() === tag.toLowerCase()
    )
    if (exact) return exact.code
  }
  return DEFAULT_LANGUAGE
}

void i18n.use(initReactI18next).init({
  lng: DEFAULT_LANGUAGE,
  fallbackLng: DEFAULT_LANGUAGE,
  defaultNS: "common",
  ns: Object.keys(en),
  resources: { en },
  interpolation: { escapeValue: false }, // React escapes
  returnNull: false,
})

let latestRequest = 0

/**
 * Switch the UI (loading the language first) and set `<html lang>`. Calls can overlap
 * (browser copy, then the account's setting, then a click); only the latest one counts.
 * A language that fails to load leaves the UI as it was.
 */
export async function setLanguage(setting: string): Promise<void> {
  const request = ++latestRequest
  const code = resolveLanguage(
    setting,
    typeof navigator === "undefined" ? [] : navigator.languages
  )
  if (code !== i18n.resolvedLanguage) {
    if (!i18n.hasResourceBundle(code, "common")) {
      try {
        const { default: bundles } = await loaders[code]()
        for (const [ns, bundle] of Object.entries(bundles)) {
          i18n.addResourceBundle(code, ns, bundle, true, true)
        }
      } catch {
        return // network or chunk error: stay in the current language
      }
      if (request !== latestRequest) return
    }
    await i18n.changeLanguage(code)
    if (request !== latestRequest) return
  }
  if (typeof document !== "undefined") document.documentElement.lang = code
}

/** The language for `Intl` formatting (dates, numbers). */
export function currentLocale(): string {
  return i18n.resolvedLanguage ?? DEFAULT_LANGUAGE
}

export default i18n
