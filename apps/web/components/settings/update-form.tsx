"use client"

import * as React from "react"

import { CheckCircle2Icon, HardDriveDownloadIcon, RefreshCwIcon, XIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import { api, errorMessage, type SelfUpdateResult, type SelfUpdateStatus } from "@workspace/api-client"
import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@workspace/ui/components/field"
import { Spinner } from "@workspace/ui/components/spinner"
import { Switch } from "@workspace/ui/components/switch"
import { toast } from "@workspace/ui/components/toast"

type UpdateStatus = {
  enabled: boolean
  installed: string
  latest: string | null
  last_checked: string | null
}

/** Settings → Updates: whether you are told about new releases, and when it last checked. */
export function UpdateForm() {
  const { t } = useTranslation("settings")
  const [status, setStatus] = React.useState<UpdateStatus | null>(null)
  const [checking, setChecking] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  // Self-update state
  const [selfUpdating, setSelfUpdating] = React.useState(false)
  const [selfUpdateStatus, setSelfUpdateStatus] = React.useState<SelfUpdateStatus | null>(null)
  const [selfUpdateResult, setSelfUpdateResult] = React.useState<SelfUpdateResult | null>(null)

  async function load() {
    setError(null)
    const { data, error: err } = await api.GET<UpdateStatus>(
      "/api/settings/update"
    )
    if (err) {
      setError(t("updates.readFailed"))
      return
    }
    if (data) setStatus(data)
  }

  React.useEffect(() => {
    void load()
  }, [])

  async function setEnabled(next: boolean) {
    setError(null)
    const { error: err } = await api.PUT("/api/settings/update", {
      body: { enabled: next },
    })
    if (err) {
      setError(t("updates.readFailed"))
      return
    }
    if (status) setStatus({ ...status, enabled: next })
  }

  async function check() {
    setChecking(true)
    setError(null)
    const { data, error: err } = await api.POST<UpdateStatus>(
      "/api/settings/update/check"
    )
    setChecking(false)
    if (err) {
      setError(t("updates.checkFailed"))
      return
    }
    if (data) {
      setStatus(data)
      void toast.add({
        type: "success",
        title: t("updates.checked"),
      })
    }
  }

  // ---- self-update ----

  async function pollSelfUpdateStatus() {
    const { data, error: err } = await api.GET<SelfUpdateStatus>(
      "/api/settings/update/self/status"
    )
    if (err || !data) {
      // Server may be restarting (or unreachable). Keep retrying.
      setSelfUpdateStatus((prev) => prev ?? { status: "installing", version: null, error: null, detail: null })
      setTimeout(() => void pollSelfUpdateStatus(), 2000)
      return
    }
    setSelfUpdateStatus(data)
    if (data.status === "done") {
      // The server is about to restart itself; wait for it to come back.
      setSelfUpdating(true)
      void toast.add({
        type: "success",
        title: t("updates.updated", { version: data.version ?? "" }),
        description: t("updates.restarting"),
      })
      // Wait for the server to restart, then reload the page.
      let attempts = 0
      const waitForRestart = async () => {
        attempts++
        try {
          const res = await api.GET<UpdateStatus>("/api/settings/update")
          if (res.data && res.data.installed === data.version) {
            // New version is running; reload the page.
            window.location.reload()
            return
          }
        } catch {
          // Server still down; keep waiting.
        }
        if (attempts < 60) {
          setTimeout(() => void waitForRestart(), 2000)
        } else {
          setSelfUpdating(false)
          void toast.add({
            type: "destructive",
            title: t("updates.notBackYet"),
            description: t("updates.reloadPage"),
          })
        }
      }
      setTimeout(() => void waitForRestart(), 3000)
    } else if (data.status === "failed") {
      setSelfUpdating(false)
      void toast.add({
        type: "destructive",
        title: t("updates.updateFailed"),
        description: data.error ?? data.detail ?? t("updates.unknownError"),
      })
    } else {
      // Keep polling while the update is in flight.
      setTimeout(() => void pollSelfUpdateStatus(), 2000)
    }
  }

  async function updateSelf() {
    setError(null)
    setSelfUpdateResult(null)
    setSelfUpdateStatus(null)
    const { data, error: err } = await api.POST<SelfUpdateResult>(
      "/api/settings/update/self"
    )
    if (err) {
      setSelfUpdateResult({ started: false, version: null, error: errorMessage(err, t("updates.updateFailed")) })
      return
    }
    setSelfUpdateResult(data)
    if (!data || !data.started) {
      return
    }
    setSelfUpdating(true)
    void pollSelfUpdateStatus()
  }

  if (!status) return null

  const outOfDate =
    status.latest !== null && status.latest !== status.installed

  return (
    <div className="flex flex-col gap-4 md:gap-6">
      <Card>
        <CardHeader>
          <CardTitle>{t("updates.title")}</CardTitle>
          <CardDescription>{t("updates.description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field orientation="horizontal">
              <FieldLabel>{t("updates.title")}</FieldLabel>
              <Switch
                checked={status.enabled}
                onCheckedChange={setEnabled}
                aria-checked={status.enabled}
              />
            </Field>
            {!status.enabled && (
              <FieldDescription>{t("updates.noticeOff")}</FieldDescription>
            )}
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("updates.title")}</CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel>{t("updates.installed")}</FieldLabel>
              <p className="text-sm">{status.installed}</p>
            </Field>
            <Field>
              <FieldLabel>{t("updates.latest")}</FieldLabel>
              <p className="text-sm">
                {status.latest === null ? t("updates.unknown") : status.latest}
              </p>
            </Field>
            <Field>
              <FieldLabel>{t("updates.lastChecked")}</FieldLabel>
              <p className="text-sm">
                {status.last_checked === null
                  ? t("updates.never")
                  : new Date(status.last_checked).toLocaleString()}
              </p>
            </Field>
            <Field orientation="horizontal">
              <Button
                type="button"
                onClick={check}
                disabled={checking}
                variant="outline"
              >
                {checking ? (
                  <RefreshCwIcon data-icon="inline-start" className="animate-spin" />
                ) : (
                  <RefreshCwIcon data-icon="inline-start" />
                )}
                {t("updates.checkNow")}
              </Button>
            </Field>
          </FieldGroup>
        </CardContent>
        {status.latest !== null && (
          <CardAction>
            {outOfDate ? (
              <div className="flex items-center gap-2 text-sm text-foreground">
                <XIcon data-icon="inline-start" />
                {t("updates.updateAvailable")}
              </div>
            ) : (
              <div className="flex items-center gap-2 text-sm text-success-foreground">
                <CheckCircle2Icon data-icon="inline-start" />
                {t("updates.upToDate")}
              </div>
            )}
          </CardAction>
        )}
      </Card>

      {outOfDate && (
        <Card>
          <CardHeader>
            <CardTitle>{t("updates.installTitle")}</CardTitle>
            <CardDescription>{t("updates.installDescription")}</CardDescription>
          </CardHeader>
          <CardContent>
            <Field orientation="horizontal">
              <Button
                type="button"
                onClick={updateSelf}
                disabled={selfUpdating}
                variant={selfUpdating ? "default" : "outline"}
              >
                {selfUpdating ? (
                  <>
                    <Spinner data-icon="inline-start" className="mr-2" />
                    {t("updates.installing")}
                  </>
                ) : (
                  <>
                    <HardDriveDownloadIcon data-icon="inline-start" className="mr-2" />
                    {t("updates.updateNow")}
                  </>
                )}
              </Button>
            </Field>
            {selfUpdateStatus && (
              <div className="mt-3 text-xs text-muted-foreground">
                {t("updates.status", { status: selfUpdateStatus.status })}
                {selfUpdateStatus.version && (
                  <span className="ml-2">({selfUpdateStatus.version})</span>
                )}
              </div>
            )}
            {selfUpdateResult && !selfUpdateResult.started && selfUpdateResult.error && (
              <div className="mt-3 rounded-md border border-destructive/50 bg-destructive/10 p-2 text-[12px] text-destructive">
                {selfUpdateResult.error}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {error && (
        <div className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-[12px] text-destructive">
          <XIcon data-icon="inline-start" className="mr-2 size-4 shrink-0" />
          {error}
        </div>
      )}
    </div>
  )
}
