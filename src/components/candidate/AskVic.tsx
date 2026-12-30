'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { VictoriaAvatar } from '@/components/VictoriaAvatar'
import { askVic, type VicReply } from '@/app/dashboard/coach/actions'
import { COACH_MESSAGE_MAX_LENGTH } from '@/lib/constants/coach'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'

// "Ask Vic" on Home (owner, 2026-12-30): one line to type in, under today's note. It reads nothing from the database when Home loads;
// the conversation is read and saved only when a message is sent. The whole conversation is on /coaching. The button is outlined,
// because Home's one orange action is the note's.

type Line = { from: 'member' | 'vic'; text: string }

export function AskVic({ suggestions, ask = askVic }: { suggestions: string[]; ask?: (content: string) => Promise<VicReply> }) {
  const [lines, setLines] = useState<Line[]>([])
  const [text, setText] = useState('')
  const [waiting, setWaiting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const log = useRef<HTMLDivElement>(null)

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight })
  }, [lines, waiting])

  async function send(content: string, suggested: boolean) {
    const message = content.trim()
    if (!message || waiting) return
    posthog.capture('home_vic_asked', { suggested, first: lines.length === 0 })
    setError(null)
    setText('')
    setWaiting(true)
    setLines((l) => [...l, { from: 'member', text: message }])
    const result = await ask(message).catch((): VicReply => ({ error: 'That did not send. Check your connection and try again.' }))
    setWaiting(false)
    if (result.error !== undefined) {
      setLines((l) => l.slice(0, -1))
      setText(message)
      setError(result.error)
      return
    }
    const { reply } = result
    setLines((l) => [...l, { from: 'vic', text: reply }])
  }

  return (
    <section aria-labelledby="ask-vic" className={cn('space-y-3 rounded-2xl border border-border bg-white p-4 sm:p-5', waiting && 'cursor-wait')}>
      <div className="flex items-center justify-between gap-3">
        <h2 id="ask-vic" className="flex items-center gap-3 text-base font-semibold text-ink"><VictoriaAvatar size={36} />Ask Vic, your AI coach</h2>
        <Link prefetch={false} href="/coaching" onClick={() => posthog.capture('home_vic_full_chat_clicked', { messages: lines.length })} className="shrink-0 text-sm font-medium text-brand underline underline-offset-4">Full chat</Link>
      </div>
      {(lines.length > 0 || waiting) && (
        <div ref={log} role="log" aria-label="Your chat with Vic" className="max-h-80 space-y-3 overflow-y-auto">
          {lines.map((l, i) => (
            <p key={i} className={cn('w-fit max-w-[85%] rounded-2xl px-4 py-2.5 text-base whitespace-pre-line', l.from === 'member' ? 'ml-auto bg-navy text-white' : 'bg-muted text-ink')}>
              <span className="sr-only">{l.from === 'member' ? 'You: ' : 'Vic: '}</span>{l.text}
            </p>
          ))}
          {waiting && <p className="w-fit rounded-2xl bg-muted px-4 py-2.5 text-base text-muted-foreground">Vic is thinking…</p>}
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); void send(text, false) }} className="flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={COACH_MESSAGE_MAX_LENGTH}
          aria-label="Your message to Vic"
          placeholder="Type a message"
          autoComplete="off"
          className="h-12 min-w-0 flex-1 rounded-full border border-input bg-white px-5 text-base text-ink outline-none focus-visible:border-brand focus-visible:ring-3 focus-visible:ring-brand/20"
        />
        <button type="submit" disabled={waiting} className="h-12 shrink-0 rounded-full border border-ink bg-white px-6 text-base font-semibold text-ink hover:bg-muted disabled:cursor-wait disabled:opacity-60">Ask</button>
      </form>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {lines.length === 0 && !waiting && (
        <ul className="flex flex-wrap gap-2">
          {suggestions.map((s) => (
            <li key={s}>
              <button type="button" onClick={() => void send(s, true)} className="min-h-9 rounded-full bg-muted px-4 py-1.5 text-left text-sm text-ink hover:bg-muted/70">{s}</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
