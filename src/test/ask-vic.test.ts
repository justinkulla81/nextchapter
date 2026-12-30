import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  user: { id: 'u1', is_anonymous: false } as { id: string; is_anonymous: boolean } | null,
  create: vi.fn(async (_: { data: { role: string; content: string } }) => ({})),
  reply: vi.fn(async () => 'One thing to do today.'),
  revalidate: vi.fn(),
  capture: vi.fn(),
}))
vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidatePath: m.revalidate }))
vi.mock('@/lib/prisma', () => ({ prisma: { coachMessage: { create: m.create } } }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: m.user } }) } }) }))
vi.mock('@/lib/profile', () => ({ getOrCreateCandidateProfile: async () => ({ id: 'c1', firstName: 'Maya' }) }))
vi.mock('@/lib/coach/get-conversation', () => ({ getOrCreateCoachConversation: async () => ({ id: 'v1' }) }))
vi.mock('@/lib/coach/generate-reply', () => ({ generateCoachReply: m.reply }))
vi.mock('@/lib/posthog/server', () => ({ captureServerEvent: m.capture }))

import { askVic, sendCoachMessage } from '@/app/dashboard/coach/actions'

beforeEach(() => {
  vi.clearAllMocks()
  m.user = { id: 'u1', is_anonymous: false }
})

describe('Ask Vic on Home', () => {
  it('saves the message, returns the reply and saves it, and never refreshes Home', async () => {
    expect(await askVic('  What now?  ')).toEqual({ reply: 'One thing to do today.' })
    expect(m.create.mock.calls.map(([a]) => [a.data.role, a.data.content])).toEqual([['user', 'What now?'], ['assistant', 'One thing to do today.']])
    expect(m.revalidate).not.toHaveBeenCalled()
    expect(m.capture).toHaveBeenCalledWith('c1', 'coach_message_sent', { hasReply: true, surface: 'home' })
  })
  it('spends nothing on an empty or oversized message, or on someone without an account', async () => {
    expect((await askVic('   ')).error).toBeTruthy()
    expect((await askVic('x'.repeat(2001))).error).toContain('2,000')
    m.user = { id: 'u1', is_anonymous: true }
    expect((await askVic('Hello')).error).toBeTruthy()
    m.user = null
    expect((await askVic('Hello')).error).toBeTruthy()
    expect(m.reply).not.toHaveBeenCalled()
    expect(m.create).not.toHaveBeenCalled()
  })
  it('says so in plain words when something breaks', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    m.create.mockRejectedValueOnce(new Error('db'))
    expect((await askVic('Hello')).error).toContain('try again')
    log.mockRestore()
  })
  it('the full chat still works and refreshes only its own page', async () => {
    const f = new FormData()
    f.set('content', 'Hi')
    expect(await sendCoachMessage(undefined, f)).toBeUndefined()
    expect(m.revalidate.mock.calls).toEqual([['/coaching']])
  })
  it('the prompt sends anyone in crisis to 988, and the button on Home is not orange', () => {
    expect(readFileSync('src/lib/coach/generate-reply.ts', 'utf8')).toContain('call or text 988')
    expect(readFileSync('src/components/candidate/AskVic.tsx', 'utf8')).not.toContain('bg-action')
  })
})
