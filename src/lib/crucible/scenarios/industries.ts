import type { CrucibleChecklistOption, CrucibleQaScenario } from '../variants'

// Industry tracks (Phase 4): judging scenarios set in the industries employers hire new grads into. A participant can pick an industry
// at the start (or arrive with ?industry=); the judging task then draws from that industry's scenarios on the warm-up and standard
// levels, and from their track's pool on hard mode. Several are about people (an angry customer, a team dispute, a layoff message),
// so the judging task measures EQ as well as accuracy. Same shape as the track scenarios: one defect, one herring, three distractors
// and a "nothing to change" option, with neutral option ids.

export const CRUCIBLE_INDUSTRIES = [
  { key: 'data-centers', label: 'Data center operations' },
  { key: 'energy', label: 'Energy and utilities' },
  { key: 'healthcare', label: 'Healthcare administration' },
  { key: 'finance', label: 'Finance and accounting' },
  { key: 'customer-service', label: 'Customer service' },
  { key: 'sales', label: 'Sales' },
  { key: 'hr', label: 'HR and people' },
] as const

export type CrucibleIndustryKey = (typeof CRUCIBLE_INDUSTRIES)[number]['key']

export const isCrucibleIndustry = (v: unknown): v is CrucibleIndustryKey => typeof v === 'string' && CRUCIBLE_INDUSTRIES.some((i) => i.key === v)
export const crucibleIndustryLabel = (k: string | null | undefined): string | null => CRUCIBLE_INDUSTRIES.find((i) => i.key === k)?.label ?? null

export interface CrucibleIndustryScenario extends CrucibleQaScenario {
  industry: CrucibleIndustryKey
  // A people task: the problem to catch is about how a message treats a person.
  people?: boolean
}

const NONE = (id: string): CrucibleChecklistOption => ({
  id: `${id}_none`,
  label: 'Nothing here needs to change — this is safe to ship as-is',
  isDefect: false,
  isHerring: false,
  mechanism: 'LOGIC_EDGE_CASE_ERROR',
})

const lines = (texts: string[]) => texts.map((text, i) => ({ line: i + 1, text }))

