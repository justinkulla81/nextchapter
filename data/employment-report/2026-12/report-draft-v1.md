# December 2026 White Collar Employment Report: running draft (unpublished)

Draft only. Nothing here is published or sent. The November 2026 edition is live and is not changed by this file. This draft starts the December edition; sections are added as the data arrives.

Status labels: **[official]** a government primary page or file that was read; **[our calculation]** from public data we computed.

## Still to add before the December edition can publish
- December CPS file, BLS Employment Situation, JOLTS, Challenger, the early-warning snapshot for 2026-12 and the materiality check (README rule).
- Articles sent to news@ (`npm run report:articles -- --month 2026-12`), read all, then `--mark-used`.
- WEF Future of Jobs 2027 chapters 3 to 5 and the annex (notes in `wef-future-of-jobs-2027.md`).
- Monthly sex series update (`nc_cps_sex_series.py`).
- Firm-size section below: re-run `nc_firm_size_dynamics.py` and check the latest quarter against the BLS release; section 2 (Census business survey by firm size) is added.
- Methodology note, data downloads, PDF and the report page (new edition slug), per the November build pipeline.

---

## 1. Hiring and firing by firm size

**Frame, stated first:** this section covers **all private-sector jobs, every industry and occupation**, by the number of employees in the firm. The data has no occupation split, so it is not the white-collar frame used elsewhere in this report, and it is not blended with it. Firm size is headcount, not revenue. We looked for company revenue by size and dropped it: the official revenue file is two to three years old, too stale to say anything about AI-era hiring.

**Finding.** Over the latest four quarters, small firms (under 100 employees) lost jobs on net while larger firms kept adding them. **[official; our calculation]**

| Firm size (employees) | Net jobs, Q2 2025 to Q1 2026 (thousands) | Same four quarters a year earlier (Q2 2024 to Q1 2025) |
|---|---|---|
| Under 100 | **-105** | +41 |
| 100 to 499 | +110 | +153 |
| 500 or more | +163 | +357 |

Net jobs are gross job gains minus gross job losses at the firms of that size. Every size group added fewer jobs than a year earlier, and the drop is largest at the smallest firms, which went from adding jobs to losing them.

**One quarter is noisy.** Q1 2026 alone shows firms under 100 employees at -74 thousand and firms with 500 or more at +220 thousand, but Q4 2025 had small firms at +285 thousand. Lead with the four-quarter totals, not a single quarter.

**What the data does and does not say**
- It counts every payroll (a census from unemployment insurance records), so there is no sampling margin. The latest quarter is preliminary and is revised, so check it against the BLS release before publishing.
- It says where jobs were gained and lost, not why. It does not show productivity, revenue or AI, and nothing here links those to hiring or firing.
- The Census annual data (2022, `firm-size-job-flows-annual.csv`, labeled by firm size) gives the longer view: the smallest firms churn the most. Firms with 1 to 4 employees created jobs at 31.7% of their employment and destroyed them at 24.9%; firms with 5 to 9 employees, 21.2% and 15.3%; firms with 500 or more, 13.6% and 9.7%. The question for 2026 is whether net hiring at the small end has turned negative, which four quarters cannot settle.

**Data and method.** BLS Business Employment Dynamics, gross job gains and losses by firm size class, seasonally unadjusted, thousands, Q1 2019 to Q1 2026; Census Business Dynamics Statistics 2022. Pulled by `scripts/employment-report/nc_firm_size_dynamics.py`. Files: `public/reports/firm-size-job-flows-quarterly.csv`, `public/reports/firm-size-job-flows-annual.csv`.


## 2. What firms of each size say: Census business survey by employment size

**Frame, stated first:** all private-sector businesses that answered the Census Bureau's Business Trends and Outlook Survey (BTOS), every industry, by the number of employees. It is a survey of owners and managers, with sampling margins, not a count of payrolls, and it is not the white-collar frame. Latest fortnight: **202625** (collection ended 2026-12-13), compared with the same fortnight a year earlier (202525). **[official; our calculation]**

**Finding 1: AI use rose at every size, and rose most at the largest firms.** The share of firms saying they used AI in any business function in the last two weeks:

| Firm size (employees) | Used AI, Dec 2026 survey period | Same period a year earlier | Change (±90% margin, points) |
|---|---|---|---|
| 1-4 | 23.1% | 16.9% | +6.2 (±0.9) |
| 5-9 | 24.2% | 16.3% | +7.9 (±1.6) |
| 10-19 | 26.6% | 17.9% | +8.7 (±1.5) |
| 20-49 | 28.7% | 18.1% | +10.6 (±1.5) |
| 50-99 | 32.8% | 20.1% | +12.7 (±4.1) |
| 100-249 | 38.7% | 24.7% | +14.0 (±3.8) |
| 250+ | 48.1% | 25.6% | +22.5 (±5.5) |

The year-over-year changes carry Census standard errors; the margin is 1.645 × the square root of the sum of the two squared standard errors, which assumes the two fortnights are independent. Firms with 250 or more employees went from about one in four to nearly one in two. The survey renamed the term from "Artificial Intelligence or AI" to "Super Intelligence or SI" in its questionnaire; the file says the new term is the former AI question, so the series continues, but say that in the report.

**Finding 2: the net-hiring picture matches the payroll data.** Share of firms that said their number of paid employees increased or decreased in the last two weeks:

| Firm size (employees) | Added employees | Cut employees | Net share |
|---|---|---|---|
| 1-4 | 1.8% | 8.0% | -6.2 |
| 5-9 | 4.0% | 10.1% | -6.1 |
| 10-19 | 5.3% | 12.3% | -7.0 |
| 20-49 | 7.9% | 13.5% | -5.6 |
| 50-99 | 11.6% | 12.9% | -1.3 |
| 100-249 | 11.9% | 13.1% | -1.2 |
| 250+ | 16.6% | 8.2% | +8.4 |

Small firms are more likely to report cutting than adding, and firms with 250 or more employees are the reverse, which agrees in direction with section 1 for the smallest and the largest firms. The middle groups differ: firms with 100 to 249 employees are about even in the survey (-1.2) while the payroll data show firms with 100 to 499 employees adding jobs, so do not claim the two sources match at every size. Only the 250-or-more group shows a net positive share.

**Finding 3: most firms say AI has not changed their headcount.** Asked about the last six months, 88.5% of firms with 1 to 4 employees and 75.1% of firms with 250 or more said AI left total headcount unchanged. Among the largest firms, 4.7% said AI increased headcount and 4.4% said it decreased (about equal; 15.7% did not know). For new hires the answers are also close to even at most sizes (for example firms with 250 or more: 2.3% increased, 4.0% decreased). These two questions are new, so there is no year-earlier comparison. This is what firms say, not a measured effect.

**Limits.** Survey answers, one fortnight at a time, with margins per cell that widen for the larger size groups (smaller samples). The 2025 shutdown skipped three collection cycles (202521 to 202523); the comparison fortnight is not one of them. Do not read the headcount questions as causal.

**Data.** `public/reports/btos-by-firm-size.csv` (questions 4, 5, 7, 9, 10, 21, all seven size classes), from Census BTOS "Employment Size Class" file, pulled by `scripts/employment-report/nc_firm_size_dynamics.py` (no key needed).
