# White Collar Employment Report pipeline

Scripts that produce the data behind the **NextChapter White Collar Employment Report**
(`/reports`) and the **White-Collar Long-Search Index** (`/reports/white-collar-index`).
All figures come from public sources; no NextChapter customer data is used.

## Secrets (`.env.local`)

```
CENSUS_API_KEY=...        # free: https://api.census.gov/data/key_signup.html
SEC_USER_AGENT=NextChapter Research you@yourdomain.com   # a real contact; SEC requires it
```

Both are loaded via Node's `--env-file=.env.local`, the same way the other
project scripts get their secrets.

## `nc_white_collar_index.py` — the White-Collar Long-Search Index

Builds the monthly index from the Census Bureau's Current Population Survey
(CPS) basic monthly public-use microdata and writes the full history to
`public/reports/wc-index.csv`, which the index page reads at build time.

```
npm run report:index                                  # rebuild the whole history from the Census API (needs CENSUS_API_KEY)
npm run report:index-update -- --cps-dir DIR          # monthly: add the new month from public CPS files, no key needed
```

For the monthly update, download the month's public file
(`https://www2.census.gov/programs-surveys/cps/datasets/<YYYY>/basic/<mon><yy>pub.csv`, for example `sep26pub.csv`)
into an empty folder and pass that folder as `--cps-dir`. The script keeps every existing row as it is and adds the
new months. Without `--cps-dir` it asks the Census API (`CENSUS_API_KEY`).

Checks: `python3 scripts/employment-report/test_seasonal.py` (also run by the test suite).

Definitions (fixed month to month):

- **White-collar** = labor-force members whose current or most recent job is in
  Census major occupation group 1 (management, business & financial) or 2
  (professional & related) — CPS `PRMJOCC1` in (1, 2).
- **Labor force** = `PEMLR` 1–4; **unemployed** = `PEMLR` 3–4.
- **Long-term** = unemployed 27 weeks or more (`PRUNEDUR` ≥ 27).
- **Weight** = `PWCMPWGT` (the composite weight BLS uses for labor-force estimates).
- **Headline** = WC long-term unemployed ÷ WC labor force, published as a
  **3-month moving average** and as an **index with the 2019 average = 100**.
- All figures are **not seasonally adjusted** at source; the script adjusts the
  headline rate itself: each month's rate is divided by a fixed monthly factor (the
  average ratio of that calendar month to its year's mean, estimated over 2015–2019
  and 2022–2025 and normalized to 1.0; the table is `SEASONAL_FACTORS` in the script,
  and the report's methodology prints the same factors to three places). Factors are
  re-estimated once a year: run with `--factors refit` to see and use the new ones,
  then update the table. The index is the 3-month average of the adjusted rate over
  the three latest available months, divided by its 2019 mean. **October 2025**
  was not collected during the shutdown; moving averages skip it.
- The output is the file the site reads (`month`, `wc_ltu_rate_pct_nsa`, `_sa`,
  `wc_ltu_rate_3mma_sa`, `wc_index_2019_100`, and the unemployment rate, shares out 27+
  weeks and median weeks, all not seasonally adjusted). `--detail FILE` also writes
  every group and measure.

## `nc_openings_and_aiwashing.py` — monthly companion metrics

Prints JSON with two companion measures:

1. **Senior openings tracker (pilot)** from the local jobs database
   (`$HOME/nextchapter-jobs/data/jobs.db`, public postings only — no member
   data). Compares only sources seen in **both** months so coverage changes
   don't masquerade as market changes.
2. **AI-washing gap** — counts 2026 SEC Form 8-K filings referencing Item 2.05
   (restructuring costs), with and without "artificial intelligence", via EDGAR
   full-text search. Requires `SEC_USER_AGENT`.

```
npm run report:companions -- --month 2026-09 --prev 2026-08 --ytd-start 2026-01-01 --end 2026-09-30
```

## Publishing helpers (TypeScript)

- `npm run report:news` — adds/refreshes the `/news` row for the latest edition
  (idempotent, keyed on `newsSlug`). Requires a database connection.
- `npm run report:indexnow` — pings IndexNow (Bing et al.) with the report URLs
  after a deploy. `npm run report:indexnow -- <url>…` submits specific URLs.

The IndexNow key is served at `public/<key>.txt`; keep `INDEXNOW_KEY` in
`indexnow.ts` in sync with that filename.

## `run-python.mjs`

