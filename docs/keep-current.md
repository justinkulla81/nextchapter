# Keeping the public site current

What goes out of date, where it lives, and when it is refreshed. A scheduled Claude session runs the quarterly list on January 20, April 20,
July 20 and October 20. The figures from the White Collar Employment Report are refreshed with each edition, not here.

## Changes by itself

| What | How |
|---|---|
| `/layoffs/2027`, `/layoffs/2028` and their month pages | Open on January 1. Rules in `src/lib/layoffs/year.ts`; no new code for a new year. |
| Layoff totals for "the year" on every page | Stay on last year through January, then move to the new year. |
| Figures from the monthly report | One file, `src/lib/facts/current-figures.ts`. A new edition fails the tests until it is updated. |

## Every quarter (January, April, July, October)

1. **Claims.** Read `docs/COMPETITIVE_CLAIMS_SUBSTANTIATION.md`. Check each `VS-n` row still matches the file it cites. Open the source
   link of every competitor matrix cell last checked more than 80 days ago (`CompetitorCapability.checkedAt`) for vendors that have a
   public `/vs` page: still true, move the date; not true, fix it; page gone, set the cell to UNKNOWN. Read the narrow columns only.
2. **BLS figures** in `current-figures.ts` that are not from the report: average weeks unemployed, layoffs and discharges. Also
   `SEARCH_TIME_FACTS` in `src/lib/layoffs/landing.ts` and `NATIONAL` in `src/lib/pitch/national.ts`.
3. **Our own claims.** Read the home, outplacement, colleges, workforce and recruiter pages against the product. Fix what is no longer true.
4. Update "Last reviewed" and "Next review due" in the claims file.

## Added in January

| What | Source | Where |
|---|---|---|
| State unemployment benefits (all states) | DOL Significant Provisions, January edition | `docs/STATE_UI_REVERIFICATION.md` |
| Federal poverty guidelines (used for Medicaid) | HHS ASPE, mid-January | `FPL` in `src/lib/cobra-aca/rules.ts`; `medicaidFplAmount` in `calc.ts` |
| WARN Act, severance and layoff-law rules | Sources in each file | `src/lib/warn-guide/rules.ts`, `src/lib/severance/rules.ts` |

## Added in July

State unemployment benefits for states that change mid-year (DOL July edition).

## Added in October

The new year's Social Security wage base (SSA, mid-October; IRS Publication 15, December): `WITHHOLDING` in `src/lib/severance/rules.ts`.
Publish it for January 1, not before.

The next coverage year's IRS table, KFF state prices and marketplace types (KFF publishes in early November; if they are not out,
do them in January): `src/lib/cobra-aca/rules.ts` and `states.ts`, then move `PRICE_YEAR`.

## Rules for the refresh

- Official sources only for a number people act on. If two disagree or a source cannot be read, leave the old value with its old date and
  say so. Never move an as-of date without reading the source.
- Ship through a pull request, merged on green, out with the next batch deploy. No page is removed, redirected or hidden from search.
