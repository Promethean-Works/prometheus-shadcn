"use client"

import * as React from "react"
import { useTranslation } from "react-i18next"

import { applyAppearance, normalize, storedAppearance } from "@/lib/appearance"

const AppearanceContext = React.createContext<{
  appearance: ReturnType<typeof normalize>
  setAppearance: (a: ReturnType<typeof normalize>) => void
} | null>(null)

export function AppearanceProvider({ children }: { children: React.ReactNode }) {
  const [appearance, setAppearanceState] = React.useState<ReturnType<typeof normalize>>(() =>
    normalize(storedAppearance())
  )
  const { t } = useTranslation("common")

  const setAppearance = React.useCallback(
    (next: ReturnType<typeof normalize>) => {
      setAppearanceState(next)
      applyAppearance(next)
    },
    []
  )

  return (
    <AppearanceContext.Provider value={{ appearance, setAppearance }}>
      {children}
    </AppearanceContext.Provider>
  )
}

export function useAppearance() {
  const ctx = React.useContext(AppearanceContext)
  if (!ctx) throw new Error("useAppearance must be used within an AppearanceProvider")
  return ctx
}