Small wrapper that runs a Python script with `.env.local` already loaded into
the environment. Not called directly — the `report:index` / `report:companions`
npm scripts use it.

## Early-warning panel (`/reports/early-warning`)

Monthly refresh: `npm run report:early-warning` (U.S. CPS series from 2010 plus the peer-country
file) and `npm run report:ai-layoffs` (needs the database). Outputs land in `public/reports/`
(`us-early-warning.csv`, `early-warning-peers.json`, `ai-layoffs-monthly.csv`) and the page reads
them at build time.

- `nc_early_warning_us.py` — CPS monthly: unemployment, employment rate, long-term share and median
  weeks for all workers, white-collar, graduates 22–27 (bachelor's+), white-collar under 35 and 50+.
- `nc_peer_countries.py` — OECD monthly youth/total unemployment, OECD graduate and duration data,
  IMF GDP growth, Eurostat enterprise AI use (EU) and Census BTOS AI use (U.S.). Python's default
  User-Agent is rejected by OECD and a custom one by the IMF, so the header is set per host. BTOS
  needs `openpyxl`; without it the U.S. AI-use series is left empty.
- The canary test (lead-lag on 12-month changes, 2020-03 to 2022-02 excluded) lives in
  `src/lib/reports/early-warning-analysis.ts`.
- The AI-layoffs series starts October 2026, when the news check began collecting.

## Every edition: standing sections, analyses and questions

Added November 7, 2026 (October edition, versions 1.2 to 1.5). Each monthly edition repeats these; the edition's methodology note
(`data/employment-report/<YYYY-MM>/methodology-note-margins-of-error.md`) documents each one. Editorial rules: balanced (bright spots and
clouds), not political, no claim that AI caused an outcome, no "displacement"/"displaced" in our own wording, month-over-month seasonally adjusted
(and year-over-year where useful), every "larger than" or "differs from" claim tested against a margin or labeled untested, an early-warning section.

**QCEW wage and employment history by workforce area (added Nov 23, 2026).** `scripts/workforce/build-board-wage-history.py` builds
private-sector employment and average annual pay by NAICS sector, 2015 to 2025, for 514 of 560 workforce boards from the public BLS QCEW
annual files (`src/lib/workforce/data/board-wage-history.json`, read through `src/lib/workforce/board-wage-history.ts`; not yet shown on
any page). Each year, download `<year>_annual_singlefile.zip` and `area_titles.csv` from data.bls.gov/cew, export the boards (id, state,
statewide, counties) to JSON, and run the script. Checks: Florida statewide matches BLS's state total (8,814,642 jobs, $72,719 average
pay in 2025). Not included: 16 Massachusetts boards and 10 California city boards (no county list), Connecticut (planning regions
replaced counties), and a few others; see the script's `.skipped.json`.
**CareerOneStop approved-training-provider list (loaded Nov 24, 2026).** `scripts/careers/load-careeronestop-etpl.ts` loads the nationwide
WIOA Eligible Training Provider List from the CareerOneStop Web API into `TrainingProgram` (provider, program, credential, delivery,
state; `fundingSource` WIOA_ETPL). It needs the free API user id and token in the environment (`CAREERONESTOP_USER_ID`,
`CAREERONESTOP_TOKEN`), never in a file. Texas is skipped: it keeps its own TWC list (occupation codes), and the loader only inserts new rows, never changes existing ones. Rows from this load carry no SOC
codes, cost or duration, so they do not feed `programsForOccupation`; filling `socCodes` means querying the API per occupation
(`keyword` = O*NET code, `filterBySource` = Y) and is a follow-up.
**ADP and other payroll-company data.** ADP's National Employment Report and Pay Insights are public, but ADP's license (in its
history download) bars commercial reproduction or re-use without written consent, so we do not store, chart or redistribute ADP's
series. Cite only ADP's published headline figures from its own press release, with attribution and a link, and give BLS's figure next
to it when they differ (October 2026: ADP private payrolls +86,000, professional and business services -27,000, base pay +3.2%, gross pay
+4.7%; BLS payrolls +165,000, professional and business services +70,000). A consent request to ADP is drafted at
`data/employment-report/indicators/adp-license-request-draft.md` (not sent).

