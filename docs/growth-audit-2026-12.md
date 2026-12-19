# Growth audit and plan: traffic, leads, candidates, recruiters, B2B (2026-12-19)

Audit first, plan second. Nothing was changed to produce this. Figures are from production (Supabase, read-only aggregates) and
PostHog, last 28 days unless stated. "Engaged" = a session with 2+ pageviews or 15+ seconds, our proxy for a real person.

## 1. Where we stand (the honest baseline)

### Traffic: most of what PostHog counts is not people

| Channel (28 days) | Sessions | Engaged | Read |
|---|---|---|---|
| Direct | 46,006 | 712 | ~98% bots posing as browsers (1 pageview, 3 s average) |
| AI (ChatGPT app, chatgpt.com, meta.ai) | 1,154 | 720 | **Our #1 real channel.** 1,088 land on /jobs; avg 111 s |
| Organic search | 491 | 59 | Google 360, Bing 91. 6 of Google's 360 saw a second page |
| Referral | 134 | 63 | Mostly our own subdomains |
| Email | 34 | 24 | |
| Social | 17 | 7 | |

So the real base is **about 1,600 engaged sessions a month**, and AI assistants bring more of them than Google. Weekly human
pageviews swing from 3k to 32k on bot waves, so raw pageviews are not a usable KPI. `org_claim_page_viewed` fired 662k times for
45k "people" with zero engaged sessions: the workforce-board, job-center and economic-development pages are read by crawlers, not people.

### Capture: what turns a visitor into an email

| Ask (28 days, engaged people) | Shown | Gave email | Rate |
|---|---|---|---|
| Apply gate (job page, before going to the employer) | 489 | 81 | **17%** (147 skipped) |
| Résumé match box | 878 shown, **99 uploaded and got a score** | 12 | 12% of people who already uploaded |
| Exit-intent modal | 556 | 20 | 3.6% |
| Save-job box | 26 | 3 | |
| NextStepBox (the one registration ask on public pages) | ~1,300 nav CTAs shown | **1 click, 15 expands** | ~0% |
| Job alert, double opt-in | Nov 303 / Dec 186 signups | 37 / 32 confirmed | **12–17%**. The confirm step loses 83–88% |

Emails captured per month (all kinds): about 250 to 400. Real accounts (excluding seeded sample and system profiles): **25 in Oct,
59 in Nov, 32 so far in Dec**. The 479 / 792 "new profiles" a raw count shows are seeded data. Half of real signups have no lead source.

The assessment funnel: 37 starts → 11 `account_created` → 4 `lead_became_member` (a lead turned member) in 28 days. The account
(email + password) is asked for at step 6, before the result at step 7.

### Nurture: does anyone click these emails? (your screenshot)

Lead lifecycle emails since Oct 28: **399 sends to 206 people. 9 sends were clicked by something slower than a mail scanner (2.3%).
10 of the 206 now have an account.** The "Three more like the one you saved" reminders: 39 sent, 2 clicked after the first two
minutes. Some of those may be **you**: every live send is BCC'd to your inbox with the *same* tracked links and open pixel, so your
reads and clicks count as the lead's. That is also why opens read ~90%. Open rate on these emails means nothing today.

What does get clicked is jobs: `lead_email_job_clicked` 12 times, `light_account_opened` (the "Open my free account" button) twice.
People click a job, not the account.

Untracked entirely (nobody can tell if they work): job-alert digests (job links carry no UTM), layoff-alert digests, deadline reminders,
the weekly newsletter, the journey plan, guide delivery, alert confirmations. The CRM click and open routes have no bot filter.

List email (last 60 days): 8,732 sent, **13 human clickers (0.15%)**, 4 replies, 120 bounces. Layoff outreach: 562 sent, 1 reply (no
link by design).

### Recruiters and B2B

- Inbound B2B: 5 contact forms in November, **0 in December, 0 page claims, 1 recruiter signup** since September, 3 recruiter-interest asks.
- Recruiter signup, talent (employer) signup, /submit-search and the workforce demo **never reach the CRM or your inbox**. The demo
  requester's email sits only in the demo institution's JSON.
- B2B today is outbound only (layoff outreach, RFP contacts, list email), and it is not producing replies.

### Five root causes

1. **We ask for commitment before giving value.** "Open my free account", account-before-result in the assessment, double opt-in
   on alerts. Where we give value first (résumé score, apply gate tied to a job), people engage.
