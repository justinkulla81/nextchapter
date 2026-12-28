'use client'

// Preview of one rapid response's onboarding page for staff (Talent Hub › Layoff seats › an offer), with sample data and no
// database: fictional people, example.com addresses. Open http://localhost:3000/dev-preview/rapid-onboarding

import { useMemo } from 'react'
import { RapidOnboardingView } from '@/components/higher-ed/RapidOnboarding'
import { applyRosterFacts, parseRosterList } from '@/lib/workforce/bulk-invite'
import type { ProgressPerson } from '@/lib/workforce/rapid-onboarding-shared'

const NOW = new Date('2026-12-21T15:00:00Z')
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000)
const NAMES = ['Avery Brooks', 'Jordan Lee', 'Sam Ortiz', 'Riley Chen', 'Morgan Patel', 'Casey Nguyen', 'Taylor Reed', 'Drew Alvarez', 'Jamie Foster', 'Quinn Harper', 'Rowan Ellis', 'Skyler Grant', 'Parker Hayes', 'Reese Morgan']
const TITLES = ['Account manager', 'Financial analyst', 'HR generalist', 'Project coordinator', 'Data analyst', null, 'Buyer', 'Operations manager']

const PEOPLE: ProgressPerson[] = NAMES.map((name, i) => {
  const stage = i % 7
  const invitedAt = daysAgo(9 - (i % 4))
  const signedUp = stage >= 2
  const sharesSearch = signedUp && i % 5 !== 0
  return {
    memberId: `m${i}`,
    name,
    email: `${name.toLowerCase().replace(' ', '.')}@example.com`,
    title: TITLES[i % TITLES.length],
    invitedAt,
    openedAt: stage >= 1 ? daysAgo(6) : null,
    lastEmailAt: i % 3 === 0 ? daysAgo(2) : invitedAt,
    signedUp,
    sharesSearch,
    resume: sharesSearch && stage >= 3,
    plan: sharesSearch && stage >= 4,
    applied: sharesSearch && stage >= 5,
    hired: signedUp && stage >= 6,
    suppressed: i === 13,
  }
})

const wait = () => new Promise((r) => setTimeout(r, 500))
const FACTS = { suppressed: new Set(['pat.kim@example.com']), invited: new Set(['jordan.lee@example.com']), joined: new Set(['sam.ortiz@example.com']), room: 120 }

export default function RapidOnboardingPreview() {
  const actions = useMemo(
    () => ({
      check: async (text: string) => (await wait(), { rows: applyRosterFacts(parseRosterList(text), FACTS) }),
      invite: async (text: string) => {
        await wait()
        const n = applyRosterFacts(parseRosterList(text), FACTS).filter((r) => r.status === 'ok').length
        return { ok: true, message: `Sent ${n} invitations. Each person gets a personal link that starts their account with the layoff filled in.` }
      },
      remind: async (ids: string[] | null) => (await wait(), { ok: true, message: `Reminded ${ids ? ids.length : 6}.` }),
    }),
    [],
  )
  return (
    <main className="mx-auto max-w-5xl p-8">
      <RapidOnboardingView
        slug="one-louisville"
        summary={{ id: 'rr-sample', title: 'Free career support for Northwind Logistics employees', employer: 'Northwind Logistics', seats: 250, signedUpCount: 9, isActive: true, signUpUrl: '#' }}
        people={PEOPLE}
        canEdit
        backHref="#"
        actions={actions}
        retraining={{ offered: 7, started: 4 }}
        now={NOW}
      />
    </main>
  )
}
