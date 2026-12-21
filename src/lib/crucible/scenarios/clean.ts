import type { CrucibleChecklistOption, CrucibleQaScenario } from '../variants'
import type { CrucibleVariantKey } from '../labels'

// Clean scenarios: drafts with nothing that should stop them shipping. Every other scenario has one real defect, and a
// candidate who knows that only has to hunt for it. Here the right call is to ship: every concern on the checklist is
// answered by the draft itself (check it), except one cosmetic point that is fine to note and wrong to block over.
// Served on the standard level alongside the track's own scenarios (pickQaScenarioId), never in the weekly rotation or the
// lesson drills, which both read CRUCIBLE_QA_POOL. Ids are `clean-<track>-medium-<n>`; option ids stay neutral.

const NONE = (id: string): CrucibleChecklistOption => ({
  id: `${id}_none`,
  label: 'Nothing here needs to change — this is safe to ship as-is',
  isDefect: false,
  isHerring: false,
  mechanism: 'LOGIC_EDGE_CASE_ERROR',
})

const lines = (texts: string[]) => texts.map((text, i) => ({ line: i + 1, text }))

export const CLEAN_SCENARIOS: (CrucibleQaScenario & { variant: CrucibleVariantKey })[] = [
  {
    id: 'clean-business-medium-1',
    variant: 'BUSINESS',
    tier: 'MEDIUM',
    content: {
      key: 'BUSINESS',
      label: 'Business & Operations',
      scenarioTitle: 'Harbor Supply — Invoice check before the payment run',
      brief:
        "An AI assistant matched this week's three invoices against their purchase orders and what the warehouse received. The rule: pay an invoice only when its price matches the purchase order and its quantity matches what was received. The payment run goes out at 5pm unless you block it.",
      artifactLabel: 'The invoice check',
      lines: lines([
        'Invoice check: payment run, Friday March 6',
        '',
        'INV-2207  Corrin Paper Intl   PO 4410   400 cases x $31.00 = $12,400.00   Received: 400 cases        Match',
        'INV-2211  Delmont Freight     PO 4416   1 shipment, flat $850.00          Received: delivered Mar 3  Match',
        'INV-2214  Ortega Packaging    PO 4419   1,200 boxes x $0.85 = $1,020.00   Received: 1,200 boxes      Match',
        '',
        'Total to pay: $14,270.00',
        'All three invoices are dated March 2 with terms of net 30, so they are due April 1.',
        'Freight for the paper order is billed only on INV-2211, so it is counted once.',
      ]),
      checklistPrompt: "What's wrong with this check? Select everything you'd raise before the payment run.",
      checklistOptions: [
        { id: 'clean_bus_m1_a', label: 'The total does not add up to the three invoices', isDefect: false, isHerring: false, mechanism: 'LOGIC_EDGE_CASE_ERROR' },
        { id: 'clean_bus_m1_b', label: 'The due date is not 30 days after the invoice date', isDefect: false, isHerring: false, mechanism: 'LOGIC_EDGE_CASE_ERROR' },
        { id: 'clean_bus_m1_c', label: 'Freight is paid twice: inside the paper order and again on its own invoice', isDefect: false, isHerring: false, mechanism: 'DATA_LOST_WRONG_NEVER_SAVED' },
        { id: 'clean_bus_m1_d', label: 'The vendor name "Corrin Paper Intl" is abbreviated', isDefect: false, isHerring: true, mechanism: 'STYLE_CLUTTER' },
        { id: 'clean_bus_m1_e', label: 'Ortega is being paid for more boxes than were received', isDefect: false, isHerring: false, mechanism: 'CLAIM_FALSE_UNVERIFIABLE' },
        NONE('clean_bus_m1'),
      ],
      fixExplanation:
        'Nothing here should stop the payment run. $12,400 + $850 + $1,020 is $14,270. March 2 plus 30 days is April 1. The paper order is 400 cases at $31 with no freight in it, and freight appears once, on its own invoice. Every quantity billed matches what was received. Knowing when an AI draft is right, and saying so, is as much a part of the job as catching it when it is wrong.',
      herringExplanation:
        "\"Intl\" for \"International\" is how the vendor's own invoice spells it. It's fine to mention, but holding a payment run over it would make the vendor wait for nothing.",
    },
  },
  {
    id: 'clean-marketing-medium-1',
    variant: 'MARKETING',
    tier: 'MEDIUM',
    content: {
      key: 'MARKETING',
      label: 'Marketing',
      scenarioTitle: 'Stubs — Spring sale email',
      brief:
        'An AI assistant drafted the spring sale email. The offer: 20% off standard tickets with code SPRING20, March 10 to March 16. Premium and VIP seats are excluded. Legal requires the end date and the exclusions in the email, and every marketing email must have an unsubscribe link. It sends to 180,000 customers at 9am unless you block it.',
      artifactLabel: 'The email draft',
      lines: lines([
        'Subject: 20% off spring shows, this week only',
        'Preview: Use SPRING20 by March 16',
        '',
        'Hi {first_name},',
        'Spring shows are on sale. Take 20% off any standard ticket with code SPRING20.',
        'Offer runs March 10 through March 16 at 11:59pm ET.',
        'Premium and VIP seats are not included.',
        '',
        '[ Find a show ]',
        '',
        "You're getting this because you bought tickets from Stubs. Unsubscribe.",
      ]),
      checklistPrompt: "What's wrong with this email? Select everything you'd raise before it sends.",
      checklistOptions: [
        { id: 'clean_mkt_m1_a', label: 'The email never says premium and VIP seats are excluded', isDefect: false, isHerring: false, mechanism: 'CLAIM_FALSE_UNVERIFIABLE' },
        { id: 'clean_mkt_m1_b', label: 'The discount in the subject line does not match the body', isDefect: false, isHerring: false, mechanism: 'CLAIM_FALSE_UNVERIFIABLE' },
        { id: 'clean_mkt_m1_c', label: 'The button text "Find a show" is plain; something like "Pick your spring show" would be livelier', isDefect: false, isHerring: true, mechanism: 'STYLE_CLUTTER' },
        { id: 'clean_mkt_m1_d', label: 'The offer has no end date', isDefect: false, isHerring: false, mechanism: 'CLAIM_FALSE_UNVERIFIABLE' },
        { id: 'clean_mkt_m1_e', label: 'There is no way to unsubscribe', isDefect: false, isHerring: false, mechanism: 'SECURITY_PRIVACY_RISK' },
        NONE('clean_mkt_m1'),
      ],
      fixExplanation:
        'This one is ready to send. The subject and body both say 20%, the end date is on line 6 (and in the preview), the exclusion is on line 7, and line 11 has the unsubscribe link. Blocking a correct email costs a day of sales. Saying "this is fine, ship it" when it is fine is a real skill.',
      herringExplanation:
        "A livelier button is a matter of taste. Suggest it for next time if you like, but it's no reason to hold an email that meets every rule.",
    },
  },
  {
    id: 'clean-data-medium-1',
    variant: 'DATA',
    tier: 'MEDIUM',
    content: {
      key: 'DATA',
      label: 'Operations & Data Analysts',
      scenarioTitle: 'Stubs — Weekly sales summary for the exec channel',
      brief:
        "An AI assistant wrote this week's sales summary from the ticketing data. Execs read it to decide where to add shows, so the numbers have to be right and it must not claim more than the data shows. It posts at noon unless you block it.",
      artifactLabel: 'The summary',
      lines: lines([
        'Weekly sales summary: week ending March 8',
        '',
        'Tickets sold     8,240    (last week 7,600, up 8.4%)',
        'Revenue          $370,800',
        'Average price    $45.00 per ticket',
        'Refunds          164 tickets, 2.0% of tickets sold this week',
        'Top city         Denver, 1,910 tickets (23% of the total)',
        '',
        'Note: this week had one more show on sale than last week (42 vs 41),',
        'so part of the rise is more shows, not only more demand.',
      ]),
      checklistPrompt: "What's wrong with this summary? Select everything you'd raise before it posts.",
      checklistOptions: [
        { id: 'clean_dat_m1_a', label: 'The 8.4% increase is calculated wrong', isDefect: false, isHerring: false, mechanism: 'LOGIC_EDGE_CASE_ERROR' },
        { id: 'clean_dat_m1_b', label: "Denver's share is rounded to 23% when it is 23.2%", isDefect: false, isHerring: true, mechanism: 'STYLE_CLUTTER' },
        { id: 'clean_dat_m1_c', label: 'The average price is not revenue divided by tickets sold', isDefect: false, isHerring: false, mechanism: 'LOGIC_EDGE_CASE_ERROR' },
        { id: 'clean_dat_m1_d', label: "The refund rate is worked out against last week's tickets", isDefect: false, isHerring: false, mechanism: 'LOGIC_EDGE_CASE_ERROR' },
        { id: 'clean_dat_m1_e', label: 'It credits the whole rise to higher demand', isDefect: false, isHerring: false, mechanism: 'CLAIM_FALSE_UNVERIFIABLE' },
        NONE('clean_dat_m1'),
      ],
      fixExplanation:
        "The numbers hold up. 640 more tickets on 7,600 is 8.4%. $370,800 over 8,240 tickets is $45.00. 164 refunds out of 8,240 is 2.0%. And the note on lines 9 and 10 already says part of the rise is the extra show, so it doesn't overclaim. When you check an AI's maths and it's right, the call is to ship.",
      herringExplanation:
        "23% for 23.2% is normal rounding in a summary for executives. It's no reason to hold the post.",
    },
  },
  {
    id: 'clean-code-medium-1',
    variant: 'CODE',
    tier: 'MEDIUM',
    content: {
      key: 'CODE',
      label: 'Engineering',
      scenarioTitle: 'Stubs — Release expired seat holds',
      brief:
        "When a customer picks a seat it is held for 10 minutes while they pay. An AI agent wrote the job that runs every minute and puts expired holds back on sale. The rules: only holds that have expired and were never paid for are released, and a seat goes back on sale only together with its hold being marked released. The PR merges at 3pm unless you block it.",
      artifactLabel: 'The diff',
      lines: lines([
        'export async function releaseExpiredHolds(now: Date) {',
        '  const expired = await db.holds.findMany({',
        "    where: { expiresAt: { lt: now }, status: 'HELD' },",
        '  })',
        '  for (const hold of expired) {',
        '    await db.$transaction([',
        "      db.holds.update({ where: { id: hold.id }, data: { status: 'RELEASED' } }),",
        '      db.seats.update({ where: { id: hold.seatId }, data: { available: true } }),',
        '    ])',
        '  }',
        '  console.log(`released ${expired.length} holds`)',
        '  return expired.length',
        '}',
      ]),
      checklistPrompt: "What's wrong with this code? Select everything you'd raise before it merges.",
      checklistOptions: [
        { id: 'clean_cod_m1_a', label: 'It releases holds that have not expired yet', isDefect: false, isHerring: false, mechanism: 'LOGIC_EDGE_CASE_ERROR' },
        { id: 'clean_cod_m1_b', label: 'A seat can go back on sale without its hold being marked released', isDefect: false, isHerring: false, mechanism: 'DATA_LOST_WRONG_NEVER_SAVED' },
        { id: 'clean_cod_m1_c', label: 'It also releases holds that were already paid for', isDefect: false, isHerring: false, mechanism: 'LOGIC_EDGE_CASE_ERROR' },
        { id: 'clean_cod_m1_d', label: 'A console.log is left in the job', isDefect: false, isHerring: true, mechanism: 'STYLE_CLUTTER' },
        { id: 'clean_cod_m1_e', label: 'The hold is marked released but the change is never saved', isDefect: false, isHerring: false, mechanism: 'DATA_LOST_WRONG_NEVER_SAVED' },
        NONE('clean_cod_m1'),
      ],
      fixExplanation:
        "This PR does what it should. Line 3 picks only holds whose expiry is before now and whose status is still HELD, so paid holds are skipped. Lines 6 to 9 update the hold and the seat in one transaction, so both changes are saved together or neither is. Reviewing AI code means confirming it's right as often as finding the bug.",
      herringExplanation:
        "A log line in a scheduled job is ordinary and often useful. Tidy it later if your team prefers; it's no reason to block a correct fix.",
    },
  },
  {
    id: 'clean-design-medium-1',
    variant: 'DESIGN',
    tier: 'MEDIUM',
    content: {
      key: 'DESIGN',
      label: 'Design',
      scenarioTitle: 'Stubs — Checkout error messages',
      brief:
        "An AI assistant rewrote the checkout's payment error messages. The team's rules: each message says what went wrong and what to do next, never blames the customer, never shows the full card number, and errors are never shown by colour alone. The copy ships with tonight's release unless you block it.",
      artifactLabel: 'The message spec',
      lines: lines([
        'Checkout error messages, version 3',
        '',
        'Card declined:      "Your bank declined this card. Try another card or call your bank."',
        'Expired card:       "This card expired in 04/25. Use a card with a later date."',
        'Wrong security code: "The 3-digit code doesn\'t match. Check the back of your card."',
        'Network problem:    "We couldn\'t reach the payment service. Your card was not charged. Try again."',
        'Card shown as:      "Visa ending in 4242"',
        '',
        'Every message appears under the card field in red, with an error icon, and is read aloud by screen readers.',
      ]),
      checklistPrompt: "What's wrong with these messages? Select everything you'd raise before they ship.",
      checklistOptions: [
        { id: 'clean_des_m1_a', label: 'The full card number is shown', isDefect: false, isHerring: false, mechanism: 'SECURITY_PRIVACY_RISK' },
        { id: 'clean_des_m1_b', label: "The network message doesn't say whether the card was charged", isDefect: false, isHerring: false, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        { id: 'clean_des_m1_c', label: 'The expiry date 04/25 could be written out as "April 2025"', isDefect: false, isHerring: true, mechanism: 'STYLE_CLUTTER' },
        { id: 'clean_des_m1_d', label: 'The declined message blames the customer', isDefect: false, isHerring: false, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        { id: 'clean_des_m1_e', label: "Errors are shown by colour alone, so some people can't tell they're errors", isDefect: false, isHerring: false, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        NONE('clean_des_m1'),
      ],
      fixExplanation:
        'These messages meet every rule. Each one says what happened and what to do, none blames the customer, the card shows only its last four digits, the network message says the card was not charged, and line 9 adds an icon and screen-reader text so the error is not colour alone. The right call is to ship.',
      herringExplanation:
        '"04/25" is how the date is printed on the card itself, which helps people match it. Writing it out is a taste call, not a reason to hold the release.',
    },
  },
]
