export default function AuthLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 md:p-12">{children}</div>
}
