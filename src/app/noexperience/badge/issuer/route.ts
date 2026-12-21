import { NextResponse } from 'next/server'
import { NEN_BASE_URL, NEN_ISSUER_NAME } from '@/lib/crucible/proof'

// Open Badges 2.0 issuer profile for noexperienceneeded.ai badges.
export const dynamic = 'force-static'

export function GET() {
  return NextResponse.json(
    {
      '@context': 'https://w3id.org/openbadges/v2',
      type: 'Issuer',
      id: `${NEN_BASE_URL}/badge/issuer`,
      name: NEN_ISSUER_NAME,
      url: NEN_BASE_URL,
      email: 'support@launchyournextchapter.com',
      description: 'A free work-sample challenge for new graduates: judge AI output, write prompts, read data, with AI allowed.',
    },
    { headers: { 'Content-Type': 'application/ld+json' } }
  )
}
