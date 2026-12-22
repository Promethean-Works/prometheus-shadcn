import type { Metadata } from "next"

import { AuthProvider } from "@/components/auth-provider"
import "@workspace/ui/globals.css"
import { I18nProvider } from "@/components/i18n-provider"
import { ThemeProvider } from "@/components/theme-provider"
import { APPEARANCE_SCRIPT, DEFAULT_ATTRIBUTES } from "@/lib/appearance"
import { fontVariables } from "@/lib/fonts"
import { Toaster } from "@workspace/ui/components/toast"
import { TooltipProvider } from "@workspace/ui/components/tooltip"
import { cn } from "@workspace/ui/lib/utils"

export const metadata: Metadata = {
  title: { default: "Template", template: "%s · Template" },
  description: "Base Next.js + shadcn/ui admin template",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn("font-sans antialiased", fontVariables)}
      {...DEFAULT_ATTRIBUTES}
    >
      <head>
        {/* Applies the saved base color, theme, fonts and radius before first paint. */}
        <script dangerouslySetInnerHTML={{ __html: APPEARANCE_SCRIPT }} />
      </head>
      <body>
        <I18nProvider>
          <ThemeProvider>
            <AuthProvider>
              <TooltipProvider>{children}</TooltipProvider>
              <Toaster />
            </AuthProvider>
          </ThemeProvider>
        </I18nProvider>
      </body>
    </html>
  )
}
