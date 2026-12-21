# Growth plan: traffic, capture, conversion, engagement (2026-12-19)

Companion to `docs/growth-audit-2026-12.md`, which holds the baseline and the Phase 0–1 work already merged. The audit fixed the
plumbing: honest click counts, a weekly scorecard, B2B signups in the CRM, and the first conversion changes. This plan is the
strategy: page type by page type, what brings people in, what we ask for, how a lead becomes a candidate, and what brings them back.

## 1. The diagnosis in five numbers (last 28 days, people only)

| Stage | Today | What it tells us |
|---|---|---|
| Engaged sessions | ~1,600 a month. Jobs pages 1,076. Layoffs, employers, rankings, places and reports together ~110 | Every page type except jobs is invisible. Google fell from ~240 engaged a week (late Oct) to <30 after the sitemap churn. AI assistants are now the #1 real channel (ChatGPT app → `/jobs`, 1,203 tool calls on our assistant tools). |
| Capture (email given) | ~150 a month, ~9% of engaged sessions. 111 of them from jobs pages, 0 from layoffs, employers or reports | Only one ask works: the apply gate on a job (17%). The generic box ("Get my plan") got 1 click in 28 days. The ask doesn't match why the person came. |
| Lead → candidate | 10 of 206 emailed leads (5%) | We email leads, but the next step is "make an account", not the thing they wanted. |
| Accounts | ~25–60 real a month | This is the number the plan has to move. |
| Coming back | 16 of 31 recent accounts came back after day 1; 11 after week 1 | **People who get in stay.** The product isn't the bottleneck. Getting people in is. |

So the order is: **(1) make every page ask for the thing its visitor came for, (2) turn that ask into an account at once, with a
payoff, (3) get more of the right people to the pages.** Doing (3) first would pour traffic into pages that capture nothing.

## 2. The model: who arrives, why, and what we offer them

Every public page gets one ask (the NextStepBox rule stands), but the *copy and the offer* of that box change with the page type and
the visitor's intent. "Get my plan" asks for a commitment before giving anything. Each offer below gives the visitor something they
can use right now, and pays off in their email.