2. **The one registration ask is generic.** The navy box gets ~0 clicks. The asks that convert are tied to what the person is doing
   on the page (a job, a résumé).
3. **Google has stopped sending people.** 13 sessions a day, almost none engaged (indexed pages fell from ~165k to ~40k after the
   October–November sitemap changes). The AI channel is growing on its own.
4. **We cannot measure email.** BCC pollution, no bot filter, half the emails untracked. Every decision so far was made blind.
5. **B2B has no demand engine.** Org pages get no human readers, and B2B signups are invisible to the CRM.

## 2. The plan

The principle, in your words: **"We can't help you if we don't know you."** Each ask has to say what we will do for the person
the moment they tell us who they are, and do it on the spot.

### Phase 0, week 1: measure honestly (prerequisite, small)

1. Stop counting your BCC copy: send the BCC copy without tracked links and pixel (or stop the BCC; your call).
2. Add the bot filter used by the mailing tool (`MailingClickEvent.bot`) to `/api/crm/outreach/click` and `/open`, and fire a PostHog
   event (`lead_email_link_clicked { variant, step, linkKind }`) from them.
3. Track clicks on job-alert and layoff-alert digests, the newsletter, the journey plan and confirmations (same tracked-link path).
4. File recruiter signup, talent signup, /submit-search and workforce-demo requests in the CRM with an admin alert.
5. One weekly scorecard (an admin page or the Monday email) with only these numbers: engaged sessions by channel, emails captured
   by ask, confirmed alerts, accounts by source, human email clicks, B2B inbound. Data use: aggregates only, under 0.05 GB a day.

### Phase 1, weeks 2–6: convert the traffic we already have (target 2x accounts, ~90 a month)

| Change | Why (data) | Expected |
|---|---|---|
| **Résumé match: show the score free, ask the email for the gaps and the three closest jobs.** "We can't help you if we don't know you: where should we send your gaps?" Pre-fill the email the résumé already contains (they still confirm it) | 99 uploaded, 12 gave email | 12 → 40+ a month |
| **Apply gate A/B on the ask** (one variable): current copy vs "We can't help you if we don't know you. Tell us where to send jobs like this one." | Highest-traffic ask, 17% | 17% → 22–25% |
| **Job alerts: send the first digest right away**, with the confirm button inside it ("Keep these coming"), instead of a bare confirm email | 83–88% never confirm | 2–3x confirmed alerts |
| **Every nurture email jobs-first.** The account button becomes "See how you fit these" and opens the light account on that job | Jobs get clicked; the account button got 2 clicks | 2x email clicks |
| **Replace the generic NextStepBox copy with the page's own job ask** on job-heavy pages ("Jobs like these, ranked for you: tell us who you are") | 1 click in 28 days | Measurable at all |
| **Exit modal**: show it only to people who viewed 2+ jobs, with their viewed jobs in it | 3.6% | 6–8% |

Conflicts to flag: the navy-box change stays one ask per page (house rule). Moving the account after the result in the assessment
conflicts with `docs/onboarding-flow.md` ("decided and final"), so it is **not** in this plan unless you reopen it. It is the single
biggest drop (37 → 11).

### Phase 2, months 2–3: grow the channel that works, AI assistants (target 3x)

- The ChatGPT app / MCP (`mcp_tool_called` ~1,200 in 28 days) already drives most real visitors to job pages. Make every tool answer
  link to a page that carries the save/apply ask, with UTM per tool, so we know which tool produces leads.
- Add the tools people ask AI for and we have unique data on: "is my employer laying people off", "what does my role pay here",
  "how exposed is my job to AI". The data already exists in the MCP; the answers need a link to the page with the ask.
- Get listed in the ChatGPT and Claude connector directories. Add `llms.txt` and complete JSON-LD on layoffs, salaries and employer pages.
- Expected: AI sessions 1,150 → 3,000 a month.

### Phase 3, months 3–6: make Google send people again (target 5x)

- Pull the Search Console export (admin has it) to see which page types still earn clicks. Then put effort into the pages only we
  have: WARN layoff pages by company and state, employer "hiring vs laying off", salaries, the monthly report. Job pages copy
  aggregators and will not win.
