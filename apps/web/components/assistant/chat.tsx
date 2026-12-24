"use client"

import * as React from "react"
import { useTranslation } from "react-i18next"
import ReactMarkdown from "react-markdown"
import remarkGfm from "remark-gfm"
import {
  PlusIcon,
  SendIcon,
  SquareIcon,
  Trash2Icon,
  TriangleAlertIcon,
} from "lucide-react"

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
import { Alert, AlertDescription } from "@workspace/ui/components/alert"
import { Bubble, BubbleContent } from "@workspace/ui/components/bubble"
import { Button } from "@workspace/ui/components/button"
import { Message, MessageContent } from "@workspace/ui/components/message"
import { Spinner } from "@workspace/ui/components/spinner"
import { Textarea } from "@workspace/ui/components/textarea"

import { ModelPicker } from "@/components/assistant/model-picker"
import { ToolCall } from "@/components/assistant/tool-call"
import {
  useChat,
  type ChatMessage,
  type Conversation,
} from "@/components/assistant/use-chat"
import { useModels } from "@/components/assistant/use-models"
import { useAuth } from "@/components/auth-provider"

const MARKDOWN =
  "flex flex-col gap-2 [&_a]:underline [&_code]:font-mono [&_code]:text-[0.9em] [&_h1]:font-bold [&_h2]:font-bold [&_h3]:font-bold [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-auto [&_pre]:rounded-md [&_pre]:bg-muted [&_pre]:p-2 [&_table]:block [&_table]:overflow-auto [&_td]:border [&_td]:px-2 [&_th]:border [&_th]:px-2 [&_ul]:list-disc [&_ul]:pl-5"

export function Chat() {
  const { user } = useAuth()
  const { t } = useTranslation("ai")
  // The server refuses everyone else; this is only so they see why.
  if (!user.is_admin) return <p>{t("adminOnly")}</p>
  return <AdminChat />
}

function AdminChat() {
  const { t } = useTranslation("assistant")
  const { t: tc } = useTranslation("common")
  const state = useChat()
  const { chats, chatId, chat, reply, errors, busy } = state
  const { providers } = useModels()
  const [text, setText] = React.useState("")
  const [choices, setChoices] = React.useState<Record<string, boolean>>({})
  const [removing, setRemoving] = React.useState<Conversation | null>(null)
  // Kept apart, so the dialog still names the chat while it closes.
  const [confirming, setConfirming] = React.useState(false)
  const end = React.useRef<HTMLDivElement>(null)

  const messages: ChatMessage[] = [...(chat?.messages ?? [])]
  if (reply?.prompt) {
    messages.push({
      role: "user",
      parts: [
        {
          type: "text",
          text: reply.prompt,
          id: "",
          name: "",
          args: "",
          result: null,
          status: null,
        },
      ],
    })
  }
  if (reply?.parts.length) {
    messages.push({ role: "assistant", parts: reply.parts })
  }
  const waiting = busy
    ? []
    : messages
        .flatMap((m) => m.parts)
        .filter((p) => p.type === "tool" && p.status === "pending")
        .map((p) => p.id)

  React.useEffect(() => {
    end.current?.scrollIntoView({ block: "end" })
  }, [chat, reply])

  function decide(id: string, approved: boolean) {
    const next = { ...choices, [id]: approved }
    // The reply goes on once every waiting call has an answer.
    if (waiting.every((call) => call in next)) {
      setChoices({})
      state.decide(
        Object.fromEntries(waiting.map((call) => [call, next[call]!]))
      )
    } else setChoices(next)
  }

  async function submit() {
    const message = text.trim()
    if (!message || busy) return
    setText("")
    if (!(await state.send(message))) setText(message)
  }

  return (
    <div className="flex h-[calc(100svh-var(--header-height)-4rem)] min-h-80 flex-col gap-4 lg:flex-row">
      <aside
        aria-label={t("chats")}
        className="flex max-h-32 shrink-0 flex-col gap-1 overflow-y-auto lg:max-h-none lg:w-56"
      >
        <Button
          variant="outline"
          size="sm"
          className="shrink-0 justify-start"
          onClick={() => state.select(null)}
        >
          <PlusIcon data-icon="inline-start" />
          {t("newChat")}
        </Button>
        {chats?.map((c) => (
          <div key={c.id} className="flex shrink-0 items-center gap-1">
            <Button
              variant={c.id === chatId ? "secondary" : "ghost"}
              size="sm"
              className="min-w-0 flex-1 justify-start"
              aria-current={c.id === chatId ? "page" : undefined}
              onClick={() => state.select(c.id)}
            >
              <span className="truncate">{c.title}</span>
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("deleteChat", { title: c.title })}
              onClick={() => {
                setRemoving(c)
                setConfirming(true)
              }}
            >
              <Trash2Icon />
            </Button>
          </div>
        ))}
      </aside>

      <section className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col gap-3">
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
          {!messages.length && !chatId && (
            <p className="m-auto text-center text-muted-foreground">
              {t("empty")}
            </p>
          )}
          {messages.map((message, i) => (
            <Message
              key={i}
              align={message.role === "user" ? "end" : "start"}
            >
              <MessageContent>
                {message.parts.map((part, j) =>
                  part.type === "tool" ? (
                    <ToolCall
                      key={part.id}
                      part={part}
                      waiting={waiting.includes(part.id)}
                      choice={choices[part.id]}
                      onDecide={(approved) => decide(part.id, approved)}
                    />
                  ) : message.role === "user" ? (
                    <Bubble key={j} align="end">
                      <BubbleContent className="whitespace-pre-wrap">
                        {part.text}
                      </BubbleContent>
                    </Bubble>
                  ) : (
                    <div key={j} className={MARKDOWN}>
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {part.text}
                      </ReactMarkdown>
                    </div>
                  )
                )}
              </MessageContent>
            </Message>
          ))}
          {busy && (
            <p
              role="status"
              className="flex items-center gap-2 text-sm text-muted-foreground"
            >
              <Spinner />
              {t("replying")}
            </p>
          )}
          {errors.map((error, i) => (
            <Alert key={i} variant="destructive">
              <TriangleAlertIcon />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ))}
          <div ref={end} />
        </div>

        <form
          className="flex flex-col gap-2 rounded-xl border p-2"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <Textarea
            aria-label={t("message")}
            placeholder={t("message")}
            value={text}
            rows={2}
            className="max-h-40 resize-none border-0 shadow-none focus-visible:ring-0 dark:bg-transparent"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault()
                void submit()
              }
            }}
          />
          <div className="flex items-center justify-end gap-2">
            <ModelPicker
              providers={providers}
              value={state.model}
              onChange={state.setModel}
            />
            {busy ? (
              <Button
                type="button"
                size="icon-sm"
                variant="outline"
                aria-label={t("stop")}
                onClick={state.stop}
              >
                <SquareIcon />
              </Button>
            ) : (
              <Button
                type="submit"
                size="icon-sm"
                aria-label={t("send")}
                disabled={!text.trim()}
              >
                <SendIcon />
              </Button>
            )}
          </div>
        </form>
      </section>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("deleteChat", { title: removing?.title ?? "" })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("deleteDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tc("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (removing) void state.remove(removing.id)
                setConfirming(false)
              }}
            >
              {t("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