**Articles the owner sends to news@ are read for every edition (owner rule, 2026-12-08).** The news@ sweep marks articles that are
useful evidence for the report (`ResearchLibraryItem.forReport`). Before drafting, run `npm run report:articles -- --month <YYYY-MM>`:
it writes `data/employment-report/<YYYY-MM>/owner-articles.md` with every marked article not yet used, plus news@ articles nobody could
route (paywalled pages, failed routing), which need a human read. Read each one, but include it only when it earns its place (owner,
2026-12-08): a compelling, credible figure our own data lacks, or an anecdote or development that supports or sharpens a finding the
edition already makes. Never include one just because it was sent. Cite what is used (outlet and date); for the rest, one line in the
edition log on why it was left out (restates our data, thin, opinion, weak source). Once the edition is drafted, run it again with `--mark-used` so the next
edition does not list them again. Tell the owner in the reply which of their articles the edition used.
The same list carries papers the owner sent to research@ that are academic, published in the last 12 months and judged worthy; the same
bar applies. The rest of the research@ library is background, not report material.

**Grants, policies, retraining money and initiatives we find go into the CRM, and the owner is told what was added.** Owner rule
(2026-11-22). Whenever research for a report turns up a grant, policy, retraining program or funding initiative (a company or
foundation pledge, a state or federal program, a college or union program), do three things: (1) make sure its sponsor or issuer is a
CRM organization (`CrmOrganization`; `orgTypes` from `FOUNDATION`, `FUNDER_GRANT`, `GOVERNMENT`, `UNIVERSITY`, `NONPROFIT`,
`VENDOR`, `WORKFORCE_PROVIDER`, `THINK_TANK`, `MEDIA`), matching an existing row by normalized name before creating one; (2) file a
`CrmActivity` of type `NOTE`, direction `INTERNAL`, on that organization with a subject ("Retraining: <program>") and a body that
says what it is, who it targets (white-collar, blue-collar or both), dollars and people, the source URL and date, and a status line:
**VERIFIED** (the sponsor's own page was read) or **TO VERIFY** (secondary source only), with `sourceRef` set to the source URL so
a repeat does not double-file; (3) when the sponsor's page names the program's contact person, file them too with
`fileRfpContact` (`src/lib/crm/rfp-contacts.ts`): a named person only, their own address only (never info@ or a program mailbox),
affiliated with the sponsor and with the program on their notes (owner, 2026-12-02); (4) say in the reply what was added:
organizations created, notes filed, people added, and anything skipped. This is
the same convention as `src/lib/funding-opportunities/foundations.ts` (nothing marked TO VERIFY is a fact; adding an entry is not
outreach). Media voices (podcasts, writers) are filed the same way as `MEDIA` organizations or people only when the owner asks.
These new sections and every sentence about retraining split blue-collar from white-collar programs; where two sources give different
figures for the same thing, cite both. The new chapter (data centers, AI companies, the public debate, canary data, cities, blue and
white collar) is for the **November 2026 edition and later**, not October.

**Materiality check: every time a new CPS month is run, answer this and tell the owner.** Owner rule (2026-11-21): *does the new CPS
month change the published report materially, enough to need an emergency update or a special report?* Run it right after the CPS
run, before anything else, and put the answer at the top of the reply with the numbers. Steps: (1) pool the edition's months again
with the new month added (an n-weighted average of the monthly `us-early-warning.csv` rows reproduces the published pooled figures to
the first decimal, so it is a quick first pass); (2) compare with the figures the report published: white-collar unemployment rate,
white-collar and all-worker share out 27+ weeks, ages 50+/55 to 64 share, and any claim of the form "up from"; (3) check the new
single month against the published margins (white-collar long-spell share margin about 2.3 points; 55 to 64 about 6); (4) check
whether any sentence in the report would now be wrong or its direction flips. Call it **material** if a headline figure moves by
more than its margin, a claim flips, or a new month contradicts the headline; otherwise **not material**. Say which, give the
before and after, and let the owner decide on a special report. October 2026: not material (white-collar share out 27+ weeks 28.5%
Jan to Sep, 28.7% Jan to Oct; unemployment rate 2.63% to 2.58%; ages 50+ 36.9% to 36.8%; all workers 25.8% to 26.1%). There is no
October 2025 CPS file (Census returns 404), so October has no year-over-year pair.

**Public CPS files need no API key.** Download `https://www2.census.gov/programs-surveys/cps/datasets/<YYYY>/basic/<mon><yy>pub.csv`
(Jan to latest month, this year and last) into one folder; the scripts below read that folder. Do not read `CENSUS_API_KEY` out of Vercel.

| Analysis | Script | Answers |
|---|---|---|
| Group breakdowns (white-collar, knowledge workers, blue-collar, age, industry, occupation, recent graduates) | `nc_cps_breakdowns.py` | Unemployment rate, long spells, medians, counts |
| BLS-method margins on long-spell shares | `gvf-long-search-margins.py` | Which changes clear their margin |
| Scorecard by industry and age, white-collar vs all workers | `scorecard-margins.py` | Exhibit 4 |
| Month-to-month flows (exit from unemployment, entry) | `nc_cps_flows.py` | Hypothesis: slower exits and fewer entries; validate against BLS published gross flows |
| Reason for unemployment (loser, leaver, re-entrant) and long spells by reason | `nc_cps_reason.py` | Is the rise a shift toward retirees or leavers |
| White-collar by Census division and state | `nc_cps_geo.py` | Where white-collar employment and spells moved |
| Outcomes by AI exposure (AEI score vs CPS occupation groups) | `exposure-outcomes.py` | Are more-exposed occupations losing jobs faster |
| Posted pay: AI-naming vs other postings, across employers, within employer, and employer class | `ai-skill-pay.sql` (whole-board aggregate: run once per edition, keep the result in `data/employment-report/<YYYY-MM>/`, never re-run to adjust a figure; CLAUDE.md egress rule) | Is the AI-skills premium an employer premium |
| Degree-holders by age band, vs no bachelor's | `nc_cps_degree_age.py` | New vs older alumni: unemployment and long spells |
| AI-skill postings by employer industry, outside technology, by function, concentration | one-off edge function (see `ai-skill-pay.sql` notes; query shape in the October 2026 methodology note) | Is AI-skill demand only a tech-company ask |
| Self-employment share and flows from unemployment into self-employment (white-collar, by age) | `nc_cps_selfemp.py` | Is there a move into self-employment; pair with Census Business Formation Statistics (applications, high-propensity, projected formations) |
| Software postings by title, postings by state | `ai-skill-pay.sql` notes | Software demand snapshot; where AI-skill jobs are |

**Also every edition (manual pulls, cite the source and month):**
- BLS payrolls by industry, year over year, from data.bls.gov series pages: professional and business services (and the sub-sectors in the release text),
  information and its parts (telecommunications CES5051700001, motion picture and sound CES5051200001, data processing CES5051800001, software publishers CES5051320001),
  financial activities, health care CES6562000001, federal CES9091000001, construction, manufacturing, retail, leisure and hospitality; state release (gains, losses, DC).
- Indeed Hiring Lab sector and metro postings (`github.com/hiring-lab/job_postings_tracker`, CC BY 4.0): year over year and against February 2020, our more/less-exposed sector grouping,
  software development, large metros.
- Recent graduates (CPS 22 to 27 with a bachelor's degree, plus the New York Fed college labor market page), Stanford Digital Economy Lab, NACE and Handshake as reported.
- Job-search mechanics (applications per job, interview rate, referrals): vendor data, labeled as such; AI-hiring rules (California, Illinois, Colorado, New York City) status.
- Tech: Challenger announced tech cuts against information and professional-and-technical payrolls and computer and mathematical occupations; state plainly that software engineers cannot be isolated.
- Company statements about AI and the workforce (Challenger reasons, SEC 8-K Item 2.05 search, voluntary exit offers) and training programs.
- Findings carried as "our reading, not a finding" until a margin supports them (slow exits and fewer entries; the employer-class reading of the AI pay premium).

**Also every edition:** what the workforce system (rapid response, AJCs, state AI-workforce orders, economic development) and higher education (alumni retraining, career services, value beyond the degree, new vs older alumni) are doing, labeled as announcements unless outcome data exist.

**Questions the report answers every month:** Did hiring improve or weaken, and for whom (industry, age, geography, new graduates)? Are unemployed white-collar
workers staying out longer, and is it slower exits or more job loss? How do white-collar and blue-collar compare, tested? Winners, losers and shifts under the net
change? What happened to tech and software? Are AI-exposed occupations losing jobs faster? What do AI-skill jobs pay and is it the employer or the skill? What are
companies saying about AI and the workforce? What is the job search like (applications, interviews, referrals)? New rules and training programs? Where are jobs growing and shrinking?

## Indicators we track over time (every edition adds a row to `data/employment-report/indicators/`)

New ideas are watched, not asserted. Each edition appends the latest value and its comparison to `watchlist-<YYYY-MM>.csv`, with the source and whether it is official, our calculation or secondary. The Census series are stored in full (`BABATOTALSAUS`, `BAHBATOTALSAUS`, `BAWBATOTALSAUS`, from 2004).

| Area | What we track | Source and cadence |
|---|---|---|
| Entrepreneurship | Business applications (total, high-propensity, with planned wages), projected employer formations, each against a year earlier, February 2020 and the 2021 and 2020 peaks | Census Business Formation Statistics, monthly (next release November 12, 2026, with the annual revision); note the January 2026 definition change |
| Entrepreneurship, CPS | Self-employed share of white-collar workers by age; unemployed workers who are self-employed the next month | `nc_cps_selfemp.py`, monthly files |
| Side work | Share with more than one job; share whose second job is self-employment; Federal Reserve SHED gig and side-work questions when published; private polls only as labeled secondary | `nc_cps_sidework.py`; SHED annual (May) |
| Higher-ed pipeline | Common App applicants (Nov to Mar deadline updates); NSC preliminary fall enrollment (late October) and final (January), by level and field (computer science); persistence and retention (June); completion (December); some college, no credential (spring); time to degree; College Board tuition and net price (fall); NCES degrees by field (annual) | Each organization's report; secondary summaries labeled until read at the source |
| Link to the job market | Field-of-study trends against postings and pay by occupation; degree vs no degree by age (`nc_cps_degree_age.py`); New York Fed outcomes by major | Same pipeline |
| Hypotheses (labeled as such) | The exposure-versus-AI-asks gap by function (high exposure, low AI-skill postings) and what moves it; AI-skill share in finance, HR, legal and administration; within-employer AI pay gap in those functions; solo-founder share; entry-level applications per posting | Our postings (once per edition), AEI, Carta, Handshake |


## `nc_cps_hidden_unemployment.py` — long spells and people who want a job

Monthly long-term unemployed (all and white-collar), and people outside the labor force who want a job (`PRWNTJOB` 1), discouraged (`PRDISC` 1), with bachelor's-or-more (`PEEDUCA` >= 43) as the stand-in where occupation is missing. Counts divide the composite weight by 10,000. `python3 -I scripts/employment-report/nc_cps_hidden_unemployment.py DIR out.json` with `janYY.csv` ... files in DIR.

## Yearly check: World Economic Forum Future of Jobs Report

Published around **December 3** (the 2027 edition came out December 2026; the Future of Jobs Survey runs **every two years**, so the next report is expected about
December 2028). Every December, check https://www.weforum.org/reports/ for a new Future of Jobs Report. If there is one, read the key findings, the jobs outlook (growing and
declining jobs, net AI effect), the skills and job-transition chapters, and the United States profile; compare with the previous edition's notes in `data/employment-report/<YYYY-MM>/wef-future-of-jobs-*.md`;
file new notes in the edition folder; label it **[research] employer expectations, not outcomes**; and keep it separate from our measured US data. The 2027 notes: `data/employment-report/2026-12/wef-future-of-jobs-2027.md`.

## Monthly series by sex (every edition)

Owner request (2026-12-09): track sex over time. `nc_cps_sex_series.py` writes `public/reports/wc-sex-series.csv` (Jan 2024 on; one row per month x window x frame x sex): unemployment rate,
share of the unemployed out 27+ weeks, the share of unemployed people outside the labor force the next month, and women/men 25-54 outside the labor force, all workers and white-collar, with 90% conservative margins.
Monthly white-collar cells are small, so read window 3 (the latest three months pooled); October 2025 was not collected and is skipped.
Each edition, with the new month's public file in the same folder as the earlier ones (keep the two prior months):
`python3 scripts/employment-report/nc_cps_sex_series.py DIR public/reports/wc-sex-series.csv` (it adds only new months), then update the "Men and women" paragraph in the seniority section with the new window, its margins and any change that clears them.

## Company size, revenue and hiring/firing (December 2026 edition, feasibility)

Read `data/employment-report/2026-12/company-size-revenue-tracking.md` before building. Hiring and firing by firm size come from
Census BDS and BLS BED (free, official). Revenue per worker by size comes from Census SUSB (annual, 2-3 years old). There is no
official productivity series by firm size, and `Company` has no revenue field. ADP size-class data is off limits without ADP's
written consent.

Run it: `OPS_TOKEN=<NC_OPS_TOKEN from Supabase OpsSecret> python3 scripts/employment-report/nc_firm_size_dynamics.py 2019 2022`
(`nc_firm_size_dynamics.py` goes through `/api/admin/ops-fetch`; see CLAUDE.md "Census and BLS API keys"). Revenue was dropped.
