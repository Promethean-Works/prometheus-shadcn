/** Client-side analogue of Prometheus's user/auth service (`apps/server/src/prometheus/auth/service.py`).
 *
 * This static frontend has no server or SQLite, so passwords are hashed with Web Crypto
 * SHA-256 (a browser substitute for Prometheus's server-side Argon2) and rows live in
 * localStorage under keys below. It mirrors Prometheus's function names and behavior
 * so the UI can be developed offline against the same contract the api-client expects.
 */

import type { AuthSession, User } from "./types"

const DB = "prometheus-shadcn-auth"
const USERS_KEY = `${DB}/users`
const SESSIONS_KEY = `${DB}/sessions`

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000 // 30 days
const MIN_PW_LENGTH = 8
const DUMMY_HASH = sha256("prometheus-dummy-password")

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

function save<T>(key: string, value: T): void {
  localStorage.setItem(key, JSON.stringify(value))
}

async function sha256(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input))
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
}

export async function hash_password(password: string): Promise<string> {
  return sha256(password)
}

export async function verify_password(
  password_hash: string,
  password: string
): Promise<boolean> {
  return (await sha256(password)) === password_hash
}

export async function user_count(): Promise<number> {
  return load<User[]>(USERS_KEY, []).length
}

export async function authenticate(
  username: string,
  password: string
): Promise<User | null> {
  const users = load<User[]>(USERS_KEY, [])
  const user = users.find((u) => u.username === username)
  if (user === undefined) {
    // Time-constant-ish: verify a dummy hash so a missing user isn't faster.
    await verify_password(await DUMMY_HASH, password)
    return null
  }
  if (!(await verify_password(user.password_hash, password))) {
    return null
  }
  return user
}

export async function create_user(
  username: string,
  password: string,
  is_admin = true
): Promise<User> {
  const users = load<User[]>(USERS_KEY, [])
  if (users.some((u) => u.username === username)) {
    throw new Error("Athena is already set up")
  }
  const user: User = {
    id: users.length > 0 ? Math.max(...users.map((u) => u.id ?? 0)) + 1 : 1,
    username,
    password_hash: await hash_password(password),
    is_admin,
    created_at: new Date().toISOString(),
    appearance: null,
    dashboard: null,
  }
  save(USERS_KEY, [...users, user])
  return user
}

export async function create_session(user: User): Promise<[string, AuthSession]> {
  const token = crypto.randomUUID().replaceAll("-", "")
  const sessions = load<AuthSession[]>(SESSIONS_KEY, [])
  const session: AuthSession = {
    id: sessions.length > 0 ? Math.max(...sessions.map((s) => s.id ?? 0)) + 1 : 1,
    token_hash: await sha256(token),
    user_id: user.id ?? 0,
    csrf_token: crypto.randomUUID().replaceAll("-", ""),
    created_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
  }
  // Housekeeping: drop expired sessions whenever someone signs in.
  const valid = sessions.filter((s) => new Date(s.expires_at) > new Date())
  save(SESSIONS_KEY, [...valid, session])
  return [token, session]
}

export async function session_for_token(token: string): Promise<
  [AuthSession, User] | null
> {
  const sessions = load<AuthSession[]>(SESSIONS_KEY, [])
  const users = load<User[]>(USERS_KEY, [])
  const token_hash = await sha256(token)
  const row = sessions.find((s) => s.token_hash === token_hash)
  if (row === undefined) {
    return null
  }
  const user = users.find((u) => u.id === row.user_id)
  if (user === undefined) {
    return null
  }
  const expires = new Date(row.expires_at)
  if (expires <= new Date()) {
    await delete_session(token)
    return null
  }
  return [row, user]
}

export async function delete_session(token: string): Promise<void> {
  const sessions = load<AuthSession[]>(SESSIONS_KEY, [])
  const token_hash = await sha256(token)
  save(
    SESSIONS_KEY,
    sessions.filter((s) => s.token_hash !== token_hash)
  )
}

export async function set_password(
  user: User,
  password: string,
  keep_session: number | null = null
): Promise<void> {
  if (password.length < MIN_PW_LENGTH) {
    throw new Error(`Password must be at least ${MIN_PW_LENGTH} characters`)
  }
  const users = load<User[]>(USERS_KEY, [])
  const idx = users.findIndex((u) => u.id === user.id)
  if (idx === -1) {
    return
  }
  users[idx] = { ...user, password_hash: await hash_password(password) }
  save(USERS_KEY, users)

  const sessions = load<AuthSession[]>(SESSIONS_KEY, [])
  const remaining = sessions.filter(
    (s) => s.user_id !== (user.id ?? 0) || s.id === keep_session
  )
  save(SESSIONS_KEY, remaining)
}
