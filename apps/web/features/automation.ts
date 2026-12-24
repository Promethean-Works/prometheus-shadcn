import { TimerIcon } from "lucide-react"

import type { Feature } from "./types"

export const automation: Feature = {
  id: "automation",
  settings: [
    {
      key: "automation",
      url: "/settings/automation/",
      icon: TimerIcon,
      adminOnly: true,
    },
  ],
}