- Make those pages better and faster (unique numbers, a dated summary, internal links), not fewer. **Any change that hides, removes,
  redirects or noindexes URLs, or touches sitemaps or pings, needs your approval first** (house rule), and none is proposed here.
- Earned links: the report and the layoff tracker to journalists, with a quotable stat and a link-back (data free to use with credit).
  Links are what lifts a whole domain.
- Expected: Google 360 → 2,000+ engaged sessions a month by month 6 (slow: Google re-trust takes months).

### Phase 4, months 6–12: distribution through partners (target 10x, ~450 accounts a month)

10x does not come from SEO alone at our size. It comes from organizations that send us their people:
- **Workforce boards, job centers, colleges (B2B2C):** each partner gets a guest link and a co-branded landing page for laid-off
  workers and alumni. One board's rapid-response session can send 50–200 people. This is also the B2B sale, so one motion grows both.
- **Layoff employers:** the outplacement "10 seats" offer on layoff pages, routed to HR contacts we already file.
- **Referral loop:** after a member gets value (a fit score, an interview), ask them to send one colleague from the same layoff.
- **Recruiters come last.** With ~120 real candidate accounts there is nothing yet to sell recruiters. Recruiter capture stays as it
  is (fixed so it reaches the CRM) until the pool passes ~2,000 active candidates.

### B2B lead plan (runs alongside)

- Stop cold mass list email: 8,732 sends for 13 human clicks. Put the time into warm contacts and partner pilots.
- Outbound to workforce boards and colleges leads with what they lack: their region's layoff and hiring numbers from our data
  (true, specific, theirs). Do not quote org-page view counts: those views are crawlers.
- Every B2B inbound (demo, contact, claim, recruiter or talent signup) lands in the CRM the same day with a "Reply today" task.

## 3. Targets

| Monthly | Now | 2x (wk 6) | 3x (mo 3) | 5x (mo 6) | 10x (mo 12) |
|---|---|---|---|---|---|
| Engaged sessions | ~1,600 | 1,800 | 4,000 | 7,000 | 15,000 |
| Emails captured | ~300 | 600 | 900 | 1,500 | 3,000 |
| Real accounts | ~45 | 90 | 135 | 225 | 450 |
| Confirmed alerts | ~35 | 100 | 150 | 250 | 500 |
| B2B inbound | ~2 | 5 | 8 | 15 | 30 |
| Partner orgs sending people | 0 | 0 | 2 | 5 | 15 |

## 4. Data budget

Phase 0–1 add aggregates and small inserts: under 0.1 GB a day together. Jobs in the first alert digest and in nurture emails use the
existing similar-jobs read (narrow rows, `PUBLIC_JOB_LIST_SELECT`), unchanged. Nothing here reads full posting text in a list.

## 5. Status (2026-12-19)

Built (ships in the next batch deploy after merge):

- **Owner copy of lead emails**: a separate copy with plain links and no pixel, instead of a BCC of the lead's tracked message
  (`src/lib/leads/lifecycle/admin-copy.ts`). The BCC had let the owner's reads and clicks count as the lead's, and its account
  button opened the lead's account.
- **CRM click and open routes count people only** (`src/lib/crm/outreach-human.ts`, same rules as the mailing tool) and fire
  `lead_email_link_clicked`.
- **Click tracking on the job, layoff and deadline digests, the weekly newsletter, the journey plan and confirmations**:
  `email_link_clicked { email_kind, link_kind }`, scanners skipped (`src/lib/email/lead-click-link.ts`, `/api/e/lead`).
- **Recruiter, employer, search-firm and workforce-demo signups filed in the CRM** with a "Reply today" follow-up and
  `b2b_lead_filed`.
- **Weekly scorecard**: PostHog dashboard "Growth scorecard (weekly)", emailed Mondays 13:30 UTC.
- **Résumé match**: the email field is pre-filled from the résumé, and the ask says "We can't help you if we don't know you".
- **Apply gate A/B test** on the ask (`ask`: control vs know_you), tile on the scorecard.
- **Follow-up emails lead with the jobs**: the button under the jobs says "See how I fit these jobs".
- **Job-alert confirmation shows the jobs the search finds now**, with "Keep these coming" as the confirm button. Still double opt-in.
- **Exit pop-up** only after 2+ jobs viewed, listing them.

Held: the NextStepBox wording waits for the decision on the Market Reality flow (its button goes there).
