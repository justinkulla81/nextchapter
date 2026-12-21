# Privacy in reports

One rule for every report an organization shows outside its own staff (its board, a state grant officer, a funder, a
member employer, a partner): code in `src/lib/privacy/reporting.ts`.

1. **Never a count under 10** (`REPORT_MIN_CELL`). A count from 1 to 9 prints as "Fewer than 10". Zero prints as 0.
2. **No subtraction leaks.** When a column adds up to a total the report also prints and only one cell is withheld, the next
   smallest is withheld too (`suppressColumn`). A share prints only when its whole and its part are both 10 or more
   (`reportShare`), and dollars per person (cost per sign-up) only on a shown count.
3. **Never name a person.** Reports count people; they name markets, links and employers only.
4. **Never publish local residents' skills.** Skills appear only on the private Incoming talent report (staff only, never on a
   public page), and only for people who live outside the region.
5. **Suppress before the row leaves the builder**, not in the view, so the CSV and the screen carry the same words.
6. **A field with no data source shows as "Collected from <date>" or "Not collected yet", never as 0.**

The builders and pages that follow it:

- Workforce Hub › Reports: `src/lib/workforce/edo-reports.ts` and `src/lib/workforce/edo-attraction.ts`. Tests:
  `src/test/edo-reports.test.ts`.
- A college's public Career Outcomes page (`/i/<slug>/outcomes`), outcomes by major and the trustee dashboard (Admin › Board
  report, `AdminBoard` in `src/components/higher-ed/screens-lifecycle.tsx`): `src/lib/higher-ed/outcomes-figures.ts`, used by
  `src/lib/higher-ed/outcomes-report.ts`. A major's employers and titles (public page and the alumni screen) are named only
  when 10 of its alumni share one (`sharedByMajor`). Every count on the trustee dashboard (in transition, event check-ins, Fund awards
  and placements, alumni joined) and the participation share go through the same rule. Tests:
  `src/test/outcomes-figures.test.ts`.
- Shared views (`/i/<slug>/view/<token>`): the `skills-intel.ts` helpers called with `min = REPORT_MIN_CELL`, and
  `hideWithheldGaps` so a skill gap never gives a withheld supply share back. Tests: `src/test/skills-intel.test.ts`.
- The for-alumni page (`/i/<slug>/for-alumni`): alumni joined and landed show only at 10 or more.

## Where 5 still applies

`STAFF_MIN_CELL` (5, `src/lib/admin/cell-suppression.ts`) stays for views only NextChapter's own admins or an
organization's own staff see, where moving to 10 would hide most rows of small groups: admin population and issue
analytics, structural correlation, Talent Hub skills gaps and talent snapshot (`skills-intel.ts` `MIN_GROUP`, the default
when no `min` is passed), cohorts, the layoff-response outcomes table (`hub-flow.ts` `cell`) and a university system's
campus comparison (`src/lib/higher-ed/systems.ts`, `/systems/<slug>`, signed-in system staff only).

A new page shown outside staff uses `REPORT_MIN_CELL` from the start, never `MIN_CELL_SIZE` from `cell-suppression.ts` or
the `skills-intel.ts` default.
