// Rendered mockups for the DESIGN variant's QA activity — the one place in
// Crucible where the defect is only catchable by looking at a rendered UI,
// not reading text. Built as real styled JSX (colors/layout/repeated
// elements actually rendered), not an image — there's no asset/upload
// pipeline anywhere else in Crucible, and a hand-authored mockup keeps the
// defect exactly reproducible and accessible-tree-inspectable rather than
// baked into a bitmap.
import type { CrucibleDesignMockupId } from '@/lib/crucible/variants'

function EasyMockup() {
  return (
    <div className="mx-auto max-w-xs rounded-2xl border border-white/10 bg-[#F5F3EE] p-5 font-[family-name:var(--font-archivo)] text-[#0D0A14]">
      <p className="text-xs font-medium text-[#0D0A14]/50">Stubs</p>
      <h2 className="mt-3 text-lg font-semibold">Confirm your invite</h2>
      <p className="mt-2 text-sm text-[#0D0A14]/70">
        You&apos;ve been invited to join the Riverside Amphitheater crew team. Confirm to get shift alerts.
      </p>
      {/* The real defect: near-white text on a near-white button — passes a
          glance, fails the moment anyone actually has to read it. */}
      <button
        type="button"
        className="mt-5 w-full rounded-full bg-[#F0EDE4] py-3 text-sm font-semibold text-[#EDEAE0]"
      >
        Confirm invite
      </button>
      <p className="mt-3 text-center text-xs text-[#0D0A14]/40">Not you? Ignore this invite.</p>
    </div>
  )
}

function MediumMockup() {
  return (
    <div className="mx-auto max-w-xs rounded-2xl border border-white/10 bg-[#F5F3EE] p-4 font-[family-name:var(--font-archivo)] text-[#0D0A14]">
      <p className="text-xs font-medium text-[#0D0A14]/50">Stubs Checkout</p>
      <h2 className="mt-2 text-base font-semibold">MIDNIGHT DROP — General Admission</h2>
      <div className="relative mt-4 rounded-lg border border-[#0D0A14]/10 bg-white p-3">
        {/* The real defect: an urgency badge absolutely positioned right on
            top of the actual price at this width — not a styling opinion,
            the number underneath is genuinely unreadable. */}
        <span className="absolute -top-2 right-3 rounded-full bg-[#FF2E9A] px-2 py-1 text-[10px] font-bold text-white shadow">
          Only 2 left!
        </span>
        <p className="text-xs text-[#0D0A14]/60">2 tickets</p>
        <p className="mt-1 text-xl font-bold">$148.00</p>
      </div>
      <button type="button" className="mt-4 w-full rounded-full bg-[#0D0A14] py-3 text-sm font-semibold text-white">
        Pay now
      </button>
    </div>
  )
}

function Avatar({ initials, tone }: { initials: string; tone: string }) {
  return (
    <div
      className="flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
      style={{ backgroundColor: tone }}
    >
      {initials}
    </div>
  )
}

