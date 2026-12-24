import { CpuIcon } from "lucide-react"

import type { Feature } from "./types"

export const assistant: Feature = {
  id: "assistant",
  settings: [{ key: "ai", url: "/settings/ai/", icon: CpuIcon, adminOnly: true }],
}
