import { addressVerdict } from '@/lib/mailing/address-check'

/** True when Hunter's last word on the address was anything but deliverable (risky, accept-all, unknown, invalid). Owner, 2026-11-24: kept, never emailed. */
export const isUnsendable = (status: string | null | undefined) => addressVerdict(status, false) === 'skip'

/** A small flag beside a contact's email when we do not email that address. Renders nothing for a deliverable or unchecked one. */
export function CrmEmailRiskFlag({ status }: { status: string | null | undefined }) {
  if (!isUnsendable(status)) return null
  const label = (status ?? '').toLowerCase() === 'risky' || (status ?? '').toLowerCase() === 'accept_all' ? 'risky' : (status ?? '').toLowerCase()
  return (
    <span
      title="Hunter could not confirm this inbox, so we don't email it: no list email and no outreach from here. Kept on record so their emails still match."
      className="ml-1 rounded-full bg-warning/10 px-1.5 py-0.5 text-[10px] font-medium text-warning"
    >
      {label}: not emailed
    </span>
  )
}

/** A small grey flag beside an address we took from a published RFP, grant, bid or workforce initiative (emailSource 'rfp-published'). */
export function CrmEmailSourceFlag({ source }: { source: string | null | undefined }) {
  if (source !== 'rfp-published') return null
  return (
    <span
      title="Taken from a published RFP, grant, bid or workforce initiative by the RFP tools, not given to us by the person. Search them with People, Found in: RFPs, grants and bids."
      className="ml-1 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
    >
      from an RFP listing
    </span>
  )
}
