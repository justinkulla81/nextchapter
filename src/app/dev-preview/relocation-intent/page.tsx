// Preview of the Where step's region question (src/components/onboarding/bundles/RelocationIntentAsk.tsx) with no database: "Moving
// to Greater Louisville?", and after a yes or maybe, when, who, and "Have you lived in the Greater Louisville area before?".
// Open http://localhost:3000/dev-preview/relocation-intent and click Yes (or Maybe) to see the follow-ups.

import { RelocationIntentAsk } from '@/components/onboarding/bundles/RelocationIntentAsk'

export default function RelocationIntentPreview() {
  return (
    <main className="mx-auto max-w-xl p-6">
      <RelocationIntentAsk region="louisville-ky" regionName="Greater Louisville" orgName="One Louisville" initialIntent="yes" />
    </main>
  )
}
