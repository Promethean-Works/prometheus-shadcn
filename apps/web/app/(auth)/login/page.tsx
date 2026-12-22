"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"

import { useAuth } from "@/components/auth-provider"
import { Button } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"

export default function LoginPage() {
  const router = useRouter()
  const { user, login } = useAuth()

  React.useEffect(() => {
    if (user) router.replace("/")
  }, [user, router])

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const email = String(form.get("email") ?? "").trim()
    const password = String(form.get("password") ?? "")
    login(email, password)
    router.replace("/")
  }

  return (
    <div className="w-full max-w-md space-y-4">
      <h1 className="text-2xl font-bold">Sign in</h1>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" placeholder="name@example.com" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <Input id="password" name="password" type="password" required />
        </div>
        <Button type="submit" className="w-full">Sign in</Button>
      </form>
      <p className="text-sm text-muted-foreground">
        Don't have an account?{" "}
        <Link href="/setup/" className="font-medium underline underline-offset-4">
          Create one
        </Link>
      </p>
    </div>
  )
}
