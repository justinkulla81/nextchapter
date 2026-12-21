'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { usePostHog } from '@/lib/posthog/client'
import { listCrucibleAiMessages, sendCrucibleAiMessage, type CrucibleAiChatMessage } from '@/app/noexperience/actions'
import type { CrucibleWorkspaceTask } from '@/lib/crucible/ai-workspace'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

// The built-in AI workspace, shown under a task. Collapsed by default: using
// it is optional, and any other AI is still allowed. The conversation is
// saved with the attempt, and the panel says so before the first message.
export function CrucibleAiWorkspace({ sessionId, task }: { sessionId: string; task: CrucibleWorkspaceTask }) {
  const posthog = usePostHog()
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<CrucibleAiChatMessage[]>([])
  const [loaded, setLoaded] = useState(false)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [remaining, setRemaining] = useState<number | null>(null)
  const [isPending, startTransition] = useTransition()
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open || loaded) return
    listCrucibleAiMessages(sessionId, task)
      .then((rows) => setMessages(rows))
      .catch(() => {})
      .finally(() => setLoaded(true))
  }, [open, loaded, sessionId, task])

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' })
  }, [messages])

  function toggle() {
    const next = !open
    setOpen(next)
    if (next) posthog?.capture('crucible_ai_workspace_opened', { sessionId, task })
  }

  function send() {
    const text = draft.trim()
    if (!text) return
    setError(null)
    setMessages((m) => [...m, { role: 'user', content: text }])
    setDraft('')
    startTransition(async () => {
      try {
        const res = await sendCrucibleAiMessage(sessionId, task, text)
        setRemaining(res.remaining)
        if (res.ok) {
          setMessages((m) => [...m, { role: 'assistant', content: res.reply }])
        } else {
          setMessages((m) => m.slice(0, -1))
          setDraft(text)
          setError(res.message)
        }
      } catch {
        setMessages((m) => m.slice(0, -1))
        setDraft(text)
        setError("The AI didn't answer. Try again in a moment.")
      }
    })
  }

  return (
    <div className={cn('rounded-lg border border-border bg-white', isPending && 'cursor-wait [&_*]:cursor-wait')}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-medium text-foreground"
      >
        <span>Use the built-in AI (optional)</span>
        <span className="text-xs text-muted-foreground">{open ? 'Hide' : 'Open'}</span>
      </button>
      {open && (
        <div className="space-y-3 border-t border-border px-4 py-3">
          <p className="text-xs text-muted-foreground">
            Ask it anything about this task. The conversation is saved with your result, so employers can see how you
            work with AI. Any other AI is fine too.
          </p>
          {!loaded ? (
            <p className="text-xs text-muted-foreground">Loading your conversation…</p>
          ) : messages.length > 0 ? (
            <div className="max-h-80 space-y-2 overflow-y-auto">
              {messages.map((m, i) => (
                <div
                  key={i}
                  className={cn(
                    'max-w-[90%] whitespace-pre-line rounded-lg px-3 py-2 text-sm',
                    m.role === 'user' ? 'ml-auto rounded-tr-none bg-brand text-white' : 'mr-auto rounded-tl-none border border-border bg-off-white text-foreground'
                  )}
                >
                  {m.content}
                </div>
              ))}
              {isPending && <p className="text-xs text-muted-foreground">The AI is writing…</p>}
              <div ref={endRef} />
            </div>
          ) : null}
          {error && <p className="rounded-md bg-destructive/10 p-2 text-xs text-destructive">{error}</p>}
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault()
              send()
            }}
          >
            <label htmlFor={`ws-${task}`} className="sr-only">
              Message to the AI
            </label>
            <Textarea
              id={`ws-${task}`}
              rows={2}
              value={draft}
              maxLength={2000}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  send()
                }
              }}
              placeholder="Ask the AI…"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">{remaining != null ? `${remaining} messages left on this task` : 'Enter to send'}</span>
              <Button type="submit" size="sm" variant="outline" disabled={isPending || !draft.trim()}>
                Send to the AI
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
