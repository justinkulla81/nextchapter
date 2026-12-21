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

The builders that follow it: `src/lib/workforce/edo-reports.ts` and `src/lib/workforce/edo-attraction.ts` (Workforce Hub ›
Reports). Tests: `src/test/edo-reports.test.ts`.

## Where 5 still applies

`STAFF_MIN_CELL` (5, `src/lib/admin/cell-suppression.ts`) stays for views only NextChapter's own admins or an
organization's own staff see, where moving to 10 would hide most rows of small groups: admin population and issue
analytics, structural correlation, Talent Hub skills gaps and talent snapshot (`skills-intel.ts` `MIN_GROUP`), cohorts and
the layoff-response outcomes table (`hub-flow.ts` `cell`).

Still at 5 but shown outside staff, to move to 10 in a follow-up (each changes what a live page shows, so it is its own
change): a college's public Career Outcomes page and trustee dashboard (`src/lib/higher-ed/outcomes-report.ts`,
`/i/<slug>/outcomes`), shared views (`/i/<slug>/view/<token>`) and the for-alumni page.
