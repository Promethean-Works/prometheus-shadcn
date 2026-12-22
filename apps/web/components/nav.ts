import type { LucideIcon } from "lucide-react"
import { LayoutDashboardIcon, Settings2Icon, CircleHelpIcon, Bot } from "lucide-react"

export type NavItem = {
  /** Key in the `nav` locale namespace. */
  titleKey: string
  url: string
  icon: LucideIcon
  /** Hidden from users who aren't admins. Undefined means always shown. */
  adminOnly?: boolean
  external?: boolean
}

export const navMain: NavItem[] = [
  { titleKey: "dashboard", url: "/", icon: LayoutDashboardIcon },
  { titleKey: "assistant", url: "/assistant/", icon: Bot },
]

function matches(item: NavItem, pathname: string): boolean {
  if (item.url === "/") return pathname === "/"
  return pathname.startsWith(item.url.replace(/\/$/, ""))
}

function best(pathname: string): NavItem | undefined {
  return [...navMain, ...navSecondary]
    .filter((item) => !item.external && matches(item, pathname))
    .sort((x, y) => y.url.length - x.url.length)[0]
}

export function isActive(item: NavItem, pathname: string): boolean {
  return best(pathname) === item
}

export const navSecondary: NavItem[] = [
  { titleKey: "settings", url: "/settings/", icon: Settings2Icon },
  {
    titleKey: "help",
    url: "https://github.com/Promethean-Works/prometheus-shadcn#readme",
    icon: CircleHelpIcon,
    external: true,
  },
]

export function isAdminPath(pathname: string): boolean {
  const path = pathname.endsWith("/") ? pathname : `${pathname}/`
  return navMain.some((item) => item.adminOnly && matches(item, pathname))
}

export function titleKeyForPath(pathname: string): string | null {
  return best(pathname)?.titleKey ?? null
}
