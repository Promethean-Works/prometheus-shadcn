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

/** Ai settings held on the server and edited on the Settings → AI page. */
export type AiSettings = {
  default_model: { provider_id: string; model: string } | null
  title_model: { provider_id: string; model: string } | null
  advisor_model: { provider_id: string; model: string } | null
  refine_answers: boolean
  memory_enabled: boolean
  web_research_enabled: boolean
  shell_enabled: boolean
  shell_commands?: string[]
  spend_limit_usd?: number | null
  review_model: { provider_id: string; model: string } | null
  review_tool_calls: boolean
  docker_sandbox_enabled: boolean
  durable_execution_enabled: boolean
  coding_stack_enabled: boolean
  browser_use_enabled: boolean
  code_mode_enabled: boolean
  mcp_servers: { id: string; name: string; transport: { type: string; command?: string; args?: string[]; url?: string } }[]
}

/** A provider kind listed by /api/assistant/kinds. */
export type ProviderKind = {
  id: string
  label: string
  group: "cloud" | "local" | "custom"
  fields: ProviderField[]
}

/** A field on a provider kind's add/edit form. */
export type ProviderField = {
  key: string
  label: string
  required: boolean
  secret: boolean
  placeholder?: string
  default?: string
  help?: string
}

/** A saved provider returned by /api/assistant/providers. */
export type ProviderOut = {
  id: string
  kind: string
  name: string
  values: Record<string, string>
  secrets_set: string[]
}

/** ProviderModels entry for /api/assistant/models. */
export type ProviderModels = {
  provider_id: string
  provider_name: string
  models: ProviderModel[]
}

export type ProviderModel = {
  id: string
  name: string | null
  tools: boolean | null
}

/** ModelRef identifies one model on one provider. */
export type ModelRef = {
  provider_id: string
  model: string
}

/** Integration kind listed by /api/assistant/integrations/kinds. */
export type IntegrationKindOut = {
  id: string
  label: string
  description: string
}

/** IntegrationOut returned by /api/assistant/integrations. */
export type IntegrationOut = {
  id: string
  kind: string
  name: string
  transport: IntegrationTransport
  token_env?: string | null
  token_header?: string | null
  secrets_set?: string[]
}

export type IntegrationTransport =
  | { type: "stdio"; command: string; args?: string[] }
  | { type: "http"; url: string }

/** IntegrationIn sent to create/update an integration. */
export type IntegrationIn = {
  id: string
  kind: string
  name: string
  transport: IntegrationTransport
  token_env?: string | null
  token_header?: string | null
  token?: string
}

/** A user row returned by /api/users. */
export type UserRow = {
  id: number
  username: string
  is_admin: boolean
  created_at: string
}

/** A host capability reported by /api/system/capabilities. */
export type Capability = {
  id: string
  label: string
  status: "ready" | "stopped" | "missing" | "unsupported" | "needs_privilege"
  endpoint?: string | null
  provider?: string | null
  detail?: string | null
}

export type CapabilityManifest = {
  capabilities: Capability[]
}

/** Server version reported by /api/system/version. */
export type Version = {
  version: string
}

/** Update status returned by /api/settings/update. */
export type UpdateStatus = {
  enabled: boolean
  installed: string
  latest: string | null
  last_checked: string | null
}

/** Update notice toggle sent to /api/settings/update. */
export type UpdateToggle = {
  enabled: boolean
}

/** Result of triggering a self-update via /api/settings/update/self. */
export type SelfUpdateResult = {
  started: boolean
  /** Version being installed (null if it didn't start). */
  version: string | null
  /** Error message if the update couldn't start. */
  error: string | null
}

/** Current status of a self-update, polled from /api/settings/update/self/status. */
export type SelfUpdateStatus = {
  status: "idle" | "preparing" | "downloading" | "installing" | "done" | "failed"
  version: string | null
  error: string | null
  detail: string | null
}

export type Schemas = {
  AiSettings: AiSettings
  ProviderKind: ProviderKind
  ProviderOut: ProviderOut
  ProviderModels: ProviderModels
  ModelRef: ModelRef
  IntegrationKindOut: IntegrationKindOut
  IntegrationOut: IntegrationOut
  IntegrationIn: IntegrationIn
  UserRow: UserRow
  Capability: Capability
  CapabilityManifest: CapabilityManifest
  Version: Version
  UpdateStatus: UpdateStatus
  UpdateToggle: UpdateToggle
  SelfUpdateResult: SelfUpdateResult
  SelfUpdateStatus: SelfUpdateStatus
}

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
  { method = "GET", body, params }: {
    method?: string
    body?: unknown
    params?: { path?: Record<string, string | number> }
  } = {}
): Promise<{ data: T | null; error: unknown }> {
  let resolved = path
  if (params?.path) {
    for (const [key, value] of Object.entries(params.path)) {
      resolved = resolved.replace(`{${key}}`, String(value))
    }
  }

  const headers: Record<string, string> = {}
  if (body !== undefined) {
    headers["Content-Type"] = "application/json"
  }
  if (csrfToken && !SAFE_METHODS.has(method)) {
    headers["X-CSRF-Token"] = csrfToken
  }

  let response: Response
  try {
    response = await fetch(resolved, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch (error) {
    return { data: null, error }
  }

  if (response.status === 401 && !resolved.startsWith("/api/auth/")) {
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

  // The body of a failed request is its error (FastAPI's `detail`), never its data.
  if (!response.ok) {
    return { data: null, error: data ?? (response.statusText || `HTTP ${response.status}`) }
  }

  return { data, error: null }
}

export const api = {
  GET: <T = unknown>(path: string) => request<T>(path, { method: "GET" }),
  POST: <T = unknown>(
    path: string,
    opts?: { body?: unknown; params?: { path?: Record<string, string | number> } }
  ) => request<T>(path, { method: "POST", body: opts?.body, params: opts?.params }),
  PUT: <T = unknown>(
    path: string,
    opts?: { body?: unknown; params?: { path?: Record<string, string | number> } }
  ) => request<T>(path, { method: "PUT", body: opts?.body, params: opts?.params }),
  PATCH: <T = unknown>(
    path: string,
    opts?: { body?: unknown; params?: { path?: Record<string, string | number> } }
  ) => request<T>(path, { method: "PATCH", body: opts?.body, params: opts?.params }),
  DELETE: <T = unknown>(
    path: string,
    opts?: { params?: { path?: Record<string, string | number> } }
  ) => request<T>(path, { method: "DELETE", params: opts?.params }),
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
