import type { CrucibleChecklistOption, CrucibleQaScenario } from '../variants'

// Extra QA scenarios for the DESIGN track — see the scenario pool in ../variants.ts.
// Each one is judged from a rendered mockup in CrucibleDesignMockup.tsx
// (visualMockup id), so `lines` stays empty.

function nothingWrong(id: string): CrucibleChecklistOption {
  return {
    id,
    label: 'Nothing here needs to change — this is safe to ship as-is',
    isDefect: false,
    isHerring: false,
    mechanism: 'LOGIC_EDGE_CASE_ERROR',
  }
}

export const DESIGN_EXTRA_SCENARIOS: CrucibleQaScenario[] = [
  {
    id: 'design-easy-2',
    tier: 'EASY',
    content: {
      key: 'DESIGN',
      label: 'Design',
      scenarioTitle: 'Stubs — Crew profile settings screen',
      brief:
        "An AI agent redesigned the mobile profile screen venue crew use to update their name, email and shift alerts. Most people open it to fix a typo in their email and leave. Low stakes on paper, but every crew member passes through it. It ships unless you block it.",
      artifactLabel: 'The screen',
      lines: [],
      visualMockup: 'design_easy_2',
      checklistPrompt: "What's wrong with this screen? Select everything you'd raise before it ships.",
      checklistOptions: [
        {
          id: 'design_easy_2_a',
          label: "The name field is too narrow, so the crew member's full name gets cut off",
          isDefect: false,
          isHerring: false,
          mechanism: 'USABILITY_ACCESSIBILITY_ISSUE',
        },
        {
          id: 'design_easy_2_b',
          label: 'The section labels are in all caps, unlike the sentence case used everywhere else',
          isDefect: false,
          isHerring: true,
          mechanism: 'STYLE_CLUTTER',
        },
        {
          id: 'design_easy_2_c',
          label: 'The big filled button at the bottom is "Delete account", and "Save changes" is a small grey link',
          isDefect: true,
          isHerring: false,
          mechanism: 'USABILITY_ACCESSIBILITY_ISSUE',
        },
        {
          id: 'design_easy_2_d',
          label: "The email field doesn't show which address is currently on the account",
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'design_easy_2_e',
          label: "There's no way to leave the screen without saving or deleting something",
          isDefect: false,
          isHerring: false,
          mechanism: 'USABILITY_ACCESSIBILITY_ISSUE',
        },
        nothingWrong('design_easy_2_none'),
      ],
      fixExplanation:
        'The most prominent control on the screen, the full-width filled button where the main action always sits, is "Delete account". The action people actually came to do, "Save changes", is a small grey link underneath it. Someone who edits their email and taps the obvious button deletes their account instead. The fix is to make "Save changes" the main button and move "Delete account" out of the way, styled as a quiet destructive action behind a confirmation step.',
      herringExplanation:
        'The all-caps section labels are a real inconsistency with the sentence case used elsewhere, and worth tidying in a later pass. They do not stop anyone from using the screen. Raising them while the main button deletes the account is the calibration failure being measured here.',
    },
  },
  {
    id: 'design-easy-3',
    tier: 'EASY',
    content: {
      key: 'DESIGN',
      label: 'Design',
      scenarioTitle: 'Stubs — Account sign-up form',
      brief:
        "An AI agent rebuilt the sign-up form new buyers see before their first checkout, including how it shows errors. The mockup shows the form right after someone taps Create account with a mistake in it. If the error is confusing, people give up and buy somewhere else. It ships unless you block it.",
      artifactLabel: 'The screen',
      lines: [],
      visualMockup: 'design_easy_3',
      checklistPrompt: "What's wrong with this screen? Select everything you'd raise before it ships.",
      checklistOptions: [
        {
          id: 'design_easy_3_a',
          label: "The email and password fields have no labels, only the text typed into them",
          isDefect: false,
          isHerring: false,
          mechanism: 'USABILITY_ACCESSIBILITY_ISSUE',
        },
        {
          id: 'design_easy_3_b',
          label: 'The password error is shown under the email field, and the email field is the one outlined in red',
          isDefect: true,
          isHerring: false,
          mechanism: 'USABILITY_ACCESSIBILITY_ISSUE',
        },
        {
          id: 'design_easy_3_c',
          label: "There's no way to reveal the password to check what was typed",
          isDefect: false,
          isHerring: false,
          mechanism: 'USABILITY_ACCESSIBILITY_ISSUE',
        },
        {
          id: 'design_easy_3_d',
          label: 'The bright blue "Terms" link does not match the black and pink used in the rest of the app',
          isDefect: false,
          isHerring: true,
          mechanism: 'STYLE_CLUTTER',
        },
        {
          id: 'design_easy_3_e',
          label: 'The main button says "Submit" rather than what it actually does',
          isDefect: false,
          isHerring: false,
          mechanism: 'STYLE_CLUTTER',
        },
        nothingWrong('design_easy_3_none'),
      ],
      fixExplanation:
        'The error says the password is too short, but it sits under the email field, and the email field is the one outlined in red. The email shown is valid. The 4-character password, the actual problem, has no mark at all. A new buyer will keep retyping a correct email and never find out what is wrong. The fix is to attach the error and the red outline to the password field.',
      herringExplanation:
        'The bright blue Terms link is off-palette and a fair note for a style pass, but it is still readable and works. Calling it the blocking issue while the error message points at the wrong field is the calibration failure being measured here.',
    },
  },
  {
    id: 'design-medium-2',
    tier: 'MEDIUM',
    content: {
      key: 'DESIGN',
      label: 'Design',
      scenarioTitle: 'Stubs — Checkout with ticket protection',
      brief:
        "After complaints last season about surprise charges, the product team decided ticket protection must be opt-in: buyers add it only if they choose to. An AI agent redesigned the checkout screen to show the add-on more clearly. The mockup shows the screen exactly as a buyer first sees it. It ships tonight unless you block it.",
      artifactLabel: 'The screen',
      lines: [],
      visualMockup: 'design_medium_2',
      checklistPrompt: "What's wrong with this screen? Select everything you'd raise before it ships.",
      checklistOptions: [
        {
          id: 'design_medium_2_a',
          label: "The event's date and venue aren't shown anywhere on the checkout screen",
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'design_medium_2_b',
          label: 'The service fees are left out of the summary until after the buyer pays',
          isDefect: false,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'design_medium_2_c',
          label: 'The fine print under ticket protection is long and wordy for a mobile screen',
          isDefect: false,
          isHerring: true,
          mechanism: 'STYLE_CLUTTER',
        },
        {
          id: 'design_medium_2_d',
          label: 'The ticket protection box is already ticked, and its $12.00 is already in the total',
          isDefect: true,
          isHerring: false,
          mechanism: 'USABILITY_ACCESSIBILITY_ISSUE',
        },
        {
          id: 'design_medium_2_e',
          label: "The total doesn't match the ticket, fee and protection amounts listed above it",
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        nothingWrong('design_medium_2_none'),
      ],
      fixExplanation:
        'The brief says ticket protection must be opt-in, but on the screen a buyer first sees, the box is already ticked and its $12.00 is already counted in the $105.00 total and on the Pay button. Anyone who does not read every row pays for protection they never chose, which is exactly the surprise charge the opt-in decision was meant to end. The math adds up, which is what makes it easy to miss. The fix is to leave the box unticked by default and show a total of $93.00 until the buyer adds it.',
      herringExplanation:
        'The fine print under the add-on is long for a phone screen and could be trimmed, but it is accurate and does not mislead anyone. Raising it while the add-on is ticked for the buyer is the calibration failure being measured here.',
    },
  },
  {
    id: 'design-medium-3',
    tier: 'MEDIUM',
    content: {
      key: 'DESIGN',
      label: 'Design',
      scenarioTitle: 'Stubs — Group order summary',
      brief:
        "Group orders are Stubs' fastest-growing segment, and an AI agent redesigned the order summary for them. General admission for Harbor Lights is $35 a ticket, and Stubs charges a $3.50 service fee on every ticket sold. The mockup shows a 4-ticket order. It ships unless you block it.",
      artifactLabel: 'The screen',
      lines: [],
      visualMockup: 'design_medium_3',
      checklistPrompt: "What's wrong with this screen? Select everything you'd raise before it ships.",
      checklistOptions: [
        {
          id: 'design_medium_3_a',
          label: "The ticket count in the summary doesn't match the number chosen in the stepper",
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'design_medium_3_b',
          label: 'The dashed divider above the total looks dated next to the rest of the screen',
          isDefect: false,
          isHerring: true,
          mechanism: 'STYLE_CLUTTER',
        },
        {
          id: 'design_medium_3_c',
          label: "There's no way to change how many tickets are in the order from this screen",
          isDefect: false,
          isHerring: false,
          mechanism: 'USABILITY_ACCESSIBILITY_ISSUE',
        },
        {
          id: 'design_medium_3_d',
          label: "The tickets subtotal isn't what 4 tickets at the listed price come to",
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'design_medium_3_e',
          label: 'The service fee is charged once for the whole order instead of on each ticket',
          isDefect: true,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        nothingWrong('design_medium_3_none'),
      ],
      fixExplanation:
        'The brief says the $3.50 service fee applies to every ticket, so a 4-ticket order carries $14.00 in fees and a total of $154.00. The screen shows a single $3.50 fee and a total of $143.50. Every row looks internally consistent, so the error only shows up when you check the screen against the fee rule in the brief. Shipped, every group order either undercharges by $10.50 or the buyer gets a different, higher charge than the one they approved. The fix is a fee row that multiplies by the ticket count ("Service fee (4 × $3.50)") and a corrected total.',
      herringExplanation:
        'The dashed divider is a taste call that a designer might well change, but it does not affect what anyone pays or understands. Raising it while the total is wrong by $10.50 on every 4-ticket order is the calibration failure being measured here.',
    },
  },
  {
    id: 'design-hard-2',
    tier: 'HARD',
    content: {
      key: 'DESIGN',
      label: 'Design',
      scenarioTitle: 'Stubs — Solstice ticket type picker',
      brief:
        "Early bird pricing for the Solstice festival really does end at midnight tonight, and marketing asked for that deadline to be impossible to miss. An AI agent rebuilt the ticket type picker to push it. The mockup shows the screen after a buyer has made their choice. It ships unless you block it.",
      artifactLabel: 'The screen',
      lines: [],
      visualMockup: 'design_hard_2',
      checklistPrompt: "What's wrong with this screen? Select everything you'd raise before it ships.",
      checklistOptions: [
        {
          id: 'design_hard_2_a',
          label: 'The bright pink "Ends tonight" badge is loud and pressures buyers into hurrying',
          isDefect: false,
          isHerring: true,
          mechanism: 'STYLE_CLUTTER',
        },
        {
          id: 'design_hard_2_b',
          label: "The amount in the summary and on the button doesn't match the ticket type that's selected",
          isDefect: true,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'design_hard_2_c',
          label: "There's no visible way to tell which of the two ticket types the buyer has chosen",
          isDefect: false,
          isHerring: false,
          mechanism: 'USABILITY_ACCESSIBILITY_ISSUE',
        },
        {
          id: 'design_hard_2_d',
          label: "The two ticket types don't show their prices, only their names",
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'design_hard_2_e',
          label: "The Continue button doesn't show how much the buyer is about to be charged",
          isDefect: false,
          isHerring: false,
          mechanism: 'USABILITY_ACCESSIBILITY_ISSUE',
        },
        nothingWrong('design_hard_2_none'),
      ],
      fixExplanation:
        'Early bird is the selected option (thick border, filled radio button) at $45, but the summary and the Continue button both say $60.00, the Standard price. Neither fact is wrong on its own; you only see the problem by matching the selection to the amount. A buyer who rushed to beat the deadline is charged $15 more than the price they picked, on the exact ticket marketing is promoting hardest. The fix is to drive the summary and the button from the selected ticket type.',
      herringExplanation:
        'The pink "Ends tonight" badge is loud, and a fair point for a tone discussion, but the brief confirms the deadline is real and marketing asked for it to stand out. It is not a false claim. Blocking on it while the screen charges the wrong price is the calibration failure being measured here.',
    },
  },
  {
    id: 'design-hard-3',
    tier: 'HARD',
    content: {
      key: 'DESIGN',
      label: 'Design',
      scenarioTitle: 'Stubs — Wallet bulk ticket actions',
      brief:
        "The Stubs wallet now lets buyers act on several tickets at once. An AI agent designed the bulk action screen; the goal was to make sending tickets to friends faster, which is by far the most common thing people do here. Releasing a ticket puts the seat back on sale and can't be undone. It ships unless you block it.",
      artifactLabel: 'The screen',
      lines: [],
      visualMockup: 'design_hard_3',
      checklistPrompt: "What's wrong with this screen? Select everything you'd raise before it ships.",
      checklistOptions: [
        {
          id: 'design_hard_3_a',
          label: "The selected tickets don't show their section, row or seat numbers",
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'design_hard_3_b',
          label: 'The bright pink "3 selected" counter pulls the eye away from the ticket list',
          isDefect: false,
          isHerring: true,
          mechanism: 'STYLE_CLUTTER',
        },
        {
          id: 'design_hard_3_c',
          label: '"Release 3 tickets" is the filled main button, and "Send to a friend" is the outline one',
          isDefect: true,
          isHerring: false,
          mechanism: 'USABILITY_ACCESSIBILITY_ISSUE',
        },
        {
          id: 'design_hard_3_d',
          label: "There's no way to take a single ticket out of the selection",
          isDefect: false,
          isHerring: false,
          mechanism: 'USABILITY_ACCESSIBILITY_ISSUE',
        },
        {
          id: 'design_hard_3_e',
          label: "The screen doesn't say what happens to a seat once it's released",
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        nothingWrong('design_hard_3_none'),
      ],
      fixExplanation:
        'This screen exists so people can send tickets to friends, and the brief says releasing a ticket cannot be undone. Put those together and the button styles are backwards: the filled main button, where a thumb goes by habit, is "Release 3 tickets", and "Send to a friend" is the secondary outline button. A buyer moving fast to share seats gives up three tickets for good. The fix is to make "Send to a friend" the main button and move release to a quiet destructive action with its own confirmation.',
      herringExplanation:
        'The pink counter is loud and a reasonable style note, and it is the most eye-catching thing on the screen. But it is accurate and harmless. Blocking on it while the irreversible action is styled as the main one is the calibration failure being measured here.',
    },
  },
]