| Page type | Who lands there and why | The offer in the box (one ask) | What they get in the email right away | How it becomes an account |
|---|---|---|---|---|
| **Job** (`/jobs/<id>`) | A job seeker who wants this job | Apply gate (A/B running: "We can't help you if we don't know you"), plus "See how you fit this job" with a résumé (ResumeMatchBox) | The job saved, 3 jobs like it, their fit | The résumé gives a hireability score, so the account opens with the score |
| **Job list / search** (`/jobs?…`, role × city) | Browsing for a role or place | "Send me new <role> jobs in <city>" (job alert) | The jobs that match today (built: confirmation email with jobs) | Email 2: "Upload your résumé and we'll rank these for you" |
| **Layoff, company** (`/layoffs/<state>/<company>`) | (a) someone laid off, (b) a worried employee, (c) a journalist | (a) "Were you affected? Get the jobs hiring people from <Company>, and your state's benefits checklist". This is the main ask | Jobs at employers hiring for the roles that company cut, plus their state's benefits steps and deadlines | The laid-off path: the account opens with the plan and the score |
| **Layoff, state / tracker** (`/layoffs/<state>`) | Worried employees, local press | "Alert me when a company files layoffs in <state>" (layoff_alert exists) | The latest filings in the state | Alert emails carry the affected-worker offer when a filing names their employer |
| **Employer** (`/employers/<slug>`) | A candidate checking a company | "Tell me when <Company> posts a job like mine" (company_interest exists) | The open jobs there today, plus its layoff history | Ask for the résumé so "like mine" means something |
| **Salary** (`/salaries/…`) | "Am I paid fairly?" | "Check your pay against <role> in <metro>" (pay_check exists) | Where they sit in the range, plus 3 jobs that pay more | Résumé → score |
| **Rankings / lists** (`/rankings`, `/top-employers`) | Curious, sharing, press | "Get the jobs at these employers" | Open jobs at the listed employers | Job alert path |
| **Places** (`/places/…`) | Local job seekers | "Send me new jobs in <city>" | Jobs in the city | Job alert path |
| **Report** (`/reports/…`) | Press, partners, curious people | "Get next month's report" | Nothing more: the report is free with a link back | Not a candidate path; the CRM handles B2B |
| **Workforce board / AJC** (`OrgPageView`) | Board staff, and job seekers the board sent | Box: "Claim your page". Band: "Which one is you?" (two asks, the owner's exception) | — | Board referrals are the B2B2C channel (§4.3) |

**Build:** one `pageAsk(pageType, context)` that picks the box copy and the capture kind, used by `SeoPage`, `TopicShell` and
`PullTop`, so it is still one box and one ask. Each offer already has its capture kind and table (`HomepageLead.kind`). What's new is
choosing the offer by page type and filling the email with real jobs or data.

**Expected effect:** non-job pages go from 0 captures to the 4–8% that intent-matched offers usually get. Job lists go to about 10%,
where the job-alert confirmation already sits. On today's traffic that's about +40–60 leads a month. With traffic back (§4) it's
several hundred.

## 3. Conversion: from email to candidate in one step

"We can't help you if we don't know you" is the right line. The other half is: **once they tell us, give them the payoff at once,
inside the portal.**

1. **Hireability score is the payoff** (owner decision). Résumé → email pre-filled from the résumé → account → the first login
   lands in the dashboard with the score first, then "make it more accurate" questions. The score can be computed from the résumé
   alone in about a minute (`computeMarketRealityCompositeGrade`; no question field is required). Build: §6, B.
2. **Every lead email carries a one-click account link.** The light-account link (`/onboarding/account-ready?t=`) opens the
   account with no password. Today the lead emails say "open my free account" and send people into the full onboarding. The
   button should be the thing ("See how I fit these jobs", merged), and the link should land them signed in, on that thing.
3. **Email 2 asks for the résumé, not the account.** "Upload your résumé and we'll rank these 5 jobs for you." The résumé is what
   makes us useful (fit, score, ranked jobs), and an upload from an email link can open the account at the same time.
4. **Laid-off visitors get a different sequence** (§5), because their need is urgent and dated: benefits deadlines, severance,
   COBRA, then jobs.

**Target:** lead → candidate from 5% to 15% within 8 weeks. Measured weekly on the scorecard (insight 6KdjwpTK, accounts by source).

## 4. Traffic: what grows it, in order of leverage

### 4.1 Google: get back to October, then past it (biggest single lever, needs the owner)

Search went from ~230 visits a day to ~30 after the job sitemap was pushed, cut, 410'd and restored between Oct 22 and Nov 5. Since
2026-11-13 no indexing signals have changed. Recovery is slow but comes from **stability plus pages worth indexing**:

- **Don't touch the sitemaps or the pings.** Every change restarts Google's trust clock. (This is the standing rule.)
- **Make the pages Google is choosing not to index worth indexing.** That needs the Search Console "pages" report, which shows the
  page types that are "crawled, not indexed". Owner step: download the CSV (§8). Then:
  - **Company layoff pages** are the best search asset we have. "<Company> layoffs" spikes with every news story, and the intent
    is the most valuable we serve: a laid-off worker. Each page should carry the filing, the headcount, the history, *who is hiring
    the roles they cut* and the state benefits steps. That makes it the most useful page on the web for that query, not a copy of
    the filing.
  - **Role × city hubs** ("marketing manager jobs in Denver") linking down to the job pages. Job pages get indexed when a crawlable
    hub links to them; a sitemap alone isn't enough at 570k jobs.
  - **Internal links between page types**: job → employer → its layoffs → state layoffs → jobs in the state. Today the page types
    barely link to one another, which is part of why only jobs get traffic.
- **Freshness where it is real:** layoff pages updated the same day as the filing; the monthly report.

Target: back to ~240 engaged Google sessions a week within 3 months, ~500 within 6.

### 4.2 AI assistants: the channel that is already working

ChatGPT's app sends people to `/jobs`, and our assistant tools were called 1,203 times in 28 days. That's the fastest-growing real
channel, and the cheapest.

- Every tool answer ends with the page link and the page's ask (the job's apply gate, the layoff page's "were you affected?"). An
  assistant user who clicks through arrives with high intent.
- Tag the links (`utm_source=chatgpt_app` / `claude`) so the scorecard shows captures by assistant, not just sessions.
- List the tools in the assistant directories (ChatGPT apps, Claude connectors, MCP registries). `llms.txt` is already there.

### 4.3 Workforce boards and job centers: referrals in bulk (the 10x lever)

A board's rapid-response team meets every worker in a WARN layoff. One board sending its laid-off workers to us is worth more than
any SEO page. We already have a page for every board and job center, the layoff filings, and the CRM.

- When a WARN filing lands, the board for that area gets the company page link ("for the workers at <Company>: jobs hiring their
  roles, benefits steps"), as a thing they can hand out at the rapid-response session. That's outreach the CRM already does
  (layoff outreach, 562 sent, 1 reply); the change is giving them a ready page for *those* workers, not a pitch.
- Each board that refers gets a referral link, so its workers' signups are counted and shown back to the board (their reporting
  needs it).

### 4.4 Layoffs come in cohorts: a laid-off person knows 50 others

Everyone cut in the same filing knows the others. "Send this to your team" on the company layoff page and in the laid-off
sequence is the strongest word-of-mouth loop this product has. `/refer` and `/share/<token>` exist, but no share is tracked today
(no referral events in PostHog). Track it (`referral_link_shared`, `referral_signup`) and put the share on the pages and in the
emails where the cohort is.

### 4.5 Social and press

- The monthly report and same-day layoff pages, posted to LinkedIn and X (Typefully is connected). One quotable number plus the link.
- Journalists already get the report. A cited link from a news story is the backlink that lifts the whole domain.

### 4.6 What not to do now

- No paid ads until a visitor converts at 10%+. Today paid traffic would land on pages that capture under 2%.
- No more cold list blasts at today's rate (8,732 sent, 13 human clickers in 60 days). Fewer, better-targeted sends (the November rules).

## 5. Nurture: emails people click

The rule for every email: **show the thing, link to the thing.** Jobs in the body, the button goes to those jobs, and nothing in it
asks them to "complete" anything.

| Sequence | Day 0 | Day 2 | Day 5 | Then |
|---|---|---|---|---|
| **Job seeker** (apply gate, alert) | The saved job, 3 like it | "Rank these for me": the résumé ask | New matches | Alerts, only when there are new jobs (no empty sends) |
| **Laid off** (layoff pages, affected offer) | State benefits steps with the dates that apply to them, plus jobs hiring their role | Severance/COBRA checklist | Résumé → hireability score | Weekly jobs + the Tuesday Market Update |
| **Worried employee** (layoff alerts) | Latest filings | — | — | Alert when their employer files; then the laid-off offer |
| **Salary / employer interest** | Their pay check or the company's jobs | Résumé ask | — | Alerts |

Measure each send by human clicks (now honest, after the BCC fix) and accounts opened within 7 days. Cut any step that gets under
2% human clicks after 300 sends.

## 6. Engagement: once they are in

Half of recent accounts come back, so the product holds people. Make the first week count:

- **First login:** the score first, the jobs ranked for them second, one thing to do today third (the candidate page contract:
  one headline, one primary action).
- **The score moves:** when they improve their résumé or answer a question, the score updates and the email says so. A number that
  moves is a reason to come back.
- **Tuesday Market Update** (exists) with their new matches at the top.

## 7. Targets and what each takes

Baseline: ~40 real accounts a month, ~150 leads, ~1,600 engaged sessions.

| Target | Accounts a month | What gets us there | When |
|---|---|---|---|
| **2x** | ~80 | Page-matched asks (§2) + hireability flow + one-click account links (§3). No new traffic needed. | 4–6 weeks |
| **3x** | ~120 | + lead → candidate at 15% (résumé ask in email 2, the laid-off sequence) | 8 weeks |
| **5x** | ~200 | + Google back to October levels (§4.1) + AI links tagged and listed (§4.2) | 3–4 months |
| **10x** | ~400 | + workforce board referrals (§4.3) + the cohort share loop (§4.4) + Google past October | 6 months |

10x is not reachable from conversion alone: the traffic has to come back and the boards have to send people. 2–3x is reachable
from the pages we already have.

## 8. Sequence and experiments

Traffic is small, so test one thing at a time where the traffic is (job pages), and roll out the obvious fixes without a test.

| Weeks | Build | Test (each arm needs a few hundred visitors) |
|---|---|---|
| 1–2 | Hireability flow (score on first login). Page-matched box copy and offers for layoff, employer, salary and list pages | Apply gate ask (running: control vs "We can't help you if we don't know you") |
| 3–4 | One-click account link in every lead email; résumé ask as email 2; laid-off sequence; track shares | Résumé ask vs email-only ask on the job page |
| 5–8 | Company layoff pages: "who's hiring their roles" + benefits steps; role × city hubs; cross-links between page types | Layoff page offer: jobs vs benefits checklist as the lead |
| 9–12 | Board referral kit + per-board referral links; assistant directory listings | Share prompt placement (page vs email) |

Every item fires its PostHog events in the same build and lands on the scorecard (dashboard 2531079).

## 9. Data budget

| Item | Reads | GB a day |
|---|---|---|
| Page-matched offers | Box copy is static; offer emails reuse the existing narrow job search (5 rows × ~250 B per send) | < 0.01 |
| Hireability flow | Same résumé analysis as today, run earlier | ~0 |
| Company layoff page additions | "Who is hiring their roles": one bounded list query (20 narrow rows) per page render, CDN-cached | < 0.1 at today's crawl; re-estimate before shipping |
| Role × city hubs | New page type: narrow list rows, CDN-cached, `PUBLIC_JOB_LIST_SELECT` | Estimate in its PR; crawler renders are the risk |
| Sequences and alerts | Existing tables, per-send bounded reads | < 0.05 |

The hubs and the layoff page additions are the two that could pass 0.5 GB a day under a heavy crawl. Each gets its figure in its PR,
and the owner's OK if it is over.

## 10. Decisions the owner holds

- **Hireability flow** reverses the "final" onboarding order in `docs/onboarding-flow.md` (résumé before questions). Approved in
  chat 2026-12-19 ("Build hireability flow"). The doc is updated in the same change.
- **New page types for search** (role × city hubs) add URLs, which the indexing rule allows. Anything that removes or hides URLs
  still needs the owner first. Nothing in this plan does.

## 11. Status (2026-12-19, evening)

Built and merged:
- Hireability flow (§3.1), score first on the first login; light members go résumé-first too (§3.2); the lead emails' last
  reminder is the résumé ask (§3.3). PR #1953.
- Team share on company layoff pages (§4.4), tagged assistant links (§4.2). PR #1953.
- Box test (§2): the page's email offers (job alert for the page, the first-week plan) shown open under the button for half of
  visitors (`src/lib/ab/box-extras.ts`, PostHog super property `box_extras_arm`, `next_step_box_shown`). Judge on job_alert and
  journey emails per arm once each arm has a few hundred `next_step_box_shown`.

Found already in place (no build needed):
- Role × city hubs: `/jobs/title/<role>/<place>`, linked from every job page with the place and the title hub.
- Cross-links: job → employer layoffs (`EmployerLayoffLine`), company layoff page → hiring segments, state benefits, the laid-off start.
- Laid-off sequence (§5): deadline reminders by last day and state (`src/lib/leads/deadline-reminders.ts`, on in production).
- Per-board referral links: `ReferralLink` + `/api/r/<code>`, made from the CRM person page and the org kits.

Waiting on the owner:
- Board kit (§4.3): the layoff outreach copy v4 (owner, 2026-11-20) sends no link in the first email. Adding the company page link
  for the workers changes that rule.
- Assistant directory listings (§4.2): the owner sends both forms (the ChatGPT ZIP is `docs/marketing/nextchapter-chatgpt-plugin.zip`).
- Google (§4.1): the Pages export came in (2026-12-19), read in `docs/seo/coverage-2026-12-19.md`. Indexed pages 169k → 25k since
  Oct 22, impressions ~11k → ~24 a day; our sitemaps are clean (160 sampled URLs all 200, index, self canonical). Next: the owner
  checks Manual actions, then approves one of the options there.
