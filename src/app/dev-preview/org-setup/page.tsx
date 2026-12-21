'use client'

// Preview of the workforce organization's first-login setup (Admin › Overview), with sample data and no database.
// Open http://localhost:3000/dev-preview/org-setup?step=markets (or team, partners, members).

import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { SetupSequence } from '@/components/higher-ed/SetupSequence'
import { currentSetupStep, isSetupStepKey, setupSteps } from '@/lib/workforce/setup-sequence'

const CHOICES = [
  { cbsa: '31140', name: 'Louisville/Jefferson County, KY-IN' },
  { cbsa: '30460', name: 'Lexington-Fayette, KY' },
  { cbsa: '14540', name: 'Bowling Green, KY' },
  { cbsa: '34980', name: 'Nashville-Davidson--Murfreesboro--Franklin, TN' },
  { cbsa: '19100', name: 'Dallas-Fort Worth-Arlington, TX' },
  { cbsa: '16980', name: 'Chicago-Naperville-Elgin, IL-IN' },
  { cbsa: '17140', name: 'Cincinnati, OH-KY-IN' },
]
const NUMBERS = { '34980': { name: 'Nashville, TN', costOfLiving: 101.9, unemployment: 3.1 }, '19100': { name: 'Dallas, TX', costOfLiving: 103.4, unemployment: 4.0 }, '16980': { name: 'Chicago, IL', costOfLiving: 105.2, unemployment: 4.6 } } as Record<string, { name: string; costOfLiving: number; unemployment: number }>
const wait = () => new Promise((r) => setTimeout(r, 600))

function Preview() {
  const sp = useSearchParams()
  const tracked = sp.get('tracked') ? ['34980', '19100'] : []
  const steps = setupSteps({ region: { label: 'Louisville, KY', radiusMiles: 40 }, trackedMarkets: tracked, branded: false, otherStaff: 0, staffRoles: true, partnersInvited: 0, partnersJoined: 0, memberCompanies: 0 })
  const step = sp.get('step')
  const initial = isSetupStepKey(step) ? step : currentSetupStep(steps, [])!
  return (
    <main className="mx-auto max-w-4xl p-8">
      <SetupSequence
        slug="one-louisville"
        orgName="One Louisville"
        steps={steps}
        initial={initial}
        staffRoles
        hrefs={{ region: '#', branding: '#', plan: '#' }}
        markets={{ choices: CHOICES, suggested: ['30460', '14540'], tracked: tracked.map((c) => ({ cbsa: c, ...NUMBERS[c], period: '2026-10' })), trackerUrl: '/demo/louisville-talent?markets=' }}
        actions={{
          skip: async () => (await wait(), { ok: true }),
          saveMarkets: async (cbsas) => (await wait(), { ok: true, markets: cbsas.map((c) => ({ cbsa: c, ...(NUMBERS[c] ?? { name: c, costOfLiving: 92.4, unemployment: 4.2 }), period: '2026-10' })) }),
          staff: async () => (await wait(), { ok: true, message: 'Sent 2 invites. Each person gets a sign-in link by email.' }),
          partners: async () => (await wait(), { ok: true, message: 'Emailed 1 organization. 1 link to copy below.', links: [{ org: 'Greater Lexington Chamber', url: 'https://workforce.launchyournextchapter.com/i/one-louisville/partner/abc' }] }),
          companies: async () => (await wait(), { ok: true, message: 'Added 980 companies.' }),
        }}
      />
    </main>
  )
}

export default function Page() {
  return (
    <Suspense>
      <Preview />
    </Suspense>
  )
}
