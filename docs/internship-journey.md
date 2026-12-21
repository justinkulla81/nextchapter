# The internship journey

Owner decision, 2026-12-21: internships are a journey of the core product. This replaces the older rule "internships only
appear in Higher Ed portals". Collect them broadly (every US employer we read), not only in the Louisville region.

## Who it is for

Students, new grads and career changers looking for an internship, a co-op or an apprenticeship-style program in a
professional (degree-track) field. Someone looking for a full-time first job stays on the student journey as it is
(entry-level roles on the member board).

## The steps

1. **Sign up as a student.** "Where you are" (step 1 of `docs/onboarding-flow.md`) answered Student or new grad, then one
   choice: "An internship or co-op" or "A full-time first job". The internship answer opens this branch; the other keeps the
   flow as it is. Nothing is reordered for anyone else.
2. **Field, school, graduation date** (one screen, "why we ask" first, the match count updating).
3. **Terms wanted, where, would you move** (one screen). Résumé stays optional, as everywhere (step 2's rule), and the
   account step is the same one screen as the rest of onboarding.
4. **Matches with deadlines.** Soonest deadline first, each row: title, employer and place, apply-by date, term, pay where the
   employer states it. Save and Apply on every row.
5. **Apply with a short profile:** school, major, graduation date, résumé. Apply opens the employer's own posting.
6. **Track applications:** Saved, Applied, Interviewing, Offer, each with its next date.
7. **Intern to hire.** When an internship ends: entry-level roles at the same employer first, then entry-level roles in the
   intern's region (`src/lib/internships/intern-to-hire.ts`).

Prototype: `/dev-preview/internship-journey` (steps by `?step=`), screenshots in the PR. Wire the real branch after the owner
approves the screens.

## Data

- **Which internships:** one rule, `src/lib/internships/professional.ts` (`professionalInternship`): an internship or co-op in a
  degree-track field (business, finance, accounting, engineering, software, data, marketing, HR, legal, healthcare professions,
  policy, research...). Hourly, frontline, clerical, student-worker, externship, part-time, seasonal and unpaid ones stay out.
  The Louisville region screen (`regional-screen.ts`) reuses it.
- **Where they are stored:** the ncrawl internship stream's own table (`InternshipPosting`, with field, term and deadline) and,
  since 2026-12-21, `ExclusiveJobPosting` rows with `employmentType 'internship'` at `ENTRY_IC`, kept by the national ncrawl
  import (`/api/admin/jobs/import`; `keepInternships: false` or `NATIONAL_INTERNSHIPS=off` turns it off for a run). They are not
  counted as job openings (`CompanyJobOpening`, the hiring index).
- **Where they show:** the student board `https://launchyournextchapter.com/jobs/internships` (`src/lib/internships/board.ts`,
  both sources merged), the Higher Ed portal's Internships tab, and org boards that opt in (the One Louisville region board and
  demo). Internships are not public job pages (`PUBLIC_JOB_STATIC_SQL` and its partial index leave them out), so a row links to
  the employer's posting.
- **Where they never show:** the mid-career member board (`liveBoardWhere`, `notInternshipWhere`), alumni jobs, mid-career
  job-search emails and alerts, public job pages and job sitemaps, company and market counts.

## What stays separate from the mid-career journey

Hireability score, Candidate+, the weekly plan, coach matching and the mid-career board are not part of this branch. A student
who later looks for a full-time job moves to the student journey's first-job path, with their saved internships kept.

## Organizations: the intern cohort

Colleges, EDOs (One Louisville's intern summit) and employer groups that run an intern program see a cohort view
(`/dev-preview/intern-cohort`, `src/lib/internships/cohort.ts`):

- Counts only, and only for groups of 10 or more; a smaller group reads "Fewer than 10". A cohort under 10 shows only that line.
- A name only for an intern who agreed to share it with that organization.
- Intern-to-hire: finished interns hired by the employer they interned with, or elsewhere in the region, within 6 months; the
  share is shown only when the hired group is itself 10 or more.

The real cohort needs a record of who interned where (an intern joins through the organization's link and says where they
interned); that table is a later, separate change with its own SQL.

## What it reuses and what it removes

Reuses: the internship field and term rules (`fields.ts`), the Higher Ed portal list, the onboarding choice buttons and
account step, the board's live-row rules. Removes: the rule that kept internships inside the Higher Ed portals, and the national
import's blanket internship drop. Adds no section to any mid-career candidate page.

## Events

`internship_journey_started {source}`, `internship_saved {jobId, source}`, `internship_applied {jobId, source}`,
`intern_to_hire_suggested {roles, sameEmployer}`.
