"use client"

import * as React from "react"
import type { ParseKeys } from "i18next"
import { Trans, useTranslation } from "react-i18next"
import {
  CloudIcon,
  CpuIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react"

import { api, errorMessage, type Schemas } from "@workspace/api-client"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog"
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
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxTrigger,
} from "@workspace/ui/components/combobox"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@workspace/ui/components/empty"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from "@workspace/ui/components/field"
import { Input } from "@workspace/ui/components/input"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@workspace/ui/components/item"
import { Skeleton } from "@workspace/ui/components/skeleton"
import { Spinner } from "@workspace/ui/components/spinner"
import { Switch } from "@workspace/ui/components/switch"
import { Textarea } from "@workspace/ui/components/textarea"
import { toast } from "@workspace/ui/components/toast"

import { ModelPicker } from "@/components/assistant/model-picker"
import { useModels, type ModelRef } from "@/components/assistant/use-models"
import { useAuth } from "@/components/auth-provider"
import { IntegrationDialog } from "@/components/settings/ai-integration-dialog"
import {
  ProviderDialog,
  type Provider,
  type ProviderEditing,
  type ProviderKind,
} from "@/components/settings/ai-provider-dialog"
import {
  editingFor,
  LocalServerButtons,
  localServersSentence,
  useLocalAiServers,
} from "@/components/settings/local-ai-servers"

type AiSettings = Schemas["AiSettings"]
type Integration = Schemas["IntegrationOut"]
type IntegrationKind = Schemas["IntegrationKindOut"]

type KindGroup = { value: string; items: ProviderKind[] }

/**
 * A searchable "Add provider" picker: models.dev lists dozens of providers, too many
 * for a plain menu.
 */
