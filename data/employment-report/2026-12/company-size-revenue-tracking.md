# Tracking company revenue by size against productivity, hiring and firing (feasibility, December 2026)

Owner request (2026-12): for the next edition, track average company revenue for big, medium and small companies to see whether
revenue trends relate to productivity and to hiring and firing.

## Owner decision (2026-12-19)

A lagged revenue proxy is not worth a section, because AI is moving too quickly for 2-3 year old revenue data to say anything about
now. Build only the timely parts: hiring and firing by firm size (BED quarterly, BDS annual as background) and BTOS biweekly
firm answers by size. Design steps 2-4 below (SUSB revenue per worker and the correlation test) are dropped unless the owner
reverses this. Keys: `CENSUS_API_KEY` and `BLS_API_KEY` exist in Vercel as sensitive variables, which cannot be read back, and are
not set in the cloud session, so the pull script cannot run from a session until they are added to the cloud environment.

## Short answer

- **Hiring and firing by firm size: yes, free, official.** Census BDS and BLS Business Employment Dynamics give job creation and
  job destruction by firm size.
- **Revenue per firm by size: yes, but annual and about 2-3 years old.** Census SUSB gives receipts and employment by enterprise
  size. It cannot show a 2026 trend.
- **Productivity by firm size: no official monthly or quarterly series.** BLS productivity is by industry and sector, not firm
  size. Revenue per employee by size class (SUSB receipts / employment) is the closest proxy, annual only.
- **Our own database cannot supply revenue.** `Company` has no revenue, employee-count or NAICS field. `sizeBand` is set on about
  5,600 of about 127,600 companies (4%): MID 1,785, MID_LARGE 1,184, SMALL_MID 931, LARGE 692, SMALL 403, ENTERPRISE 400,
  MICRO 150, MEGA 111 (counted 2026-12-19). That is too thin to weight a national trend.
- **Timeliness is the real limit.** Revenue data lags years; hiring and firing data lags months. A correlation in the December
  edition would compare 2022-23 revenue with 2025-26 hiring and would not test cause.

## Sources

Status: V = reached and read this session, U = known from the agency's publications, not fetched this session (verify before use).

| Source | What it gives | Cadence and lag | Cost and access | Status |
|---|---|---|---|---|
| Census BDS (Business Dynamics Statistics) | Firms, establishments, employment, job creation and job destruction (counts and rates) by firm size (`EMPSZFI`, `EMPSZFII`), firm age, sector, state. No revenue. | Annual, about 18 months | Free API, needs a free Census key (`api.census.gov/data/timeseries/bds`; variable list read) | V |
| Census SUSB (Statistics of U.S. Businesses) | Firms, establishments, employment, payroll and receipts by enterprise employment size, by NAICS, state | Annual, about 2-3 years | Free downloads and API; variable list not confirmed this session | U |
| BLS Business Employment Dynamics (BED) | Quarterly gross job gains and losses by establishment size class (openings, expansions, closings, contractions) | Quarterly, about 7-8 months | Free; bls.gov pages return 403 to scripts, so download by hand or through the BLS API with a registered key (the unregistered daily limit was already used up) | U |
| Census BTOS (Business Trends and Outlook Survey) | Biweekly firm-level answers (hiring, layoffs, AI use, expectations) by firm size band and sector. No revenue level. | Biweekly | Free; already used for AI use in `nc_peer_countries.py` | V (in repo) |
| NFIB Small Business Economic Trends | Small-firm hiring plans, sales expectations, compensation, monthly | Monthly | Free summary; microdata not public | U |
| SEC EDGAR XBRL (company facts API) | Revenue and employee count for public companies only | Quarterly, filings | Free; large and some mid caps only, biased to the biggest | U |
| IRS SOI corporate returns | Receipts by asset size | Annual, about 2 years | Free | U |
| ADP National Employment Report by size class | Monthly employment change by firm size | Monthly | **Not usable.** License bars commercial re-use without written consent; permission request is drafted, unsent (`data/employment-report/indicators/adp-license-request-draft.md`). Headline quotes only. | V |

## Proposed design for the December edition

1. **Hiring and firing by size (headline).** Pull BDS job creation, job destruction and net rate by firm size class (1-19, 20-99,
   100-499, 500+) for every year available, and BED quarterly gross gains and losses by size for the latest quarters. Report
   both, and say plainly that BDS runs to 2023 or 2024 and BED to the first half of 2026.
2. **Revenue per worker by size (context, labeled annual and lagged).** From SUSB, receipts / employment by enterprise size,
   all industries and, if the file supports it, professional and management sectors as the white-collar proxy. Show the trend by
   year, not a 2026 figure.
3. **Productivity link.** State that no official productivity series exists by firm size. Use SUSB revenue per worker as a proxy,
   labeled as such, and BLS sector productivity only as sector context, never blended into one number.
4. **Correlation test.** Annual, small sample (about 10 to 15 years per size class). Test the sign of the year-to-year change in
   revenue per worker against job creation minus destruction in the same and next year, per size class. Report the correlation
   with its sample size and say it is association only. With so few points, most cases will not clear the report's conservative
   margin, so say so rather than drop the section.
5. **White-collar scope.** BDS and SUSB by NAICS sector approximate white-collar with professional, management, finance and
   information sectors. They do not use the Census occupation groups 1 and 2 (that is occupation, not industry). Label the
   difference.
6. **Our own data (optional, later).** Join WARN notices (firing) and job postings (hiring) to `Company.sizeBand` for the 4% that
   have a band. Do not treat as representative. Bounded by `group by sizeBand` counts only; no whole-table reads.

## Data budget

All sources above are downloaded once per edition and saved under `data/employment-report/2026-12/`. No new database reads and no
new cron. Only grouped counts on `Company.sizeBand` (8 rows returned, a few KB), so the data budget is well under 0.5 GB a day.

## What blocks us or needs a decision

- A free Census API key (for BDS and SUSB by API) and a BLS API key (for BED). Both are free registrations by the owner. Without
  them the files can be downloaded by hand from census.gov and bls.gov.
- ADP permission if the owner wants monthly size-class employment. Not needed for this design.
- Whether a lagged, annual revenue proxy is worth a section, since it cannot show a 2026 trend.

## Next step

When the keys or manual downloads exist, write `scripts/employment-report/nc_firm_size_dynamics.py` that fetches BDS, SUSB and
BED, writes a tidy CSV to `public/reports/`, and runs the correlation in step 4.


## Built (2026-12-20)

`scripts/employment-report/nc_firm_size_dynamics.py` runs through `https://launchyournextchapter.com/api/admin/ops-fetch` (keys stay on the
server; the token is in Supabase `OpsSecret`). It writes `public/reports/firm-size-job-flows-quarterly.csv` (BLS BED gross job gains and
losses by firm size, 2019 Q1 to 2026 Q1, thousands) and `public/reports/firm-size-job-flows-annual.csv` (Census BDS 2022 by firm size,
with job creation and destruction rates). BED series id layout: `BDS` + 16 zeros + `11` + size class `00`-`09` + `0` + element (1 gains, 4 losses) + `LQ5`.

First look, 2026 Q1 net jobs (gains minus losses), thousands. Firms under 100 employees: -74 (2025 Q1: +118). Firms with 250 or more:
+277 (2025 Q1: +260). BED is a census of payrolls (no sampling error), but the latest quarter is preliminary and gets revised.

BTOS by employment size class is built too (`public/reports/btos-by-firm-size.csv`, the public "Employment Size Class" file, no key). The December edition should read both CSVs, check the latest quarter against
the BLS release, and say plainly that firm size is employees, not revenue.
