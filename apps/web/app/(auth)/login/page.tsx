"use client"

import Link from "next/link"

import { Button } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"

export default function LoginPage() {
  return (
    <div className="w-full max-w-md space-y-4">
      <h1 className="text-2xl font-bold">Sign in</h1>
      <form className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" placeholder="name@example.com" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <Input id="password" type="password" />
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
