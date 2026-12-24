import { ArrowRightIcon } from "lucide-react"

import type { Feature } from "./types"

export const updates: Feature = {
  id: "updates",
  settings: [{ key: "updates", url: "/settings/updates/", icon: ArrowRightIcon, adminOnly: true }],
}
