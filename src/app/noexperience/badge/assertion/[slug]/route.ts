import { createHash } from 'node:crypto'
import { NextResponse } from 'next/server'
import { loadCrucibleProof } from '@/lib/crucible/proof-data'
import { NEN_BASE_URL, proofUrl } from '@/lib/crucible/proof'

// Open Badges 2.0 hosted assertion: anyone can verify a badge by fetching
// this URL. A page its owner took down, or a score under the bar, reads as
// revoked (410), per the hosted-verification rules.
export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const proof = await loadCrucibleProof(slug).catch(() => null)
  const id = `${NEN_BASE_URL}/badge/assertion/${slug}`
  if (!proof || !proof.earnedBadge || !proof.email) {
    const revocationReason = !proof ? 'Not published' : !proof.earnedBadge ? 'No badge earned' : 'No recipient on file'
    return NextResponse.json(
      { '@context': 'https://w3id.org/openbadges/v2', id, type: 'Assertion', revoked: true, revocationReason },
      { status: 410, headers: { 'Content-Type': 'application/ld+json' } }
    )
  }
  const salt = proof.slug
  const identity = 'sha256$' + createHash('sha256').update(proof.email.trim().toLowerCase() + salt).digest('hex')
  return NextResponse.json(
    {
      '@context': 'https://w3id.org/openbadges/v2',
      type: 'Assertion',
      id,
      recipient: { type: 'email', hashed: true, salt, identity },
      badge: `${NEN_BASE_URL}/badge/class/${proof.variant.toLowerCase()}`,
      issuedOn: proof.publishedAt.toISOString(),
      verification: { type: 'hosted' },
      evidence: [{ id: proofUrl(proof.slug), narrative: `Scored ${proof.score} (${proof.band}).` }],
      image: `${NEN_BASE_URL}/badge/image`,
    },
    { headers: { 'Content-Type': 'application/ld+json', 'Cache-Control': 'no-store' } }
  )
}
