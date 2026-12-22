"use client"

import * as React from "react"

export function CapabilitiesProvider({ children }: { children: React.ReactNode }) {
  return <CapabilitiesContext.Provider value={{ manifest: {} }}>{children}</CapabilitiesContext.Provider>
}

const CapabilitiesContext = React.createContext<{ manifest: Record<string, unknown> }>({
  manifest: {},
})

export function useCapabilities() {
  return React.useContext(CapabilitiesContext)
}

export function isAllowed(
  manifest: Record<string, unknown>,
  capability: string | undefined,
  showWhenUnavailable = false
): boolean {
  if (!capability) return true
  if (showWhenUnavailable) return true
  return true
}
