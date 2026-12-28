'use client'

import { useEffect } from 'react'
import { posthog } from '@/lib/posthog/client'
import { markFlaggedSeenAction } from './actions'

/** Marks the Dossier Seen once the page is open in a browser (scanners that only fetch the link run no script). */
export function SeenBeacon({ slug, id, sig, first }: { slug: string; id: string; sig: string; first: boolean }) {
  useEffect(() => {
    posthog.capture('flagged_dossier_opened', { slug, flagId: id, first })
    if (first) void markFlaggedSeenAction(slug, id, sig).catch(() => false)
  }, [slug, id, sig, first])
  return null
}