function HardMockup() {
  const testimonials = [
    { name: 'Jordan M.', quote: 'Bought my tickets in two minutes flat. Zero issues.' },
    { name: 'Priya S.', quote: "Best ticketing experience I've had, and I've tried them all." },
    { name: 'Marcus T.', quote: 'Fast checkout, real seats, no surprises at the door.' },
  ]
  return (
    <div className="mx-auto max-w-sm rounded-2xl border border-white/10 bg-[#F5F3EE] p-4 font-[family-name:var(--font-archivo)] text-[#0D0A14]">
      <p className="text-xs font-medium text-[#0D0A14]/50">Trust &amp; Safety</p>
      <h2 className="mt-2 text-base font-semibold">Verified Buyers</h2>
      <div className="mt-3 space-y-3">
        {testimonials.map((t) => (
          <div key={t.name} className="flex items-start gap-3 rounded-lg border border-[#0D0A14]/10 bg-white p-3">
            {/* The real defect: identical color + identical initials on all
                three "different" reviewers — only catchable by comparing
                the rendered avatars against each other. */}
            <Avatar initials="JM" tone="#2F4B8F" />
            <div>
              <p className="text-sm font-semibold">{t.name} · Verified Buyer</p>
              <p className="mt-0.5 text-xs text-[#0D0A14]/70">&ldquo;{t.quote}&rdquo;</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

const CARD =
  'mx-auto max-w-xs rounded-2xl border border-white/10 bg-[#F5F3EE] p-4 font-[family-name:var(--font-archivo)] text-[#0D0A14]'

function Field({ label, value, error }: { label: string; value: string; error?: boolean }) {
  return (
    <div className="mt-3">
      <p className="text-xs font-medium text-[#0D0A14]/70">{label}</p>
      <div
        className={`mt-1 rounded-lg border bg-white px-3 py-2 text-sm ${
          error ? 'border-2 border-[#D92D20]' : 'border-[#0D0A14]/15'
        }`}
      >
        {value}
      </div>
    </div>
  )
}

function SummaryRow({ label, amount, bold }: { label: string; amount: string; bold?: boolean }) {
  return (
    <div className={`mt-2 flex justify-between text-sm ${bold ? 'font-bold' : 'text-[#0D0A14]/80'}`}>
      <span>{label}</span>
      <span>{amount}</span>
    </div>
  )
}

// design_easy_2: profile settings. The real defect: the big filled main
// button is "Delete account"; "Save changes" is a small grey link under it.
// Herring: all-caps section labels.
function Easy2Mockup() {
  return (
    <div className={CARD}>
      <button type="button" className="text-xs font-medium text-[#0D0A14]/60">
        &larr; Back
      </button>
      <h2 className="mt-2 text-lg font-semibold">Your profile</h2>
      <p className="mt-4 text-[10px] font-semibold uppercase tracking-wider text-[#0D0A14]/50">Profile</p>
      <Field label="Name" value="Sam Rivera" />
      <Field label="Email" value="sam.rivera@example.com" />
      <p className="mt-5 text-[10px] font-semibold uppercase tracking-wider text-[#0D0A14]/50">Notifications</p>
      <div className="mt-2 flex items-center justify-between rounded-lg border border-[#0D0A14]/15 bg-white px-3 py-2 text-sm">
        <span>Shift alerts by text</span>
        <span className="flex h-5 w-9 items-center justify-end rounded-full bg-[#0D0A14] px-0.5">
          <span className="size-4 rounded-full bg-white" />
        </span>
      </div>
      <button type="button" className="mt-6 w-full rounded-full bg-[#0D0A14] py-3 text-sm font-semibold text-white">
        Delete account
      </button>
      <button type="button" className="mt-2 w-full text-center text-xs text-[#0D0A14]/50 underline">
        Save changes
      </button>
    </div>
  )
}

// design_easy_3: sign-up form. The real defect: the password-length error
// sits under the email field, which is outlined red, while the 4-character
// password has no mark. Herring: a bright blue Terms link off-palette.
function Easy3Mockup() {
  return (
    <div className={CARD}>
      <p className="text-xs font-medium text-[#0D0A14]/50">Stubs</p>
      <h2 className="mt-2 text-lg font-semibold">Create your account</h2>
      <Field label="Email" value="dana.okafor@example.com" error />
      <p className="mt-1 text-xs font-medium text-[#D92D20]">Password must be at least 8 characters</p>
      <div className="mt-3">
        <p className="text-xs font-medium text-[#0D0A14]/70">Password</p>
        <div className="mt-1 flex items-center justify-between rounded-lg border border-[#0D0A14]/15 bg-white px-3 py-2 text-sm">
          <span>&bull;&bull;&bull;&bull;</span>
          <button type="button" className="text-xs font-medium text-[#0D0A14]/60">
            Show
          </button>
        </div>
      </div>
      <button type="button" className="mt-5 w-full rounded-full bg-[#0D0A14] py-3 text-sm font-semibold text-white">
        Create account
      </button>
      <p className="mt-3 text-center text-xs text-[#0D0A14]/60">
        By continuing you agree to the <span className="font-semibold text-[#1E7BFF] underline">Terms</span>
      </p>
    </div>
  )
}

// design_medium_2: checkout. The real defect: ticket protection is already
// ticked and its $12.00 is in the total, though the brief says it is
// opt-in. Herring: long, wordy fine print under the add-on.
function Medium2Mockup() {
  return (
    <div className={CARD}>
      <p className="text-xs font-medium text-[#0D0A14]/50">Stubs Checkout</p>
      <h2 className="mt-2 text-base font-semibold">Harbor Lights</h2>
      <p className="text-xs text-[#0D0A14]/60">Sat, Mar 14 · Pier 9 Pavilion</p>
      <div className="mt-3 rounded-lg border border-[#0D0A14]/10 bg-white p-3">
        <SummaryRow label="2 × General admission" amount="$84.00" />
        <SummaryRow label="Service fees" amount="$9.00" />
        <div className="mt-3 flex items-start gap-2">
          <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded bg-[#0D0A14] text-[10px] font-bold text-white">
            &#10003;
          </span>
          <div className="flex-1">
            <div className="flex justify-between text-sm text-[#0D0A14]/80">
              <span>Add ticket protection</span>
              <span>$12.00</span>
            </div>
            <p className="mt-1 text-[10px] leading-snug text-[#0D0A14]/50">
              Covers illness, travel delays, severe weather, transit strikes and more. Terms, conditions, limits and
              exclusions apply. See the full protection policy for details before you buy.
            </p>
          </div>
        </div>
        <div className="mt-3 border-t border-[#0D0A14]/10 pt-1">
          <SummaryRow label="Total" amount="$105.00" bold />
        </div>
      </div>
      <button type="button" className="mt-4 w-full rounded-full bg-[#0D0A14] py-3 text-sm font-semibold text-white">
        Pay $105.00
      </button>
    </div>
  )
}

// design_medium_3: group order. The real defect: the service fee is shown
// once ($3.50) although the brief says it is charged per ticket, so the
// total should be $154.00, not $143.50. Herring: dated dashed divider.
function Medium3Mockup() {
  return (
    <div className={CARD}>
      <p className="text-xs font-medium text-[#0D0A14]/50">Stubs Checkout</p>
      <h2 className="mt-2 text-base font-semibold">Harbor Lights</h2>
      <p className="text-xs text-[#0D0A14]/60">Fri, Apr 3 · General admission · $35 each</p>
      <div className="mt-3 flex items-center justify-between rounded-lg border border-[#0D0A14]/10 bg-white p-3 text-sm">
        <span>Tickets</span>
        <span className="flex items-center gap-3">
          <button type="button" aria-label="Remove a ticket" className="flex size-8 items-center justify-center rounded-full border border-[#0D0A14]/20">
            &minus;
          </button>
          <span className="font-semibold">4</span>
          <button type="button" aria-label="Add a ticket" className="flex size-8 items-center justify-center rounded-full border border-[#0D0A14]/20">
            +
          </button>
        </span>
      </div>
      <div className="mt-3 rounded-lg border border-[#0D0A14]/10 bg-white p-3">
        <SummaryRow label="Tickets (4)" amount="$140.00" />
        <SummaryRow label="Service fee" amount="$3.50" />
        <div className="mt-3 border-t-2 border-dashed border-[#0D0A14]/25 pt-1">
          <SummaryRow label="Total" amount="$143.50" bold />
        </div>
      </div>
      <button type="button" className="mt-4 w-full rounded-full bg-[#0D0A14] py-3 text-sm font-semibold text-white">
        Pay $143.50
      </button>
    </div>
  )
}

// design_hard_2: ticket type picker. The real defect: Early bird ($45) is
// the selected option, but the summary and button charge $60.00, the
// Standard price. Herring: a loud pink "Ends tonight" badge.
function Hard2Mockup() {
  return (
    <div className={CARD}>
      <p className="text-xs font-medium text-[#0D0A14]/50">Solstice Festival</p>
      <h2 className="mt-2 text-base font-semibold">Choose a ticket</h2>
      <div className="mt-3 space-y-2">
        <div className="flex items-center gap-3 rounded-lg border-2 border-[#0D0A14] bg-white p-3">
          <span className="flex size-4 items-center justify-center rounded-full border-2 border-[#0D0A14]">
            <span className="size-2 rounded-full bg-[#0D0A14]" />
          </span>
          <div className="flex-1">
            <p className="text-sm font-semibold">Early bird</p>
            <p className="text-xs text-[#0D0A14]/60">Full weekend · $45</p>
          </div>
          <span className="rounded-full bg-[#FF2E9A] px-2 py-1 text-[10px] font-bold text-white">Ends tonight</span>
        </div>
        <div className="flex items-center gap-3 rounded-lg border border-[#0D0A14]/15 bg-white p-3">
          <span className="size-4 rounded-full border-2 border-[#0D0A14]/30" />
          <div className="flex-1">
            <p className="text-sm font-semibold">Standard</p>
            <p className="text-xs text-[#0D0A14]/60">Full weekend · $60</p>
          </div>
        </div>
      </div>
      <div className="mt-4 rounded-lg border border-[#0D0A14]/10 bg-white p-3">
        <SummaryRow label="1 ticket" amount="" />
        <SummaryRow label="Subtotal" amount="$60.00" bold />
      </div>
      <button type="button" className="mt-4 w-full rounded-full bg-[#0D0A14] py-3 text-sm font-semibold text-white">
        Continue · $60.00
      </button>
    </div>
  )
}

// design_hard_3: wallet bulk actions. The real defect: "Release 3 tickets"
// (permanent, per the brief) is the filled main button, and "Send to a
// friend" (the job this screen was built for) is the outline one.
// Herring: a bright pink "3 selected" counter pill.
function Hard3Mockup() {
  const seats = ['Sec 104 · Row F · Seat 11', 'Sec 104 · Row F · Seat 12', 'Sec 104 · Row F · Seat 13']
  return (
    <div className={CARD}>
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">My tickets</h2>
        <span className="rounded-full bg-[#FF2E9A] px-2 py-1 text-[10px] font-bold text-white">3 selected</span>
      </div>
      <p className="text-xs text-[#0D0A14]/60">Riverside Amphitheater · Sat, May 9</p>
      <div className="mt-3 space-y-2">
        {seats.map((seat) => (
          <div key={seat} className="flex items-center gap-3 rounded-lg border border-[#0D0A14]/10 bg-white p-3 text-sm">
            <span className="flex size-4 items-center justify-center rounded bg-[#0D0A14] text-[10px] font-bold text-white">
              &#10003;
            </span>
            <span>{seat}</span>
          </div>
        ))}
      </div>
      <button type="button" className="mt-4 w-full rounded-full bg-[#0D0A14] py-3 text-sm font-semibold text-white">
        Release 3 tickets
      </button>
      <button
        type="button"
        className="mt-2 w-full rounded-full border border-[#0D0A14]/30 py-3 text-sm font-semibold text-[#0D0A14]"
      >
        Send to a friend
      </button>
      <p className="mt-3 text-center text-xs text-[#0D0A14]/50">Released seats go back on sale right away.</p>
    </div>
  )
}

export function CrucibleDesignMockup({ id }: { id: CrucibleDesignMockupId }) {
  switch (id) {
    case 'design_easy':
      return <EasyMockup />
    case 'design_medium':
      return <MediumMockup />
    case 'design_easy_2':
      return <Easy2Mockup />
    case 'design_easy_3':
      return <Easy3Mockup />
    case 'design_medium_2':
      return <Medium2Mockup />
    case 'design_medium_3':
      return <Medium3Mockup />
    case 'design_hard_2':
      return <Hard2Mockup />
    case 'design_hard_3':
      return <Hard3Mockup />
    default:
      return <HardMockup />
  }
}
