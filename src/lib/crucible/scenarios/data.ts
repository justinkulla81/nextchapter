import type { CrucibleQaScenario } from '../variants'

// Extra QA scenarios for the DATA track — see the scenario pool in ../variants.ts.
export const DATA_EXTRA_SCENARIOS: CrucibleQaScenario[] = [
  // EASY 2: the headline says the refund rate fell, but the table shows
  // refunds up and orders down (838 / 19,950 = 4.2%, up from 3.8%).
  // Herring: the table mixes "Sep" with "October".
  {
    id: 'data-easy-2',
    tier: 'EASY',
    content: {
      key: 'DATA',
      label: 'Operations & Data Analysts',
      scenarioTitle: 'Stubs — October refund summary for the ops dashboard',
      brief:
        "An AI assistant wrote the monthly refund summary that sits at the top of Stubs' ops dashboard. The ops manager reads only this summary when deciding how many agents staff the refund queue in November. It publishes at 5pm unless you block it.",
      artifactLabel: 'The dashboard summary',
      lines: [
        { line: 1, text: 'Refund summary: October' },
        { line: 2, text: '' },
        { line: 3, text: 'Headline: our refund rate fell from 3.8% in September to 2.1% in October.' },
        { line: 4, text: '' },
        { line: 5, text: 'Month        Orders    Refunds' },
        { line: 6, text: 'Sep          21,400    813' },
        { line: 7, text: 'October      19,950    838' },
        { line: 8, text: '' },
        { line: 9, text: 'What changed: the new "Request a refund" button moved onto the order page on Oct 3.' },
        { line: 10, text: '' },
        { line: 11, text: 'Recommendation: refunds are trending down, so one of the two refund agents can move' },
        { line: 12, text: 'back to general support in November.' },
        { line: 13, text: '' },
        { line: 14, text: '— Generated from the orders and refunds tables, Nov 1' },
      ],
      checklistPrompt: "What's wrong with this summary? Select everything you'd raise before it publishes.",
      checklistOptions: [
        {
          id: 'data_easy_2_a',
          label: "The table abbreviates September as 'Sep' but spells out 'October' in full",
          isDefect: false,
          isHerring: true,
          mechanism: 'STYLE_CLUTTER',
        },
        {
          id: 'data_easy_2_b',
          label: "September's 3.8% refund rate doesn't match 813 refunds out of 21,400 orders",
          isDefect: false,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'data_easy_2_c',
          label: "The refund rate can't have fallen in October when refunds went up and orders went down",
          isDefect: true,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'data_easy_2_d',
          label: "The summary doesn't say when the new refund button went live",
          isDefect: false,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'data_easy_2_e',
          label: 'The table counts refunds in dollars, so they cannot be compared with order counts',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'data_easy_2_none',
          label: 'Nothing here needs to change — this is safe to ship as-is',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
      ],
      fixExplanation:
        "The headline in line 3 says the refund rate fell to 2.1%, but the table right below it shows refunds rising from 813 to 838 while orders dropped from 21,400 to 19,950. October's real rate is 838 / 19,950 = 4.2%, up from 3.8%, not down. The recommendation in lines 11-12 to pull an agent off the refund queue rests on a trend that runs the other way. The likely cause is in line 9: the refund button got easier to find on Oct 3. The headline and the staffing call both need to be rewritten from the table.",
      herringExplanation:
        "Writing 'Sep' in one row and 'October' in the next is untidy, and worth fixing, but nobody misreads the month. Blocking the summary over it while a backwards refund trend decides November staffing is the calibration failure being measured here.",
    },
  },

  // EASY 3: the takeaway gives paid social the 41% share that the table
  // gives to referral, then moves budget out of referral on that basis.
  // Herring: the title is in all caps.
  {
    id: 'data-easy-3',
    tier: 'EASY',
    content: {
      key: 'DATA',
      label: 'Operations & Data Analysts',
      scenarioTitle: 'Brightcrate — Weekly signup snapshot for the marketing standup',
      brief:
        "Brightcrate, a meal-kit delivery service. An AI assistant wrote this week's signup snapshot for Monday's marketing standup, where the team moves next week's ad budget between channels. It goes out unless you block it.",
      artifactLabel: 'The snapshot',
      lines: [
        { line: 1, text: 'WEEKLY SIGNUP SNAPSHOT: WEEK OF MARCH 9' },
        { line: 2, text: '' },
        { line: 3, text: 'New signups this week: 1,240' },
        { line: 4, text: '' },
        { line: 5, text: 'Channel        Signups   Share' },
        { line: 6, text: 'Referral       512       41%' },
        { line: 7, text: 'Paid social    310       25%' },
        { line: 8, text: 'Search         248       20%' },
        { line: 9, text: 'Email          170       14%' },
        { line: 10, text: 'Total          1,240     100%' },
        { line: 11, text: '' },
        { line: 12, text: 'Takeaway: paid social was our top channel this week, bringing in 41% of new signups.' },
        { line: 13, text: '' },
        { line: 14, text: "Next step: move $8,000 of next week's referral credit budget into paid social ads." },
      ],
      checklistPrompt: "What's wrong with this snapshot? Select everything you'd raise before it goes out.",
      checklistOptions: [
        {
          id: 'data_easy_3_a',
          label: 'The channel shares in the table add up to more than 100%',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'data_easy_3_b',
          label: 'The snapshot title is written entirely in capital letters',
          isDefect: false,
          isHerring: true,
          mechanism: 'STYLE_CLUTTER',
        },
        {
          id: 'data_easy_3_c',
          label: "The 1,240 total doesn't match the four channel rows added together",
          isDefect: false,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'data_easy_3_d',
          label: 'The takeaway credits paid social with the 41% share the table gives to referral',
          isDefect: true,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'data_easy_3_e',
          label: "The snapshot doesn't say which week the signup numbers cover",
          isDefect: false,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'data_easy_3_none',
          label: 'Nothing here needs to change — this is safe to ship as-is',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
      ],
      fixExplanation:
        "Line 12 says paid social was the top channel with 41% of signups, but the table shows referral at 512 signups (41%) and paid social at 310 (25%). The takeaway swapped the two channels. The next step in line 14 then moves $8,000 out of referral, the channel that actually performed best, into the one that came second. The takeaway and the budget move both need to be redone from the table before the standup acts on them.",
      herringExplanation:
        "An all-caps title is a style choice some people dislike, but it changes nothing about the numbers or the decision. Blocking on it while the team moves $8,000 away from its best channel is the calibration failure here.",
    },
  },

  // MEDIUM 2: survivorship. The VP asked about everyone who signed up; the
  // September rate counts only users who finished onboarding (3,104 of
  // 9,815), while August counts every signup. Herring: a check mark symbol.
  {
    id: 'data-medium-2',
    tier: 'MEDIUM',
    content: {
      key: 'DATA',
      label: 'Operations & Data Analysts',
      scenarioTitle: 'Stubs — New onboarding flow results for the VP of Product',
      brief:
        "Stubs launched a new five-step onboarding flow on September 1. The VP of Product asked one question: did it improve 30-day retention for everyone who signed up? An AI analyst wrote the answer, and the rollout to every market is booked for Monday on the strength of it. It goes ahead unless you block it.",
      artifactLabel: 'The results memo',
      lines: [
        { line: 1, text: 'TO: VP of Product' },
        { line: 2, text: 'FROM: Product Analytics (AI-generated draft)' },
        { line: 3, text: 'RE: New onboarding flow, September cohort results' },
        { line: 4, text: '' },
        { line: 5, text: 'Summary' },
        { line: 6, text: '' },
        { line: 7, text: 'The new onboarding flow lifted 30-day retention from 41% to 62%. We recommend' },
        { line: 8, text: 'rolling it out to all markets on Monday.' },
        { line: 9, text: '' },
        { line: 10, text: 'Cohort                  Users    Retained at 30 days   Rate' },
        { line: 11, text: 'August (old flow)       9,420    3,862                 41%' },
        { line: 12, text: 'September (new flow)    3,104    1,924                 62%' },
        { line: 13, text: '' },
        { line: 14, text: 'Method: September figures cover users who completed all five onboarding steps.' },
        { line: 15, text: 'September had 9,815 signups in total.' },
        { line: 16, text: '' },
        { line: 17, text: 'Data pulled Oct 31 from the events warehouse ✔' },
        { line: 18, text: '' },
        { line: 19, text: 'Recommendation' },
        { line: 20, text: '' },
        { line: 21, text: 'A 21-point retention gain is the largest we have measured. Roll out on Monday.' },
      ],
      checklistPrompt: "What's wrong with this memo? Select everything you'd raise before the rollout.",
      checklistOptions: [
        {
          id: 'data_medium_2_a',
          label: "August's 41% rate doesn't match 3,862 retained users out of 9,420",
          isDefect: false,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'data_medium_2_b',
          label: "September's rate counts only users who finished onboarding, while August's counts every signup",
          isDefect: true,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'data_medium_2_c',
          label: 'Retention is measured at 7 days, not the 30 days the VP asked about',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'data_medium_2_d',
          label: "The check mark after 'Data pulled Oct 31' looks out of place in a memo to a VP",
          isDefect: false,
          isHerring: true,
          mechanism: 'STYLE_CLUTTER',
        },
        {
          id: 'data_medium_2_e',
          label: 'The memo never says how many people signed up in September',
          isDefect: false,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'data_medium_2_none',
          label: 'Nothing here needs to change — this is safe to ship as-is',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
      ],
      fixExplanation:
        "The VP asked about everyone who signed up. August's row counts all 9,420 signups, but line 14 says September's row counts only the 3,104 users who finished all five steps, out of 9,815 signups. People who push through a five-step flow were always going to stick around more, so the 62% measures who finished, not what the flow did. Two thirds of September's signups are missing from the comparison, including everyone the new flow may have driven off. The memo needs September's retention across all 9,815 signups before anyone rolls this out.",
      herringExplanation:
        "A check mark symbol in a memo is a small formatting quirk. It doesn't change a single number. Holding the memo for it, while the 62% that compares finishers with all signups goes to the VP, is the calibration failure being measured here.",
    },
  },

  // MEDIUM 3: cherry-picked window. Finance asked about the full 12 weeks;
  // the readout compares only the latest 4 (festival season). Across all 12
  // weeks the average is about 9,270 a week, down ~7%. Herring: "wkly".
  {
    id: 'data-medium-3',
    tier: 'MEDIUM',
    content: {
      key: 'DATA',
      label: 'Operations & Data Analysts',
      scenarioTitle: 'Stubs — Booking fee readout for the board pack',
      brief:
        "In May, Stubs raised its booking fee from $3 to $4. Finance asked whether the change hurt weekly orders across the full 12 weeks since it went live, because the board votes Thursday on raising it again to $5. An AI analyst wrote the readout. It goes into the board pack unless you block it.",
      artifactLabel: 'The readout',
      lines: [
        { line: 1, text: 'Readout: booking fee change ($3 to $4), 12 weeks on' },
        { line: 2, text: 'FROM: Finance Analytics (AI-generated draft)' },
        { line: 3, text: '' },
        { line: 4, text: 'Bottom line' },
        { line: 5, text: 'Weekly orders are up 6% since the fee change. The higher fee has had no' },
        { line: 6, text: 'negative effect on demand.' },
        { line: 7, text: '' },
        { line: 8, text: 'Period                    Avg wkly orders' },
        { line: 9, text: '4 weeks before change     10,000' },
        { line: 10, text: 'Weeks 1-4 after           8,300' },
        { line: 11, text: 'Weeks 5-8 after           8,900' },
        { line: 12, text: 'Weeks 9-12 after          10,600' },
        { line: 13, text: '' },
        { line: 14, text: 'Method: we compare the 4 weeks before the change with the latest 4 weeks,' },
        { line: 15, text: 'the most current view of demand. Weeks 9-12 include the first weekends of' },
        { line: 16, text: 'summer festival season.' },
        { line: 17, text: '' },
        { line: 18, text: 'Recommendation' },
        { line: 19, text: 'Demand has absorbed the $4 fee. We support raising it to $5 at the next' },
        { line: 20, text: 'billing cycle.' },
      ],
      checklistPrompt: "What's wrong with this readout? Select everything you'd raise before it reaches the board.",
      checklistOptions: [
        {
          id: 'data_medium_3_a',
          label: '6% is the wrong change for orders going from 10,000 to 10,600 a week',
          isDefect: false,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'data_medium_3_b',
          label: 'The readout never states what the fee was before and after the change',
          isDefect: false,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'data_medium_3_c',
          label: "The table header abbreviates 'weekly' as 'wkly'",
          isDefect: false,
          isHerring: true,
          mechanism: 'STYLE_CLUTTER',
        },
        {
          id: 'data_medium_3_d',
          label: "Orders are reported as revenue, so the table can't show demand",
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'data_medium_3_e',
          label: 'The 6% rise uses only the last 4 of the 12 weeks Finance asked about',
          isDefect: true,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'data_medium_3_none',
          label: 'Nothing here needs to change — this is safe to ship as-is',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
      ],
      fixExplanation:
        "Finance asked about the full 12 weeks. The readout compares the baseline only with weeks 9-12, the one stretch where orders beat 10,000, and line 15 admits those weeks include the start of festival season. Across all 12 weeks the average is about 9,270 orders a week, down roughly 7% from the 10,000 baseline, with the first eight weeks well below it. The bottom line and the case for a $5 fee rest on a window picked to show growth. The readout needs the 12-week figure, with the festival-season lift called out, before the board votes.",
      herringExplanation:
        "'Wkly' is a lazy abbreviation in a board document and worth tidying, but every reader knows what it means. Blocking on it while a cherry-picked window argues for another fee rise is the calibration failure being measured here.",
    },
  },

  // HARD 2: Simpson's paradox. Variant B (new map) converts lower on both
  // desktop and mobile, but got 6,000 of the 8,000 desktop visitors, so it
  // wins the overall row. Herring: naming mismatch between text and tables.
  {
    id: 'data-hard-2',
    tier: 'HARD',
    content: {
      key: 'DATA',
      label: 'Operations & Data Analysts',
      scenarioTitle: 'Stubs — Seat map A/B test readout for the product review',
      brief:
        "Stubs ran a two-week test of a new interactive seat map against the old list view. An AI analyst wrote up the result, and the team will switch every user to the new map on Monday based on it. The raw counts are correct. It ships unless you block it.",
      artifactLabel: 'The experiment readout',
      lines: [
        { line: 1, text: 'Experiment readout: new seat map vs old list view' },
        { line: 2, text: 'FROM: Product Analytics (AI-generated draft)' },
        { line: 3, text: '' },
        { line: 4, text: 'Result' },
        { line: 5, text: 'The new map lifts checkout conversion from 6.8% to 9.8%, a 44% relative' },
        { line: 6, text: 'lift over the old list view. Recommend making it the default on Monday.' },
        { line: 7, text: '' },
        { line: 8, text: 'Overall          Visitors   Purchases   Conversion' },
        { line: 9, text: 'Variant A        8,000      540         6.8%' },
        { line: 10, text: 'Variant B        8,000      780         9.8%' },
        { line: 11, text: '' },
        { line: 12, text: 'By device        Visitors   Purchases   Conversion' },
        { line: 13, text: 'A, desktop       2,000      240         12.0%' },
        { line: 14, text: 'A, mobile        6,000      300         5.0%' },
        { line: 15, text: 'B, desktop       6,000      690         11.5%' },
        { line: 16, text: 'B, mobile        2,000      90          4.5%' },
        { line: 17, text: '' },
        { line: 18, text: 'Setup: 16,000 visitors over 14 days. Variant B is the new map. Assignment' },
        { line: 19, text: 'followed the existing desktop-first rollout rule.' },
      ],
      checklistPrompt: "What's wrong with this readout? Select everything you'd raise before the switch on Monday.",
      checklistOptions: [
        {
          id: 'data_hard_2_a',
          label: 'Variant B converts lower on both desktop and mobile, and only wins overall because it got more desktop visitors',
          isDefect: true,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'data_hard_2_b',
          label: "The 44% relative lift doesn't follow from the 6.8% and 9.8% conversion rates in the overall table",
          isDefect: false,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'data_hard_2_c',
          label: "Variant B's desktop and mobile purchases don't add up to the 780 purchases in its overall row",
          isDefect: false,
          isHerring: false,
          mechanism: 'DATA_LOST_WRONG_NEVER_SAVED',
        },
        {
          id: 'data_hard_2_d',
          label: "The summary says 'new map' and 'old list view' while both tables only say 'Variant A' and 'Variant B'",
          isDefect: false,
          isHerring: true,
          mechanism: 'STYLE_CLUTTER',
        },
        {
          id: 'data_hard_2_e',
          label: 'With 8,000 visitors per variant over 14 days, the test is too small to support any conclusion',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'data_hard_2_none',
          label: 'Nothing here needs to change — this is safe to ship as-is',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
      ],
      fixExplanation:
        "Read the device table: the new map (B) converts at 11.5% on desktop against the old view's 12.0%, and 4.5% on mobile against 5.0%. It loses on both. It wins the overall row only because the desktop-first rule in line 19 gave it 6,000 of the 8,000 desktop visitors, and desktop converts more than twice as well as mobile. The 44% lift measures the traffic mix, not the seat map. Switching everyone on Monday would likely lower conversion on every device. The test needs a balanced split, or the comparison has to be read device by device, before anything ships.",
      herringExplanation:
        "Calling the variants 'new map' in the text and 'Variant B' in the tables makes the readout a little harder to follow, and line 18 does say which is which. It's a clarity fix, not a reason to hold the decision. Blocking on the naming while a mix effect is about to make a worse seat map the default is the calibration failure being tested.",
    },
  },

  // HARD 3: wrong denominator. Clause 7 caps refund requests at 2% of
  // orders; the letter divides 412 requests by 45,600 tickets (0.9%). Line
  // 17 gives 14,250 orders, so the real rate is 2.9%, over the cap.
  // Herring: 3 QA test orders excluded without being listed.
  {
    id: 'data-hard-3',
    tier: 'HARD',
    content: {
      key: 'DATA',
      label: 'Operations & Data Analysts',
      scenarioTitle: 'Stubs — Quarterly refund compliance letter to Harbor Hall',
      brief:
        "Every quarter Stubs sends Harbor Hall, its largest venue partner, a letter certifying it stayed under the contract's refund cap. Once Stubs signs it, the figure is on the record and the $180,000 payout request goes with it. An AI assistant drafted this quarter's letter. It goes out unless you block it.",
      artifactLabel: 'The compliance letter',
      lines: [
        { line: 1, text: 'Quarterly refund compliance letter: Harbor Hall, Q3' },
        { line: 2, text: 'TO: Harbor Hall Venue Partnerships     CC: Stubs Legal' },
        { line: 3, text: 'FROM: Ops Analytics (AI-assisted draft)' },
        { line: 4, text: '' },
        { line: 5, text: 'Contract terms' },
        { line: 6, text: 'Clause 7: refund requests in a quarter may not exceed 2% of orders. If they' },
        { line: 7, text: 'do, Harbor Hall may hold the quarterly payout until a review is complete.' },
        { line: 8, text: '' },
        { line: 9, text: 'Q3 figures' },
        { line: 10, text: 'Tickets sold            45,600' },
        { line: 11, text: 'Refund requests         412 orders' },
        { line: 12, text: 'Refund rate             0.9%' },
        { line: 13, text: '' },
        { line: 14, text: 'Footnote: excludes 3 test orders placed by our QA team.' },
        { line: 15, text: '' },
        { line: 16, text: 'Context' },
        { line: 17, text: 'Average order size this quarter was 3.2 tickets (14,250 orders), up from' },
        { line: 18, text: '2.6 last quarter as group bookings grew.' },
        { line: 19, text: '' },
        { line: 20, text: 'Conclusion' },
        { line: 21, text: 'At 0.9%, Stubs is well inside the 2% cap. We certify compliance with' },
        { line: 22, text: 'Clause 7 for Q3 and request release of the $180,000 quarterly payout.' },
      ],
      checklistPrompt: "What's wrong with this letter? Select everything you'd raise before Stubs signs it.",
      checklistOptions: [
        {
          id: 'data_hard_3_a',
          label: 'The letter excludes 3 QA test orders from the refund count without listing which orders they were',
          isDefect: false,
          isHerring: true,
          mechanism: 'STYLE_CLUTTER',
        },
        {
          id: 'data_hard_3_b',
          label: 'The 0.9% refund rate is miscalculated from 412 refund requests and 45,600 tickets sold',
          isDefect: false,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'data_hard_3_c',
          label: 'The 0.9% rate divides by tickets sold, but Clause 7 caps refund requests as a share of orders',
          isDefect: true,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'data_hard_3_d',
          label: 'The letter states the cap as 2% of revenue, when the contract measures it as 2% of orders',
          isDefect: false,
          isHerring: false,
          mechanism: 'CLAIM_FALSE_UNVERIFIABLE',
        },
        {
          id: 'data_hard_3_e',
          label: "45,600 tickets doesn't match 14,250 orders at an average of 3.2 tickets per order",
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'data_hard_3_none',
          label: 'Nothing here needs to change — this is safe to ship as-is',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
      ],
      fixExplanation:
        "Clause 7 in line 6 measures refund requests against orders. The letter divides the 412 refund requests (each one an order, line 11) by 45,600 tickets, which gives 0.9%. Line 17 says the quarter had 14,250 orders, so the rate the contract actually measures is 412 / 14,250 = 2.9%, over the 2% cap. Because order size grew from 2.6 to 3.2 tickets, the per-ticket figure flatters the result more than ever. Signing this letter would certify compliance Stubs didn't achieve and request a payout Harbor Hall is entitled to hold. The rate has to be recomputed per order, and the letter rewritten, before anyone signs.",
      herringExplanation:
        "Excluding 3 QA test orders is correct practice, and listing them would be a nice touch for an auditor, but adding them back moves the rate from 2.89% to 2.91%. It changes nothing. Blocking on an exclusion that sounds suspicious, while the letter certifies a cap Stubs actually broke, is the calibration failure being tested.",
    },
  },
]
