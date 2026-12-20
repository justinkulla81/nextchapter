# December 2026 White Collar Employment Report: running draft (unpublished)

Draft only. Nothing here is published or sent. The November 2026 edition is live and is not changed by this file. This draft starts the December edition; sections are added as the data arrives.

Status labels: **[official]** a government primary page or file that was read; **[our calculation]** from public data we computed.

## Still to add before the December edition can publish
- December CPS file, BLS Employment Situation, JOLTS, Challenger, the early-warning snapshot for 2026-12 and the materiality check (README rule).
- Articles sent to news@ (`npm run report:articles -- --month 2026-12`), read all, then `--mark-used`.
- WEF Future of Jobs 2027 chapters 3 to 5 and the annex (notes in `wef-future-of-jobs-2027.md`).
- Monthly sex series update (`nc_cps_sex_series.py`).
- Firm-size section below: re-run `nc_firm_size_dynamics.py` and check the latest quarter against the BLS release; add Census business survey answers by firm size (not built).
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