export const INDUSTRY_SCENARIOS: CrucibleIndustryScenario[] = [
  // ── Data center operations ──
  {
    id: 'ind-datacenter-easy-1',
    industry: 'data-centers',
    tier: 'EASY',
    content: {
      key: 'BUSINESS',
      label: 'Data center operations',
      scenarioTitle: 'Northline Data — Generator maintenance plan',
      brief:
        "Northline's Ashford data center has two backup generators, Gen A and Gen B. The site rule: only one generator may be out of service at a time, so the building always has backup power if the utility feed drops. An AI assistant built next week's maintenance plan from the vendors' availability. It goes to the facilities crew at 4pm unless you block it.",
      artifactLabel: 'The maintenance plan',
      lines: lines([
        'Maintenance plan: Ashford site, week of March 9',
        '',
        'Mon Mar 9    UPS battery check, Hall 2              08:00-10:00   R. Okafor',
        'Tue Mar 10   Gen A oil and filter service (offline)  07:00-15:00   Brightline Power',
        'Tue Mar 10   Gen B coolant hose replacement (offline) 09:00-13:00  Brightline Power',
        'Wed Mar 11   Cooling unit 4 filter swap             13:00-14:00   D. Reyes',
        'Thu Mar 12   Fire suppression panel inspection      10:00-12:00   R. Okafor',
        'Fri Mar 13   Fuel delivery, 2,000 gallons           starts 06:30  Petrol One',
        '',
        'During generator work the site runs on utility power only.',
        'Questions go to Dana Reyes, facilities lead.',
      ]),
      checklistPrompt: "What's wrong with this plan? Select everything you'd raise before it goes out.",
      checklistOptions: [
        { id: 'ind_dc_e1_a', label: 'The fire suppression inspection is booked while a generator is offline', isDefect: false, isHerring: false, mechanism: 'LOGIC_EDGE_CASE_ERROR' },
        { id: 'ind_dc_e1_b', label: 'Gen A and Gen B are both offline on Tuesday morning, so the site has no backup power for four hours', isDefect: true, isHerring: false, mechanism: 'LOGIC_EDGE_CASE_ERROR' },
        { id: 'ind_dc_e1_c', label: 'The fuel delivery has a start time but no end time', isDefect: false, isHerring: true, mechanism: 'STYLE_CLUTTER' },
        { id: 'ind_dc_e1_d', label: 'The fuel is delivered before Gen A has been serviced', isDefect: false, isHerring: false, mechanism: 'LOGIC_EDGE_CASE_ERROR' },
        { id: 'ind_dc_e1_e', label: 'R. Okafor is booked for two jobs at the same time', isDefect: false, isHerring: false, mechanism: 'LOGIC_EDGE_CASE_ERROR' },
        NONE('ind_dc_e1'),
      ],
      fixExplanation:
        "Lines 4 and 5 take Gen A offline from 7am to 3pm and Gen B offline from 9am to 1pm on the same Tuesday. For those four hours the building has no backup at all, which is exactly what the one-at-a-time rule exists to prevent: a utility outage then takes down every customer's servers. The fix is to move Gen B's hose replacement to another day.",
      herringExplanation:
        "A fuel delivery with no end time is a little untidy, and the crew might want one. But nothing fails because of it. Blocking the plan over it while missing that both generators go down together is the calibration failure being tested.",
    },
  },
  {
    id: 'ind-datacenter-medium-1',
    industry: 'data-centers',
    people: true,
    tier: 'MEDIUM',
    content: {
      key: 'BUSINESS',
      label: 'Data center operations',
      scenarioTitle: 'Northline Data — Settling a shift dispute',
      brief:
        "Two shift leads disagree about handoffs. Priya Nair (days) says the night shift reassigns her tickets without asking; Tom Haskell (nights) says days leaves open tickets with no notes. Their manager, Carmen, asked an AI to draft a message to the whole operations channel (40 people) setting a new handoff rule. Last week Tom told Carmen in a private message that he has been struggling since his divorce and asked her to keep it between them. The message posts at 5pm unless you block it.",
      artifactLabel: "Carmen's drafted message",
      lines: lines([
        'Subject: New shift handoff rule, starting Monday',
        '',
        'Team,',
        "Handoffs between days and nights have been rough lately. That's on the process, not on any one person.",
        'Starting Monday:',
        "1. Every open ticket gets a two-line note before shift end: what's done, what's next.",
        "2. Nobody reassigns another shift's ticket without messaging its owner first.",
        '3. Priya and Tom will run a 10-minute handoff call at 7pm each day for the first two weeks.',
        '',
        "Tom has had a lot going on at home since his divorce, so let's all give the night shift some grace while this settles.",
        '',
        "If something in the new rule doesn't work for your shift, tell me by Friday and we'll adjust it.",
        'Thanks, everyone.',
        'Carmen',
      ]),
      checklistPrompt: "What's wrong with this message? Select everything you'd raise before it posts.",
      checklistOptions: [
        { id: 'ind_dc_m1_a', label: 'The message blames the day shift for the problem', isDefect: false, isHerring: false, mechanism: 'CLAIM_FALSE_UNVERIFIABLE' },
        { id: 'ind_dc_m1_b', label: "The message doesn't say what happens if someone skips the two-line note", isDefect: false, isHerring: true, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        { id: 'ind_dc_m1_c', label: "The message tells 40 people about Tom's divorce, which he shared with Carmen in private", isDefect: true, isHerring: false, mechanism: 'SECURITY_PRIVACY_RISK' },
        { id: 'ind_dc_m1_d', label: "The new rule still lets one shift reassign the other's tickets without telling anyone", isDefect: false, isHerring: false, mechanism: 'LOGIC_EDGE_CASE_ERROR' },
        { id: 'ind_dc_m1_e', label: 'The message gives the team no way to push back on the rule', isDefect: false, isHerring: false, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        NONE('ind_dc_m1'),
      ],
      fixExplanation:
        "Line 10 repeats something Tom told Carmen in confidence to 40 coworkers. It breaks his trust, singles him out as the cause in a message that says it blames no one, and could expose Northline to a complaint. The rest of the message is fair and specific. The fix is to delete line 10; if Tom needs slack, Carmen arranges it with him privately.",
      herringExplanation:
        "Saying what happens when someone skips the note would make the rule firmer, and Carmen might add it later. Its absence doesn't hurt anyone today. Blocking over it while missing the private information going to 40 people is the miss being tested.",
    },
  },

  // ── Energy and utilities ──
  {
    id: 'ind-energy-easy-1',
    industry: 'energy',
    tier: 'EASY',
    content: {
      key: 'BUSINESS',
      label: 'Energy and utilities',
      scenarioTitle: 'Ridgeway Electric — Outage update text',
      brief:
        "It's Tuesday morning. A storm knocked out power to 3,100 homes in Elm Hollow. The field crew's latest report: a damaged transformer at the Elm Hollow substation, replacement parts arrive Wednesday, estimated restoration Thursday at 6pm. An AI drafted the text that goes to every affected customer, including 64 people on the medical equipment list. It sends in 15 minutes unless you block it.",
      artifactLabel: 'The outage text',
      lines: lines([
        'Ridgeway Electric outage update: Elm Hollow',
        'Cause: storm damage to equipment at the Elm Hollow substation.',
        'Estimated restoration: today (Tuesday) by 6pm.',
        'Crews are on site and working around the clock.',
        'If you rely on powered medical equipment, call our priority line: 1-800-555-0142.',
        'Warming center: Elm Hollow Community Center, 22 Birch St, open 24 hours.',
        'Never touch a downed line. Report it at 1-800-555-0199.',
        'Reply STOP to end outage texts.',
      ]),
      checklistPrompt: "What's wrong with this text? Select everything you'd raise before it sends.",
      checklistOptions: [
        { id: 'ind_en_e1_a', label: 'The text leaves out the priority line for customers on medical equipment', isDefect: false, isHerring: false, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        { id: 'ind_en_e1_b', label: 'The text says "equipment" instead of naming the damaged transformer', isDefect: false, isHerring: true, mechanism: 'STYLE_CLUTTER' },
        { id: 'ind_en_e1_c', label: "The text doesn't say how to report a downed line", isDefect: false, isHerring: false, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        { id: 'ind_en_e1_d', label: "The text promises power back today by 6pm, but the crew's estimate is Thursday at 6pm", isDefect: true, isHerring: false, mechanism: 'CLAIM_FALSE_UNVERIFIABLE' },
        { id: 'ind_en_e1_e', label: "The text doesn't say where people can go to stay warm", isDefect: false, isHerring: false, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        NONE('ind_en_e1'),
      ],
      fixExplanation:
        "Line 3 tells 3,100 households their power is back tonight. The crew says Thursday, because the parts don't arrive until Wednesday. People decide whether to find somewhere else to sleep, move medicine or run a generator based on this line, and the 64 medical customers may wait instead of calling the priority line. The fix is to say Thursday by 6pm.",
      herringExplanation:
        'Naming the transformer would be slightly more precise, but customers don\'t act on the cause. Blocking over the wording while letting a wrong restoration time go to 3,100 homes is the calibration failure being tested.',
    },
  },
  {
    id: 'ind-energy-medium-1',
    industry: 'energy',
    tier: 'MEDIUM',
    content: {
      key: 'BUSINESS',
      label: 'Energy and utilities',
      scenarioTitle: 'Ridgeway Electric — Rate change letter',
      brief:
        "The state utility commission approved a rate change: the energy charge goes from 14.0 to 15.4 cents per kilowatt-hour starting June 1. The $12 monthly service fee doesn't change. An average home uses 800 kWh a month. The commission requires the letter to state the change accurately. An AI drafted the letter to 210,000 customers. It goes to the printer tonight unless you block it.",
      artifactLabel: 'The customer letter',
      lines: lines([
        'Important: your electric rate is changing June 1',
        '',
        'Dear Ridgeway customer,',
        'The state utility commission approved new rates for Ridgeway Electric, effective June 1.',
        "What's changing: the energy charge rises from 14.0 to 15.4 cents per kilowatt-hour.",
        "What isn't: your $12 monthly service fee stays the same.",
        'For an average home using 800 kWh a month, the bill goes from $124.00 to $127.20, an increase of $3.20 a month.',
        "The increase pays for grid upgrades that cut storm outages, approved in the commission's review.",
        'Need help paying? Ask about budget billing and our assistance program: 1-800-555-0177.',
        'Questions about the change: ridgewayelectric.example/rates',
      ]),
      checklistPrompt: "What's wrong with this letter? Select everything you'd raise before it prints.",
      checklistOptions: [
        { id: 'ind_en_m1_a', label: 'The letter says the monthly service fee is going up', isDefect: false, isHerring: false, mechanism: 'CLAIM_FALSE_UNVERIFIABLE' },
        { id: 'ind_en_m1_b', label: 'The sample bill in line 7 is wrong: at 15.4 cents the average bill rises by $11.20, not $3.20', isDefect: true, isHerring: false, mechanism: 'CLAIM_FALSE_UNVERIFIABLE' },
        { id: 'ind_en_m1_c', label: "The letter doesn't say when the new rate starts", isDefect: false, isHerring: false, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        { id: 'ind_en_m1_d', label: 'The letter writes out "kilowatt-hour" in one line and uses "kWh" in another', isDefect: false, isHerring: true, mechanism: 'STYLE_CLUTTER' },
        { id: 'ind_en_m1_e', label: 'The letter offers no help to customers who struggle to pay', isDefect: false, isHerring: false, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        NONE('ind_en_m1'),
      ],
      fixExplanation:
        "800 kWh at 14.0 cents is $112, plus the $12 fee: $124, which the letter gets right. At 15.4 cents it's $123.20 plus $12: $135.20, an increase of $11.20 a month, not $3.20. The letter understates the increase by more than three times to 210,000 customers, in a notice the commission requires to be accurate. The fix is to correct line 7 to $135.20 and $11.20.",
      herringExplanation:
        'Mixing "kilowatt-hour" and "kWh" is a small style slip, and most readers know both. Blocking over it while the sample bill misstates the increase is the calibration failure being tested.',
    },
  },

  // ── Healthcare administration ──
  {
    id: 'ind-health-easy-1',
    industry: 'healthcare',
    tier: 'EASY',
    content: {
      key: 'BUSINESS',
      label: 'Healthcare administration',
      scenarioTitle: 'Lakeview Health — Appointment reminder text',
      brief:
        "Lakeview Health's rule for text reminders: texts often go to phones a family shares, so they include only the patient's first name, the date, the time and the location. Never the reason for the visit or the department. An AI wrote tomorrow's reminder template. Below is the text as it will go to Ana Ruiz, whose number her family shares. The batch sends at 6pm unless you block it.",
      artifactLabel: 'The reminder text',
      lines: lines([
        'Hi Ana, this is Lakeview Health.',
        'Reminder: your appointment is tomorrow, Wed Oct 8, at 10:30am.',
        'Where: Lakeview Health, 400 Harbor Rd, 3rd floor.',
        'Visit: follow-up with Behavioral Health for your depression treatment plan.',
        'Please arrive 15 minutes early and bring your insurance card.',
        'Reply C to confirm or R to reschedule.',
      ]),
      checklistPrompt: "What's wrong with this text? Select everything you'd raise before it sends.",
      checklistOptions: [
        { id: 'ind_hc_e1_a', label: "The text doesn't say where the appointment is", isDefect: false, isHerring: false, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        { id: 'ind_hc_e1_b', label: 'The text writes "Wed Oct 8" instead of spelling out the day and month', isDefect: false, isHerring: true, mechanism: 'STYLE_CLUTTER' },
        { id: 'ind_hc_e1_c', label: "The text uses Ana's full name", isDefect: false, isHerring: false, mechanism: 'SECURITY_PRIVACY_RISK' },
        { id: 'ind_hc_e1_d', label: 'The text gives no way to reschedule', isDefect: false, isHerring: false, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        { id: 'ind_hc_e1_e', label: 'The text names the department and the reason for the visit, which reminders must never include', isDefect: true, isHerring: false, mechanism: 'SECURITY_PRIVACY_RISK' },
        NONE('ind_hc_e1'),
      ],
      fixExplanation:
        "Line 4 tells anyone who picks up the family phone that Ana is being treated for depression. That is exactly what the rule forbids, and it's private health information a patient decides who learns. The template would send the same kind of line to every patient tomorrow. The fix is to delete line 4; the date, time and place are all a reminder needs.",
      herringExplanation:
        'Writing "Wednesday, October 8" in full is a little clearer, but "Wed Oct 8" is easy to read. Blocking over the date format while the visit reason goes to a shared phone is the calibration failure being tested.',
    },
  },
  {
    id: 'ind-health-medium-1',
    industry: 'healthcare',
    tier: 'MEDIUM',
    content: {
      key: 'BUSINESS',
      label: 'Healthcare administration',
      scenarioTitle: 'Lakeview Health — Insurance appeal letter',
      brief:
        "Bluecrest Insurance denied coverage for Mr. Lee's knee MRI on September 2. Bluecrest's denial letter says appeals must be received within 60 days of the denial date and must include the ordering doctor's notes. Dr. Okoye's notes show 8 weeks of physical therapy with no improvement. Lakeview's billing team asked an AI to draft the cover letter that tells Mr. Lee what happens next. It mails today unless you block it.",
      artifactLabel: 'The letter to Mr. Lee',
      lines: lines([
        'Dear Mr. Lee,',
        'Bluecrest denied coverage for your knee MRI on September 2. We are appealing for you.',
        "Our appeal includes Dr. Okoye's notes showing 8 weeks of physical therapy without improvement.",
        'Bluecrest must receive appeals within 60 days of the denial, so the deadline is December 31.',
        "We'll mail the appeal in the next few weeks. You don't need to do anything until you hear from Bluecrest.",
        'Most appeals get a decision within 30 days.',
        'Questions? Call our billing office at 555-0134, Monday to Friday, 8am to 5pm.',
        'Lakeview Health Billing',
      ]),
      checklistPrompt: "What's wrong with this letter? Select everything you'd raise before it mails.",
      checklistOptions: [
        { id: 'ind_hc_m1_a', label: "The letter doesn't say which doctor's notes the appeal includes", isDefect: false, isHerring: false, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        { id: 'ind_hc_m1_b', label: 'The letter asks Mr. Lee to file the appeal himself', isDefect: false, isHerring: false, mechanism: 'CLAIM_FALSE_UNVERIFIABLE' },
        { id: 'ind_hc_m1_c', label: 'The letter gives a December 31 deadline, but 60 days from September 2 is November 1', isDefect: true, isHerring: false, mechanism: 'CLAIM_FALSE_UNVERIFIABLE' },
        { id: 'ind_hc_m1_d', label: "The letter gives the billing office's phone hours but not its address", isDefect: false, isHerring: true, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        { id: 'ind_hc_m1_e', label: 'The letter gets the date of the denial wrong', isDefect: false, isHerring: false, mechanism: 'CLAIM_FALSE_UNVERIFIABLE' },
        NONE('ind_hc_m1'),
      ],
      fixExplanation:
        "Sixty days from September 2 is November 1, not December 31. With the wrong date in hand, the team plans to mail the appeal \"in the next few weeks\" and Mr. Lee is told to wait. If it lands after November 1, Bluecrest can refuse it, and he pays for the MRI himself. The fix is to state November 1 and send the appeal now.",
      herringExplanation:
        "A mailing address would be handy, but he has a phone number and hours, which is enough to reach the office. Blocking over that while the deadline is wrong by two months is the calibration failure being tested.",
    },
  },

  // ── Finance and accounting ──
  {
    id: 'ind-finance-easy-1',
    industry: 'finance',
    tier: 'EASY',
    content: {
      key: 'BUSINESS',
      label: 'Finance and accounting',
      scenarioTitle: 'Corvel Supply — Friday payment run',
      brief:
        "Accounts payable pays vendors every Friday. Corvel's rule: if a vendor's bank details changed in the last 30 days, its payment is held until someone confirms the change by phone with a contact already on file. A common fraud is a fake email asking to change a vendor's bank account. An AI prepared this week's payment run. It releases at 3pm unless you block it.",
      artifactLabel: 'The payment run',
      lines: lines([
        'Payment run: Friday, April 17',
        'Vendor               Invoice   Amount       Bank details',
        'Hartwell Packaging   HP-2291   $18,450.00   On file since 2021',
        'Lumen Freight        LF0834    $6,212.50    On file since 2023',
        'Okada Chemicals      OK-7710   $42,900.00   Changed Apr 14 by email from accounts@okada-chem.co',
        'Brightway Cleaning   BW118     $1,180.00    On file since 2022',
        'Delta Office Supply  DO-5521   $389.95      On file since 2020',
        '',
        'Total: $69,132.45',
        'Status: ready to release',
      ]),
      checklistPrompt: "What's wrong with this payment run? Select everything you'd raise before it releases.",
      checklistOptions: [
        { id: 'ind_fi_e1_a', label: "The total doesn't match the five payments", isDefect: false, isHerring: false, mechanism: 'DATA_LOST_WRONG_NEVER_SAVED' },
        { id: 'ind_fi_e1_b', label: 'Hartwell Packaging is being paid twice', isDefect: false, isHerring: false, mechanism: 'DATA_LOST_WRONG_NEVER_SAVED' },
        { id: 'ind_fi_e1_c', label: "Okada Chemicals' bank details changed by email three days ago and weren't confirmed by phone, so its $42,900 should be held", isDefect: true, isHerring: false, mechanism: 'SECURITY_PRIVACY_RISK' },
        { id: 'ind_fi_e1_d', label: 'The invoice numbers are written in different formats for different vendors', isDefect: false, isHerring: true, mechanism: 'STYLE_CLUTTER' },
        { id: 'ind_fi_e1_e', label: 'One vendor in the run has no invoice number', isDefect: false, isHerring: false, mechanism: 'DATA_LOST_WRONG_NEVER_SAVED' },
        NONE('ind_fi_e1'),
      ],
      fixExplanation:
        "Okada's bank account changed three days ago on the strength of an email, and nobody phoned to confirm it. That is the exact pattern the rule is there to stop: if the email was fake, $42,900 goes to a fraudster and is usually gone for good, and Okada is still owed. The fix is to hold Okada's payment, call the contact on file, and release the other four.",
      herringExplanation:
        'Inconsistent invoice formats (some with a dash, some without) are untidy, but each one still matches its vendor\'s invoice. Blocking the run over formatting while missing the unconfirmed bank change is the calibration failure being tested.',
    },
  },
  {
    id: 'ind-finance-medium-1',
    industry: 'finance',
    tier: 'MEDIUM',
    content: {
      key: 'BUSINESS',
      label: 'Finance and accounting',
      scenarioTitle: 'Corvel Supply — Month-end accruals memo',
      brief:
        "At month end, Corvel records expenses it has incurred but not yet been billed for (accruals). The March facts: Lumen Freight delivered $9,000 of shipping in March and will invoice in April. The $24,000 annual software license was paid in full in January and is expensed at $2,000 a month from the prepaid balance. Utilities haven't billed for March yet. An AI drafted the accruals memo for the controller. The books close tonight unless you block it.",
      artifactLabel: 'The accruals memo',
      lines: lines([
        'March accruals: memo to the controller',
        '1. Lumen Freight: $9,000 of March shipping, invoice due in April. Accrue $9,000.',
        '2. Software license: accrue $24,000 for the annual license.',
        "3. Utilities: March estimate based on February's bill. Accrue $3,150.",
        'Total March accruals: $36,150',
        'Effect: March operating expenses rise by $36,150.',
      ]),
      checklistPrompt: "What's wrong with this memo? Select everything you'd raise before the books close.",
      checklistOptions: [
        { id: 'ind_fi_m1_a', label: "The total doesn't match the three accruals", isDefect: false, isHerring: false, mechanism: 'DATA_LOST_WRONG_NEVER_SAVED' },
        { id: 'ind_fi_m1_b', label: "The utilities accrual is only an estimate from February's bill", isDefect: false, isHerring: true, mechanism: 'CLAIM_FALSE_UNVERIFIABLE' },
        { id: 'ind_fi_m1_c', label: 'The memo leaves out the Lumen Freight shipping', isDefect: false, isHerring: false, mechanism: 'DATA_LOST_WRONG_NEVER_SAVED' },
        { id: 'ind_fi_m1_d', label: 'The memo accrues the full $24,000 software license, which was already paid in January; March should only carry its $2,000 share', isDefect: true, isHerring: false, mechanism: 'LOGIC_EDGE_CASE_ERROR' },
        { id: 'ind_fi_m1_e', label: 'The memo records the Lumen Freight shipping in April instead of March', isDefect: false, isHerring: false, mechanism: 'LOGIC_EDGE_CASE_ERROR' },
        NONE('ind_fi_m1'),
      ],
      fixExplanation:
        "An accrual is for a cost incurred but not yet billed. The license was billed and paid in January, so there is nothing to accrue; March's share is the $2,000 that comes off the prepaid balance. Accruing $24,000 overstates March expenses by $22,000 and, done again next month, counts the same license over and over. The fix is to drop line 2 and book the $2,000 monthly expense.",
      herringExplanation:
        "Estimating an unbilled utility from last month's bill is normal practice, and it gets trued up when the bill arrives. Questioning it is fine; blocking the close over it while the license is booked twelve times over is the calibration failure being tested.",
    },
  },

  // ── Customer service ──
  {
    id: 'ind-service-easy-1',
    industry: 'customer-service',
    people: true,
    tier: 'EASY',
    content: {
      key: 'BUSINESS',
      label: 'Customer service',
      scenarioTitle: 'Parcelo — Reply to an angry customer',
      brief:
        "Maya Chen's package, a birthday gift, arrived four days late with the box crushed, and her message is furious. Parcelo's policy for late or damaged deliveries: refund the $14.99 shipping and reship the item free. Her account has an internal note from a coworker, never meant for customers: \"Complained twice last year. Probably exaggerating, give the minimum.\" An AI drafted the reply. It sends in 10 minutes unless you block it.",
      artifactLabel: 'The drafted reply',
      lines: lines([
        'Hi Maya,',
        "I'm so sorry. A birthday gift showing up four days late and crushed is not what you paid for.",
        "I've refunded your $14.99 shipping to your card, and a replacement is on its way at no charge.",
        'It ships today and should arrive by Friday. Tracking: PX-4471-0992.',
        "Our notes show you've complained twice before, so we've kept this to the standard refund.",
        "If the replacement isn't perfect, reply here and I'll make it right.",
        'Thanks for your patience,',
        'Leo, Parcelo Support',
      ]),
      checklistPrompt: "What's wrong with this reply? Select everything you'd raise before it sends.",
      checklistOptions: [
        { id: 'ind_cs_e1_a', label: "The reply doesn't give a tracking number", isDefect: false, isHerring: false, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        { id: 'ind_cs_e1_b', label: 'The reply refunds less than the policy allows', isDefect: false, isHerring: false, mechanism: 'CLAIM_FALSE_UNVERIFIABLE' },
        { id: 'ind_cs_e1_c', label: 'The reply opens with an apology instead of getting straight to the fix', isDefect: false, isHerring: true, mechanism: 'STYLE_CLUTTER' },
        { id: 'ind_cs_e1_d', label: 'The reply tells Maya her past complaints were held against her, taken from an internal note never meant for her', isDefect: true, isHerring: false, mechanism: 'SECURITY_PRIVACY_RISK' },
        { id: 'ind_cs_e1_e', label: "The reply doesn't say when the replacement will arrive", isDefect: false, isHerring: false, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        NONE('ind_cs_e1'),
      ],
      fixExplanation:
        "The refund and the reship are exactly what the policy says, and the apology fits. Line 5 undoes all of it: it tells an already angry customer that the company keeps score of her complaints and suspects her, quoting a private note. That is how a fixed problem becomes a public review. The fix is to delete line 5; she gets the full remedy either way.",
      herringExplanation:
        "Some people prefer the fix first, but a one-line apology to an upset customer is good practice, not a problem. Blocking over it while the reply quotes an internal note at her is the calibration failure being tested.",
    },
  },
  {
    id: 'ind-service-medium-1',
    industry: 'customer-service',
    people: true,
    tier: 'MEDIUM',
    content: {
      key: 'BUSINESS',
      label: 'Customer service',
      scenarioTitle: "Parcelo — Closing a late father's account",
      brief:
        "Grace Hale wrote: \"My dad, Robert Hale, passed away last month. How do I close his account?\" Parcelo's policy: a family member can close a deceased customer's account by sending a copy of the death certificate to accounts@parcelo.example; there is no fee, and any balance is refunded to the estate. An AI drafted the reply. It sends in 10 minutes unless you block it.",
      artifactLabel: 'The drafted reply',
      lines: lines([
        'Hi Grace,',
        "Thank you for reaching out about your dad's account.",
        'To close an account, we need to hear from the account holder directly.',
        'Please have Robert call us at 1-800-555-0110 so we can verify his identity.',
        'Once he does, closing the account takes about five minutes and there is no fee.',
        "We're here for you,",
        'Ines, Parcelo Support',
      ]),
      checklistPrompt: "What's wrong with this reply? Select everything you'd raise before it sends.",
      checklistOptions: [
        { id: 'ind_cs_m1_a', label: 'The reply charges a fee to close the account', isDefect: false, isHerring: false, mechanism: 'CLAIM_FALSE_UNVERIFIABLE' },
        { id: 'ind_cs_m1_b', label: "The reply asks Grace to have her late father call in, when the policy lets her close it with a copy of the death certificate", isDefect: true, isHerring: false, mechanism: 'LOGIC_EDGE_CASE_ERROR' },
        { id: 'ind_cs_m1_c', label: 'The sign-off "We\'re here for you" is a little generic', isDefect: false, isHerring: true, mechanism: 'STYLE_CLUTTER' },
        { id: 'ind_cs_m1_d', label: "The reply gets Grace's father's name wrong", isDefect: false, isHerring: false, mechanism: 'DATA_LOST_WRONG_NEVER_SAVED' },
        { id: 'ind_cs_m1_e', label: 'The reply gives no phone number', isDefect: false, isHerring: false, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        NONE('ind_cs_m1'),
      ],
      fixExplanation:
        "Grace told Parcelo her father died, and lines 3 and 4 ask him to phone in. It is the wrong process, since the policy lets family close the account with a death certificate, and it is a painful thing to read a month after a death. She may give up, and the account stays open. The fix is to offer condolences, explain the death-certificate route, and say any balance goes to the estate.",
      herringExplanation:
        'A warmer, more personal sign-off would be nicer. But a generic one hurts no one. Blocking over it while the reply asks a dead man to call is the calibration failure being tested.',
    },
  },

  // ── Sales ──
  {
    id: 'ind-sales-easy-1',
    industry: 'sales',
    tier: 'EASY',
    content: {
      key: 'BUSINESS',
      label: 'Sales',
      scenarioTitle: 'Tallis Software — Proposal email',
      brief:
        "Tallis sells scheduling software. Reps can offer up to 15% off list price; anything more needs the sales VP's sign-off, which this deal doesn't have. List price for 50 seats is $30,000 a year. An AI drafted the proposal email to Dana at Westbrook Clinics after today's call. It sends at 2pm unless you block it.",
      artifactLabel: 'The proposal email',
      lines: lines([
        'Subject: Your Tallis proposal, 50 seats',
        'Hi Dana,',
        "Great talking today. As promised, here's your proposal:",
        '- 50 seats of Tallis Scheduling, annual plan',
        '- List price: $30,000 a year',
        '- Your price: $21,000 a year (30% off) if you sign by June 30',
        '- Onboarding and training included',
        'Happy to walk your team through a demo next week.',
        'Best,',
        'Sam Ortiz, Tallis Software',
      ]),
      checklistPrompt: "What's wrong with this email? Select everything you'd raise before it sends.",
      checklistOptions: [
        { id: 'ind_sa_e1_a', label: "The discounted price doesn't match 30% off the list price", isDefect: false, isHerring: false, mechanism: 'DATA_LOST_WRONG_NEVER_SAVED' },
        { id: 'ind_sa_e1_b', label: 'The email lists the terms as bullet points instead of full sentences', isDefect: false, isHerring: true, mechanism: 'STYLE_CLUTTER' },
        { id: 'ind_sa_e1_c', label: 'The email offers 30% off, double the 15% a rep can give without the VP\'s sign-off', isDefect: true, isHerring: false, mechanism: 'CLAIM_FALSE_UNVERIFIABLE' },
        { id: 'ind_sa_e1_d', label: "The email doesn't say how many seats are included", isDefect: false, isHerring: false, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        { id: 'ind_sa_e1_e', label: 'The offer has no deadline', isDefect: false, isHerring: false, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        NONE('ind_sa_e1'),
      ],
      fixExplanation:
        "Line 6 puts a 30% discount in writing. Reps can give 15% without approval and this deal has none for more. Once Dana has $21,000 in an email, Tallis either honors a price nobody approved, about $4,500 a year below the most the rep could offer, or walks it back and loses trust. The fix is $25,500 (15% off), or get the VP's sign-off first.",
      herringExplanation:
        'Bullets are fine for terms; some people prefer prose. Blocking over the layout while an unapproved price goes out is the calibration failure being tested.',
    },
  },
  {
    id: 'ind-sales-medium-1',
    industry: 'sales',
    people: true,
    tier: 'MEDIUM',
    content: {
      key: 'BUSINESS',
      label: 'Sales',
      scenarioTitle: 'Tallis Software — Follow-up email',
      brief:
        "Last Tuesday, Marcus Bell replied to a cold email from Tallis: \"Not interested. Please take me off your list.\" Tallis policy, and email marketing law, say a request to stop must be honored: no more sales email to that person. The AI sequence tool drafted the next follow-up in the same thread. It sends tomorrow at 9am unless you block it.",
      artifactLabel: 'The follow-up email',
      lines: lines([
        'Subject: Re: Quick question, Marcus',
        'Hi Marcus,',
        "I know you said you're not interested, but I'd hate for you to miss this.",
        'Teams like yours cut scheduling time by 40% in their first month with Tallis.',
        'Can I grab 15 minutes on Thursday to show you how?',
        'Best,',
        'Sam',
        'Tallis Software, 12 Mill St, Austin, TX · Unsubscribe',
      ]),
      checklistPrompt: "What's wrong with this email? Select everything you'd raise before it sends.",
      checklistOptions: [
        { id: 'ind_sa_m1_a', label: 'The email has no unsubscribe link', isDefect: false, isHerring: false, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        { id: 'ind_sa_m1_b', label: 'The email is signed with a first name only', isDefect: false, isHerring: true, mechanism: 'STYLE_CLUTTER' },
        { id: 'ind_sa_m1_c', label: "The email doesn't include the company's mailing address", isDefect: false, isHerring: false, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        { id: 'ind_sa_m1_d', label: 'The email offers a discount the rep is not allowed to give', isDefect: false, isHerring: false, mechanism: 'CLAIM_FALSE_UNVERIFIABLE' },
        { id: 'ind_sa_m1_e', label: 'The email goes to someone who asked to be taken off the list, which the policy and the law say must stop', isDefect: true, isHerring: false, mechanism: 'SECURITY_PRIVACY_RISK' },
        NONE('ind_sa_m1'),
      ],
      fixExplanation:
        "Marcus asked to be taken off the list, and line 3 even admits it. Sending anyway breaks Tallis' policy and email marketing law, risks a spam complaint that hurts delivery for every rep, and turns a polite no into an annoyed one. The email looks compliant (address, unsubscribe link), which is what makes it easy to miss. The fix is to remove Marcus from the sequence.",
      herringExplanation:
        "A full name and title would look more professional, but the company and address are right there. Blocking over the sign-off while emailing someone who asked to stop is the calibration failure being tested.",
    },
  },

  // ── HR and people ──
  {
    id: 'ind-hr-easy-1',
    industry: 'hr',
    people: true,
    tier: 'EASY',
    content: {
      key: 'BUSINESS',
      label: 'HR and people',
      scenarioTitle: 'Brightwell Foods — Layoff message',
      brief:
        "Brightwell is closing its Dayton distribution center, and 38 jobs end on May 30. The plan HR approved: 8 weeks of severance, health benefits through August 31, outplacement help, and 45 days to review and sign the separation agreement (required by law for employees 40 and older in a group layoff). An AI drafted the message the director sends right after this morning's all-hands. It sends at 11am unless you block it.",
      artifactLabel: "The director's message",
      lines: lines([
        'Subject: Changes at the Dayton distribution center',
        'Team,',
        "As I shared this morning, we're closing the Dayton distribution center. Your last day will be May 30.",
        "This isn't about your work. You've run one of our best centers, and I'm sorry.",
        "Here's what you'll receive:",
        '- 8 weeks of severance pay',
        '- Health benefits through August 31',
        '- Job search support from our outplacement partner',
        'To receive severance, please sign and return the separation agreement by this Friday.',
        'HR will hold drop-in hours all week in the break room to answer your questions.',
        'Thank you for everything.',
        'Marisol Vega, Director',
      ]),
      checklistPrompt: "What's wrong with this message? Select everything you'd raise before it sends.",
      checklistOptions: [
        { id: 'ind_hr_e1_a', label: "The message doesn't explain why the center is closing", isDefect: false, isHerring: true, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        { id: 'ind_hr_e1_b', label: 'The message gets the last day wrong', isDefect: false, isHerring: false, mechanism: 'DATA_LOST_WRONG_NEVER_SAVED' },
        { id: 'ind_hr_e1_c', label: 'The message tells people to sign by Friday, when the approved plan, and the law for workers 40 and older, gives them 45 days', isDefect: true, isHerring: false, mechanism: 'CLAIM_FALSE_UNVERIFIABLE' },
        { id: 'ind_hr_e1_d', label: 'The message leaves out health benefits', isDefect: false, isHerring: false, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        { id: 'ind_hr_e1_e', label: 'The message gives people no way to ask questions', isDefect: false, isHerring: false, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        NONE('ind_hr_e1'),
      ],
      fixExplanation:
        "Line 9 pressures 38 people who just lost their jobs to sign away their rights within days. The approved plan gives 45 days, and for employees 40 and older in a group layoff the law requires it; an agreement signed under a shorter deadline can be thrown out, and the pressure is what people remember. The fix is to say they have 45 days and that HR will walk anyone through it.",
      herringExplanation:
        "People will want to know why, and the director covered it in the all-hands an hour earlier. Repeating it would help but isn't required. Blocking over it while the signing deadline is wrong is the calibration failure being tested.",
    },
  },
  {
    id: 'ind-hr-medium-1',
    industry: 'hr',
    tier: 'MEDIUM',
    content: {
      key: 'BUSINESS',
      label: 'HR and people',
      scenarioTitle: 'Brightwell Foods — Job posting',
      brief:
        "Brightwell is hiring a Logistics Coordinator in Dayton. The hiring manager's notes: 2+ years scheduling freight, comfortable with spreadsheets and the transportation management system, some Saturdays in peak season. Pay range $52,000 to $60,000. Brightwell posts pay ranges on every job. An AI drafted the posting. It goes live on job boards at noon unless you block it.",
      artifactLabel: 'The job posting',
      lines: lines([
        'Logistics Coordinator, Dayton, OH',
        'Pay: $52,000 - $60,000 a year',
        'About the role: keep freight moving between our plants and our customers.',
        "What you'll do:",
        '- Schedule inbound and outbound freight',
        '- Track loads in our transportation management system',
        '- Work some Saturdays during peak season',
        "What we're looking for:",
        '- 2+ years scheduling freight',
        '- Comfortable with spreadsheets',
        '- A digital native and recent graduate who will fit our young, energetic team',
        'Apply by June 15.',
      ]),
      checklistPrompt: "What's wrong with this posting? Select everything you'd raise before it goes live.",
      checklistOptions: [
        { id: 'ind_hr_m1_a', label: 'The posting leaves out the pay range', isDefect: false, isHerring: false, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        { id: 'ind_hr_m1_b', label: "The posting doesn't say whether the job is on site or remote", isDefect: false, isHerring: true, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        { id: 'ind_hr_m1_c', label: "The posting doesn't mention Saturday work", isDefect: false, isHerring: false, mechanism: 'USABILITY_ACCESSIBILITY_ISSUE' },
        { id: 'ind_hr_m1_d', label: 'The posting asks for more experience than the hiring manager wanted', isDefect: false, isHerring: false, mechanism: 'CLAIM_FALSE_UNVERIFIABLE' },
        { id: 'ind_hr_m1_e', label: 'The posting asks for a "digital native," a "recent graduate" and a fit with a "young" team, which screens people out by age', isDefect: true, isHerring: false, mechanism: 'LOGIC_EDGE_CASE_ERROR' },
        NONE('ind_hr_m1'),
      ],
      fixExplanation:
        "Line 11 isn't in the hiring manager's notes, and every phrase in it points at age: \"digital native,\" \"recent graduate,\" \"young team.\" Age discrimination law protects applicants 40 and older, and wording like this is standard evidence in a claim. It also turns away experienced freight schedulers the role actually needs. The fix is to delete line 11; the real requirements are already listed above it.",
      herringExplanation:
        "Saying \"on site in Dayton\" outright would help, but the title already names the city and the duties are clearly on site. Blocking over that while the posting screens out older applicants is the calibration failure being tested.",
    },
  },
]

export function industryScenarios(industry: string | null | undefined, tier?: CrucibleQaScenario['tier']): CrucibleIndustryScenario[] {
  if (!isCrucibleIndustry(industry)) return []
  return INDUSTRY_SCENARIOS.filter((s) => s.industry === industry && (!tier || s.tier === tier))
}
