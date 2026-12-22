/** User table — mirrors Prometheus's `users` table (apps/server/src/prometheus/db/models.py). */
export type User = {
  id: number | null
  username: string
  password_hash: string
  is_admin: boolean
  created_at: string
  appearance: string | null
  dashboard: string | null
}

/** Session table — mirrors Athena's `sessions` table. */
export type AuthSession = {
  id: number | null
  token_hash: string
  user_id: number
  csrf_token: string
  created_at: string
  expires_at: string
}

/** Public user shape returned by /api/auth/status — matches api-client's UserOut. */
export type UserOut = { id: number; username: string; is_admin: boolean }

export function userOutOf(user: User): UserOut {
  if (user.id === null) {
    throw new Error("user has no id")
  }
  return { id: user.id, username: user.username, is_admin: user.is_admin }
}
