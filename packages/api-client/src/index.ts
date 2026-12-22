/**
 * Lightweight typed fetch client for the Athena backend.
 *
 * Same-origin: in production FastAPI serves the UI, and in development
 * `next dev` proxies /api to the server.
 *
 * Sets `X-CSRF-Token` on every non-safe request after login/setup.
 * Calls `onUnauthorized` handler when a non-auth request returns 401.
 */

export type UserOut = { id: number; username: string; is_admin: boolean }

export type AuthStatus = {
  setup_required: boolean
  user: UserOut | null
  csrf_token: string | null
}

export type Credentials = { username: string; password: string }

export type LoginResponse = { csrf_token: string | null }

export type SetupResponse = LoginResponse

let csrfToken: string | null = null
let unauthorizedHandler: (() => void) | null = null

/** Set after login/setup/status; sent as X-CSRF-Token on every write. */
export function setCsrfToken(token: string | null): void {
  csrfToken = token
}

/** The session's CSRF token. */
export function getCsrfToken(): string | null {
  return csrfToken
}

/**
 * Called when a non-auth request comes back 401 (session expired or signed out
 * elsewhere).
 */
export function onUnauthorized(handler: (() => void) | null): void {
  unauthorizedHandler = handler
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"])

async function request<T = unknown>(
  path: string,
  { method = "GET", body }: { method?: string; body?: unknown } = {}
): Promise<{ data: T | null; error: unknown }> {
  const headers: Record<string, string> = {}
  if (body !== undefined) {
    headers["Content-Type"] = "application/json"
  }
  if (csrfToken && !SAFE_METHODS.has(method)) {
    headers["X-CSRF-Token"] = csrfToken
  }

  let response: Response
  try {
    response = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined })
  } catch (error) {
    return { data: null, error }
  }

  if (response.status === 401 && !path.startsWith("/api/auth/")) {
    unauthorizedHandler?.()
  }

  let data: T | null = null
  const contentType = response.headers.get("content-type") ?? ""
  if (contentType.includes("application/json")) {
    try {
      data = (await response.json()) as T
    } catch {
      data = null
    }
  }

  if (!response.ok) {
    return { data, error: response.statusText }
  }

  return { data, error: null }
}

export const api = {
  GET: <T = unknown>(path: string) => request<T>(path, { method: "GET" }),
  POST: <T = unknown>(
    path: string,
    opts?: { body?: unknown }
  ) => request<T>(path, { method: "POST", body: opts?.body }),
}

/** A readable message from a FastAPI error body (`detail` string or validation list). */
export function errorMessage(error: unknown, fallback = "Something went wrong"): string {
  if (error && typeof error === "object" && "detail" in error) {
    const detail = (error as { detail: unknown }).detail
    if (typeof detail === "string") return detail
    if (Array.isArray(detail)) {
      return detail
        .map((d) => {
          const item = d as { loc?: unknown[]; msg?: string }
          const field = item.loc?.[item.loc.length - 1]
          const msg = (item.msg ?? "").replace(/^Value error, /, "")
          return field ? `${String(field)}: ${msg}` : msg
        })
        .join(". ")
    }
  }
  if (typeof error === "string") return error
  return fallback
}
