import { BotIcon, CpuIcon } from "lucide-react"

import type { Feature } from "./types"

export const assistant: Feature = {
  id: "assistant",
  nav: [{ titleKey: "assistant", url: "/assistant/", icon: BotIcon, adminOnly: true }],
  settings: [{ key: "ai", url: "/settings/ai/", icon: CpuIcon, adminOnly: true }],
}