export function AddMenu({
  kinds,
  onPick,
  label,
}: {
  kinds: ProviderKind[]
  onPick: (kind: ProviderKind) => void
  label?: string
}) {
  const { t } = useTranslation("ai")
  const groups = React.useMemo<KindGroup[]>(() => {
    const byLabel = (a: ProviderKind, b: ProviderKind) =>
      a.label.localeCompare(b.label)
    return [
      {
        value: "cloud",
        items: kinds.filter((k) => k.group === "cloud").sort(byLabel),
      },
      {
        value: "local",
        items: kinds.filter((k) => k.group === "local").sort(byLabel),
      },
      // Custom endpoints stay last, in the server's order.
      { value: "custom", items: kinds.filter((k) => k.group === "custom") },
    ].filter((g) => g.items.length > 0)
  }, [kinds])
  const groupLabels: Record<string, string> = {
    cloud: t("addMenu.groupCloud"),
    local: t("addMenu.groupLocal"),
    custom: t("addMenu.groupCustom"),
  }
  return (
    <Combobox
      items={groups}
      value={null}
      onValueChange={(k: ProviderKind | null) => {
        if (k) onPick(k)
      }}
      itemToStringLabel={(k: ProviderKind) => k.label}
      itemToStringValue={(k: ProviderKind) => k.id}
    >
      <ComboboxTrigger render={<Button variant="outline" size="sm" />}>
        <PlusIcon />
        {label ?? t("addMenu.addProvider")}
      </ComboboxTrigger>
      <ComboboxContent className="w-64 max-w-[calc(100vw-2rem)]" align="end">
        <ComboboxInput showTrigger={false} placeholder={t("addMenu.search")} />
        <ComboboxEmpty>{t("addMenu.noMatch")}</ComboboxEmpty>
        <ComboboxList>
          {(group: KindGroup) => (
            <ComboboxGroup key={group.value} items={group.items}>
              <ComboboxLabel>{groupLabels[group.value]}</ComboboxLabel>
              <ComboboxCollection>
                {(k: ProviderKind) => (
                  <ComboboxItem key={k.id} value={k}>
                    {k.label}
                  </ComboboxItem>
                )}
              </ComboboxCollection>
            </ComboboxGroup>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}

function ProvidersCard({ onChanged }: { onChanged: () => void }) {
  const { t } = useTranslation("ai")
  const [kinds, setKinds] = React.useState<ProviderKind[]>([])
  const [providers, setProviders] = React.useState<Provider[] | null>(null)
  const [editing, setEditing] = React.useState<ProviderEditing>(null)
  const [removing, setRemoving] = React.useState<Provider | null>(null)
  const load = React.useCallback(async () => {
    const { data } = await api.GET("/api/ai/providers")
    setProviders(data ?? [])
  }, [])

  React.useEffect(() => {
    void api
      .GET("/api/ai/kinds")
      .then(({ data }) => setKinds(data ?? []))
    void load()
  }, [load])

  const kindOf = (id: string) => kinds.find((k) => k.id === id)
  const local = useLocalAiServers(kinds)

  async function remove(p: Provider) {
    setRemoving(null)
    const { error } = await api.DELETE(
      "/api/ai/providers/{provider_id}",
      {
        params: { path: { provider_id: p.id } },
      }
    )
    if (error) {
      toast.add({
        type: "error",
        title: t("providers.couldntRemove"),
        description: errorMessage(error),
      })
      return
    }
    await load()
    onChanged()
  }

  async function saved() {
    setEditing(null)
    await load()
    onChanged()
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("providers.title")}</CardTitle>
        <CardDescription>{t("providers.description")}</CardDescription>
        {providers?.length ? (
          <CardAction>
            <AddMenu kinds={kinds} onPick={(kind) => setEditing({ kind })} />
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        {providers === null ? (
          <Skeleton className="h-16 w-full" />
        ) : providers.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                {local.length ? <CpuIcon /> : <CloudIcon />}
              </EmptyMedia>
              <EmptyTitle>{t("providers.emptyTitle")}</EmptyTitle>
              <EmptyDescription>
                {local.length
                  ? localServersSentence(local)
                  : t("providers.emptyDescription")}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent className="flex-row flex-wrap justify-center">
              <LocalServerButtons
                servers={local}
                onUse={(server) => setEditing(editingFor(server))}
              />
              <AddMenu
                kinds={kinds}
                onPick={(kind) => setEditing({ kind })}
                label={local.length ? t("anotherProvider") : t("addAProvider")}
              />
            </EmptyContent>
          </Empty>
        ) : (
          <ItemGroup className="gap-2">
            {providers.map((p) => (
              <Item key={p.id} variant="outline" size="sm">
                <ItemContent>
                  <ItemTitle>{p.name}</ItemTitle>
                  <ItemDescription>
                    {kindOf(p.kind)?.label ?? p.kind}
                    {p.values.base_url ? ` · ${p.values.base_url}` : ""}
                  </ItemDescription>
                </ItemContent>
                <ItemActions>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("providers.editAria", { name: p.name })}
                    onClick={() => {
                      const kind = kindOf(p.kind)
                      if (kind) setEditing({ kind, provider: p })
                    }}
                  >
                    <PencilIcon />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("providers.removeAria", { name: p.name })}
                    onClick={() => setRemoving(p)}
                  >
                    <Trash2Icon />
                  </Button>
                </ItemActions>
              </Item>
            ))}
          </ItemGroup>
        )}
      </CardContent>
      <ProviderDialog
        editing={editing}
        onClose={() => setEditing(null)}
        onSaved={saved}
      />
      <AlertDialog
        open={removing !== null}
        onOpenChange={(o) => !o && setRemoving(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("providers.removeTitle", { name: removing?.name })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("providers.removeDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => removing && void remove(removing)}
            >
              {t("remove")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}

type SaveAi = (next: AiSettings, message: string) => Promise<void>

/**
 * The AI settings row, shared by the cards so one card's save never undoes another's.
 * Reloaded when providers change (removing one can clear the default model).
 */
function useAiSettings(version: number) {
  const { t } = useTranslation("ai")
  const [settings, setSettings] = React.useState<AiSettings | null>(null)

  React.useEffect(() => {
    void api.GET("/api/settings/ai").then(({ data }) => {
      if (data) setSettings(data)
    })
  }, [version])

  const save = React.useCallback<SaveAi>(
    async (next, message) => {
      const previous = settings
      setSettings(next)
      const { data, error } = await api.PUT("/api/settings/ai", {
        body: next,
      })
      if (data) {
        setSettings(data)
        toast.add({ type: "success", title: message })
      } else {
        setSettings(previous)
        toast.add({
          type: "error",
          title: t("saveFailed"),
          description: errorMessage(error),
        })
      }
    },
    [settings, t]
  )
  return { settings, save }
}

function DefaultsCard({
  version,
  settings,
  save,
}: {
  version: number
  settings: AiSettings | null
  save: SaveAi
}) {
  const { t } = useTranslation("ai")
  const { providers, reload } = useModels()
  React.useEffect(() => {
    if (version > 0) void reload()
  }, [version, reload])

  if (!providers?.length && settings !== null) return null

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("defaults.title")}</CardTitle>
        <CardDescription>{t("defaults.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        {settings === null ? (
          <Skeleton className="h-24 w-full" />
        ) : (
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="default-model">
                {t("defaults.defaultModel")}
              </FieldLabel>
              <ModelPicker
                id="default-model"
                variant="field"
                providers={providers}
                value={settings.default_model}
                onChange={(ref: ModelRef) =>
                  void save(
                    { ...settings, default_model: ref },
                    t("defaults.defaultModelSaved")
                  )
                }
              />
              <FieldDescription>
                {t("defaults.defaultModelHelp")}
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="title-model">
                {t("defaults.titleModel")}
              </FieldLabel>
              <ModelPicker
                id="title-model"
                variant="field"
                providers={providers}
                value={settings.title_model}
                onChange={(ref: ModelRef) =>
                  void save(
                    { ...settings, title_model: ref },
                    t("defaults.titleModelSaved")
                  )
                }
              />
              <FieldDescription>
                {t("defaults.titleModelHelp")}
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="advisor-model">
                {t("defaults.advisorModel")}
              </FieldLabel>
              <div className="flex gap-2">
                <ModelPicker
                  id="advisor-model"
                  variant="field"
                  className="flex-1"
                  providers={providers}
                  value={settings.advisor_model}
                  onChange={(ref: ModelRef) =>
                    void save(
                      { ...settings, advisor_model: ref },
                      t("defaults.advisorModelSaved")
                    )
                  }
                />
                {settings.advisor_model && (
                  <Button
                    variant="outline"
                    onClick={() =>
                      void save(
                        { ...settings, advisor_model: null },
                        t("defaults.advisorTurnedOff")
                      )
                    }
                  >
                    {t("defaults.advisorOff")}
                  </Button>
                )}
              </div>
              <FieldDescription>{t("defaults.advisorHelp")}</FieldDescription>
            </Field>
            <Field orientation="horizontal">
              <FieldContent>
                <FieldLabel htmlFor="refine-answers">
                  {t("defaults.refine")}
                </FieldLabel>
                <FieldDescription>{t("defaults.refineHelp")}</FieldDescription>
              </FieldContent>
              <Switch
                id="refine-answers"
                checked={settings.refine_answers}
                onCheckedChange={(checked) =>
                  void save(
                    { ...settings, refine_answers: checked },
                    checked ? t("defaults.refineOn") : t("defaults.refineOff")
                  )
                }
              />
            </Field>
          </FieldGroup>
        )}
      </CardContent>
    </Card>
  )
}

/** One on/off setting: label, a single description, and the switch. */
function ToggleRow({
  id,
  label,
  checked,
  disabled,
  onChange,
  children,
}: {
  id: string
  label: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
  children: React.ReactNode
}) {
  return (
    <Field orientation="horizontal" data-disabled={disabled || undefined}>
      <FieldContent>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <FieldDescription>{children}</FieldDescription>
      </FieldContent>
      <Switch
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
      />
    </Field>
  )
}

type ToggleKey =
  | "memory_enabled"
  | "web_research_enabled"

function useToggle(settings: AiSettings | null, save: SaveAi) {
  const { t } = useTranslation("ai")
  return (key: ToggleKey, name: string) => (checked: boolean) => {
    if (!settings) return
    void save(
      { ...settings, [key]: checked },
      t(checked ? "toggle.on" : "toggle.off", { name })
    )
  }
}

/** Everyday tools the assistant can use. Each is one switch. */
function ToolsCard({
  settings,
  save,
}: {
  settings: AiSettings | null
  save: SaveAi
}) {
  const { t } = useTranslation("ai")
  const toggle = useToggle(settings, save)
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("tools.title")}</CardTitle>
        <CardDescription>{t("tools.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        {settings === null ? (
          <Skeleton className="h-24 w-full" />
        ) : (
          <FieldGroup>
            <ToggleRow
              id="memory-enabled"
              label={t("tools.memory")}
              checked={settings.memory_enabled}
              onChange={toggle("memory_enabled", t("tools.memoryName"))}
            >
              {t("tools.memoryHelp")}
            </ToggleRow>
            <ToggleRow
              id="web-research-enabled"
              label={t("tools.web")}
              checked={settings.web_research_enabled}
              onChange={toggle("web_research_enabled", t("tools.web"))}
            >
              <Trans
                i18nKey="tools.webHelp"
                ns="ai"
                components={{
                  exa: (
                    <a
                      href="https://exa.ai"
                      target="_blank"
                      rel="noopener noreferrer"
                    />
                  ),
                  code: <code />,
                }}
              />
            </ToggleRow>
            <FieldSeparator />
            <FieldDescription>
              <Trans
                i18nKey="tools.skills"
                ns="ai"
                components={{ code: <code /> }}
              />
            </FieldDescription>
          </FieldGroup>
        )}
      </CardContent>
    </Card>
  )
}

function IntegrationsCard() {
  const { t } = useTranslation("ai")
  const [kinds, setKinds] = React.useState<IntegrationKind[]>([])
  const [integrations, setIntegrations] = React.useState<Integration[] | null>(
    null
  )
  const [editing, setEditing] = React.useState<{
    integration: Integration | null
    kinds: IntegrationKind[]
  } | null>(null)
  const [removing, setRemoving] = React.useState<Integration | null>(null)
  const [version, setVersion] = React.useState(0)

  React.useEffect(() => {
    void (async () => {
      const [k, i] = await Promise.all([
        api.GET("/api/ai/integrations/kinds"),
        api.GET("/api/ai/integrations"),
      ])
      setKinds(k.data ?? [])
      setIntegrations(i.data ?? [])
    })()
  }, [version])

  async function remove(integration: Integration) {
    setRemoving(null)
    const { error } = await api.DELETE(
      "/api/ai/integrations/{integration_id}",
      {
        params: { path: { integration_id: integration.id } },
      }
    )
    if (error) {
      toast.add({
        type: "error",
        title: t("providers.couldntRemove"),
        description: errorMessage(error),
      })
      return
    }
    setVersion((v) => v + 1)
  }

  function saved() {
    setEditing(null)
    setVersion((v) => v + 1)
  }

  const list = integrations ?? []
  const transportSummary = (t: Integration["transport"]) =>
    t.type === "stdio"
      ? `${t.command} ${(t.args ?? []).join(" ")}`.trim()
      : (t as { url: string }).url

  if (integrations === null) {
    return <Skeleton className="h-24 w-full" />
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("integrations.title")}</CardTitle>
        <CardDescription>{t("integrations.description")}</CardDescription>
        <CardAction>
          {kinds.length ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditing({ integration: null, kinds })}
            >
              <PlusIcon />
              {t("integrations.add")}
            </Button>
          ) : null}
        </CardAction>
      </CardHeader>
      <CardContent>
        {list.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyTitle>{t("integrations.emptyTitle")}</EmptyTitle>
            </EmptyHeader>
          </Empty>
        ) : (
          <ItemGroup className="gap-2">
            {list.map((integration) => (
              <Item key={integration.id} variant="outline" size="sm">
                <ItemContent>
                  <ItemTitle>{integration.name}</ItemTitle>
                  <ItemDescription>
                    {kinds.find((k) => k.id === integration.kind)?.label ??
                      integration.kind}
                    {` · ${transportSummary(integration.transport)}`}
                    {integration.secrets_set?.length
                      ? ` · ${t("integrations.tokenSet")}`
                      : ""}
                  </ItemDescription>
                </ItemContent>
                <ItemActions>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("providers.editAria", {
                      name: integration.name,
                    })}
                    onClick={() => setEditing({ integration, kinds })}
                  >
                    <PencilIcon />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("providers.removeAria", {
                      name: integration.name,
                    })}
                    onClick={() => setRemoving(integration)}
                  >
                    <Trash2Icon />
                  </Button>
                </ItemActions>
              </Item>
            ))}
          </ItemGroup>
        )}
      </CardContent>
      <IntegrationDialog
        editing={editing}
        onClose={() => setEditing(null)}
        onSaved={saved}
      />
      <AlertDialog
        open={removing !== null}
        onOpenChange={(o) => !o && setRemoving(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("providers.removeTitle", { name: removing?.name })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("integrations.removeDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => removing && void remove(removing)}
            >
              {t("remove")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}

const SECTIONS = [
  { id: "models", title: "sections.models" },
  { id: "tools", title: "sections.tools" },
] as const satisfies readonly { id: string; title: ParseKeys<"ai"> }[]

function Section({
  id,
  title,
  description,
  children,
}: {
  id: string
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="flex scroll-mt-20 flex-col gap-4"
    >
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-title`} className="font-heading text-base font-medium">
          {title}
        </h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  )
}

/** Settings → AI: providers, default models, tools and limits (admins only). */
export function AiSettingsView() {
  const { t } = useTranslation("ai")
  const { user } = useAuth()
  const [version, setVersion] = React.useState(0)
  const { settings, save } = useAiSettings(version)
  if (!user.is_admin) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyTitle>{t("adminOnly")}</EmptyTitle>
        </EmptyHeader>
      </Empty>
    )
  }
  return (
    <div className="flex flex-col gap-8">
      <nav aria-label={t("sections.navAria")} className="flex flex-wrap gap-1">
        {SECTIONS.map((s) => (
          <Button
            key={s.id}
            variant="outline"
            size="sm"
            nativeButton={false}
            render={<a href={`#${s.id}`} />}
          >
            {t(s.title)}
          </Button>
        ))}
      </nav>
      <Section
        id="models"
        title={t("sections.models")}
        description={t("sections.modelsDescription")}
      >
        <ProvidersCard onChanged={() => setVersion((v) => v + 1)} />
        <DefaultsCard version={version} settings={settings} save={save} />
      </Section>
      <Section
        id="tools"
        title={t("sections.tools")}
        description={t("sections.toolsDescription")}
      >
        <ToolsCard settings={settings} save={save} />
        <IntegrationsCard />
      </Section>
    </div>
  )
}
