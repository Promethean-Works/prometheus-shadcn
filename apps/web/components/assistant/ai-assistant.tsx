"use client"

import * as React from "react"
import { useTranslation } from "react-i18next"

import { api, errorMessage } from "@workspace/api-client"
import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import { Input } from "@workspace/ui/components/input"
import {
  Separator,
  separator,
} from "@workspace/ui/components/separator"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@workspace/ui/components/empty"
import { ScrollArea } from "@workspace/ui/components/scroll-area"
import { toast } from "@workspace/ui/components/toast"
import {
  PlusIcon,
  SendIcon,
  Trash2Icon,
  Edit3Icon,
  BotIcon,
} from "lucide-react"

export type Conversation = {
  id: string
  title: string
  provider_id: string | null
  model: string | null
  history: string | null
  created_at: string
  updated_at: string
}

export function AiAssistant() {
  const { t } = useTranslation("assistant")
  const [conversations, setConversations] = React.useState<Conversation[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = React.useState(true)

  React.useEffect(() => {
    void loadConversations()
  }, [])

  async function loadConversations() {
    setLoading(true)
    const { data, error } = await api.GET<Conversation[]>(
      "/api/assistant/conversations"
    )
    setLoading(false)
    if (data) {
      setConversations(data)
      if (!selectedId && data.length > 0) {
        setSelectedId(data[0].id)
      }
    } else {
      toast.add({
        title: errorMessage(error, t("loadFailed")),
        type: "error",
      })
    }
  }

  async function createConversation() {
    const { data, error } = await api.POST<Conversation>(
      "/api/assistant/conversations",
      { body: { title: t("newChat") } }
    )
    if (data) {
      setConversations([data, ...conversations])
      setSelectedId(data.id)
    } else {
      toast.add({
        title: errorMessage(error, t("couldntCreate")),
        type: "error",
      })
    }
  }

  async function deleteConversation(id: string) {
    if (!window.confirm(t("deleteConfirm"))) return
    const { error } = await api.DELETE(
      "/api/assistant/conversations/{conversation_id}",
      { params: { path: { conversation_id: id } } }
    )
    if (error) {
      toast.add({
        title: errorMessage(error, t("couldntDelete")),
        type: "error",
      })
      return
    }
    setConversations(conversations.filter((c) => c.id !== id))
    if (selectedId === id) {
      setSelectedId(conversations.find((c) => c.id !== id)?.id ?? null)
    }
  }

  return (
    <div className="flex h-full flex-col lg:flex-row">
      <aside className="flex w-full flex-col border-r lg:w-1/3 lg:border-r">
        <div className="flex items-center justify-between px-4 py-3 border-b bg-muted/50">
          <div className="flex items-center gap-2">
            <BotIcon className="size-4" />
            <span className="font-semibold">{t("title")}</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={createConversation}
            className="shrink-0"
          >
            <PlusIcon />
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto p-3 space-y-1">
          {loading ? (
            <div className="text-center py-10 text-sm text-muted-foreground">
              {t("loading")}
            </div>
          ) : conversations.length === 0 ? (
            <div className="text-center py-10 text-sm text-muted-foreground">
              {t("noConversations")}
            </div>
          ) : (
            conversations.map((c) => (
              <button
                key={c.id}
                onClick={() => {
                  setSelectedId(c.id)
                }}
                className={`flex items-center gap-2 rounded-lg p-2 text-left transition-colors ${
                  selectedId === c.id
                    ? "bg-primary text-primary-foreground"
                    : "hover:bg-muted text-foreground"
                }`}
              >
                <Edit3Icon className="size-3 shrink-0 opacity-50" />
                <span className="truncate text-sm">{c.title}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={(e) => {
                    e.stopPropagation()
                    void deleteConversation(c.id)
                  }}
                  aria-label={t("delete")}
                  className="ml-auto opacity-0 group-hover:opacity-100"
                >
                  <Trash2Icon className="size-3" />
                </Button>
              </button>
            ))
          )}
        </div>
      </aside>
      <Separator orientation="vertical" className="lg:hidden" />
      <main className="flex-1 flex-col min-w-0">
        {selectedId ? (
          <div className="flex h-full flex-col">
            <ScrollArea className="flex-1 p-4">
              <div className="flex flex-col gap-4 max-w-2xl">
                {conversations.find((c) => c.id === selectedId) ? (
                  <>
                    <Card className="border">
                      <CardHeader>
                        <CardTitle>
                          {conversations.find((c) => c.id === selectedId)?.title}
                        </CardTitle>
                        <CardDescription>{t("chatWith")}</CardDescription>
                      </CardHeader>
                      <CardContent className="h-64 flex flex-col">
                        <div className="flex-1 overflow-y-auto mb-4">
                          <div className="text-center text-sm text-muted-foreground">
                            {t("noMessagesYet")}
                          </div>
                        </div>
                        <div className="flex items-end gap-2 pt-4 border-t">
                          <Input
                            placeholder={t("messagePlaceholder")}
                            className="flex-1"
                          />
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {}}
                            disabled
                          >
                            <SendIcon className="size-4" />
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  </>
                ) : (
                  <div className="text-center py-10 text-sm text-muted-foreground">
                    {t("conversationNotFound")}
                  </div>
                )}
              </div>
            </ScrollArea>
          </div>
        ) : (
          <div className="flex h-full items-center justify-center">
            <div className="text-center">
              <Empty className="border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <BotIcon className="size-8" />
                  </EmptyMedia>
                  <EmptyTitle>{t("startChatting")}</EmptyTitle>
                  <EmptyDescription>{t("startChattingDescription")}</EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button variant="outline" onClick={createConversation}>
                    <PlusIcon />
                    {t("newChat")}
                  </Button>
                </EmptyContent>
              </Empty>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
