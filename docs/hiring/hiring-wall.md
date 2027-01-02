# NextChapter as an employer: the hiring wall

Owner decision, 2026-12-30: people who apply to work at NextChapter apply through NextChapter, so they have a profile, and we keep hiring
apart from their job-search record the way any employer on the platform is kept apart.

| | |
|---|---|
| **How someone applies** | `/careers/apply`: role and resume, then a free account set up from that resume. The application waits (`CareerApplication.awaitingAccountSince`) and goes out when registration completes. A signed-in member sends it at once. |
| **What hiring sees** | Name, email, role, note and the resume they sent: `/support/admin/career-applications` and the email to the owner (justin@) for every application. Never their scores, notes, activity or other applications. That page reads `CareerApplication` only. |
| **What is closed** | The member record of anyone who applied (`/support/admin/candidates/<id>` and its sub-pages). It opens for one hour for support, after a written reason that is logged in `AdminAccessLog`. The "logged in" and "New candidate" admin emails are not sent for them. |
| **Not covered** | Lists and totals across all members (candidate list, metrics) still include them by name. With one person holding both jobs, not looking there for hiring is a rule, not a lock. |

Do not score, rank or screen applicants with AI, ours or anyone's, until counsel has cleared NYC Local Law 144
(`DRAFT_job_postings_2026-10-20.md`). That includes running an applicant through the hireability score for a hiring decision.

Tests: `src/test/hiring-wall.test.ts`.
