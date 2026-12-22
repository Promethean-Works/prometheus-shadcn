"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import { useTranslation } from "react-i18next"

import { api, type Schemas } from "@workspace/api-client"
import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import { titleKeyForPath } from "@/components/nav"
import { Separator } from "@workspace/ui/components/separator"
import { SidebarTrigger } from "@workspace/ui/components/sidebar"

type Version = Schemas["Version"]

export function SiteHeader() {
  const pathname = usePathname()
  const { t } = useTranslation("nav")
  const titleKey = titleKeyForPath(pathname)
  const [version, setVersion] = useState<string | null>(null)

  useEffect(() => {
    void api
      .GET<Version>("/api/system/version")
      .then(({ data }) => {
        if (data) setVersion(data.version)
      })
      .catch(() => {
        // Version is decorative; ignore failures.
      })
  }, [])

  return (
    <header className="flex h-(--header-height) shrink-0 items-center gap-2 border-b transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-(--header-height)">
      <div className="flex w-full items-center gap-1 px-4 lg:gap-2 lg:px-6">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="mx-2 h-4 data-vertical:self-auto" />
        <h1 className="font-heading text-base font-bold">
          {titleKey ? t(titleKey) : "Template"}
        </h1>
        <div className="ml-auto flex items-center gap-2">
          <Link href="/assistant/">
            <Button variant="outline" size="sm" className="whitespace-nowrap">
              {t("assistant")}
            </Button>
          </Link>
          {version ? (
            <Badge variant="secondary" className="text-[10px] px-2">
              v{version}
            </Badge>
          ) : null}
        </div>
      </div>
    </header>
  )
}
