# Onboarding flow (final)

The owner has decided this order. Do not design against another order or re-add the old steps. **The main entry is now the
hireability flow below (owner decision, 2026-12-19); the order here is the question flow, which stays for links that carry an
answer or promise a laid-off plan.** Built behind `ONBOARDING_BUNDLES=on` (branch `claude/onboarding-google-account-step`).

1. Questions, with "Where you are" (journey) first.
2. Résumé. Never required (owner decision, 2026-10-29): anyone may skip it, Market Reality arrivals and unemployed journeys included, but the upload is the main action and skipping is a small link under it. Skippers go to the details step (`/onboarding/details`: first name, last name, email, LinkedIn optional) and are prompted on Home to "Upload your résumé to get your Market Reality". The same details step runs when a résumé is read but held no name or email. No account can be created without a name and an email (`needsContactDetails`, `src/lib/onboarding/details.ts`), and a registered member with no name on file is asked once on the dashboard.
   The upload returns as soon as the file is stored (`startResumeUpload`); reading it, the profile fill and the analysis run afterwards (`src/lib/resume/background-parse.ts`) while the page shows progress. State lives in `journeyDetails.resumeParse`; a Resume row counts as a résumé only once reading has finished. Failure shows "Try again" / "Upload a different file".
   The read is two model calls that start together (`src/lib/resume/extract-profile-fields.ts`): a quick one (contact details, function, level, latest title, dates, keywords) that hands the member on to step 3, and a long one (every school and job, AI readiness) applied behind the handover. Step 3's live job count is `/api/onboarding/match-preview`, a route and not a server action, so it never queues in front of Continue. Timings: `resume_parse_completed.stages`, `onboarding_step_rendered`, `onboarding_match_preview`.
   The job counts on steps 3 and 4 and the finish screen come from a short database read on a server that does not hold the job board (`src/lib/personalization/match-count.ts`), shown as "At least N" (2027-01-02); the résumé step no longer loads the whole board ahead of them. The analysis that follows the read runs in its own invocation (`/api/internal/resume-analysis`, falling back to running inline; `resume_analysis_dispatched`). The pre-account question pages read the session from the token claims (`getSessionIdentity`) and skip the registration sync.
3. Aiming, level and function (asked directly if there is no résumé).
4. Where.
5. Coach.
6. The account step, one required screen that creates the account. **While Google connect is off (until CASA, set by `GOOGLE_CONNECT_ENABLED`, default off; `src/lib/google/connect-switch.ts`) it is an email and a password**, confirmed by a link (`/onboarding/create-account`); the Google reveal after sign-up is skipped. **When Google connect is on** it is one "Continue with Google" that creates the account and connects Gmail and Calendar (`/onboarding/connect`), followed by the optional Google reveal for members who registered under the earlier order. Nothing in the candidate area waits on a Google connection while it is off (Victoria's weekly advice, the Weekly Sprint rows, the connect-accounts note, the Network and activation locks).
7. Payoff: what the scan found, what you gained, and the starting grade only if there is a résumé.
8. Welcome.

## The hireability flow: résumé first, no questions before the account (owner decision, 2026-12-19)

Every "Get your hireability score" button (formerly "Market Reality Assessment"; `MARKET_REALITY_START_HREF`, the nav, the public
page box) opens `/onboarding/hireability`:

1. **Résumé.** The upload (`startResumeUpload` with `flow=hireability`) marks the profile (`journeyDetails.hireabilityFirstAt`,
   `entry=market_reality`, `assessmentComplete`; `src/lib/onboarding/hireability.ts`) and reads it as above. The page (`HireabilityStart`, 2026-12-30) shows a
   sample score beside the upload. Files over 4 MB are
   turned away in the browser, because the host rejects a request over 4.5 MB.
2. **Email.** "We can’t help you if we don’t know you." The address read from the résumé is pre-filled, and nothing is sent until
   the person confirms it (`CreateAccountForm` with `ask`). The anonymous session becomes the account by Supabase's email
   confirmation link, so nobody can open an account under an address they cannot read.
3. **First login: the portal, score first.** The link sets the password and goes to `/onboarding`, whose first rule sends a
   hireability member to `/dashboard`. Home's note is the score (`hireability_score` in `src/lib/redesign/home-note.ts`,
   `HireabilityScoreNote`): the grade and what it means, "See what to fix", and "Make it more accurate: answer a few questions"
   (`/dashboard/search-strategy`). It takes the place of the search-strategy note until those questions are answered.

Links that already carry an answer or promise a plan built from one stay on the question flow (`QUESTIONS_START_HREF`): place and
board situation choices, the laid-off starts, the laid-off, runway, deadline, unemployment, next-move and AI-plan box copy, and lead
emails with a situation. Events: `resume_upload_accepted {flow}`, `hireability_file_chosen`, `hireability_upload_failed`, `hireability_email_confirmed`,
`hireability_email_changed`, `account_confirmation_sent`,
`hireability_score_shown`, `hireability_fix_clicked`, `hireability_questions_clicked`.

## Rapid response: a layoff's people come in with the layoff answered (owner brief, 2026-12-21)

A worker who signs up on a rapid response page (`/i/<org>/rapid/<id>`), or whom staff invite from the employer's roster, is emailed a
personal join link from the organization. The link signs them in as that address (`/i/<org>/join`), they make the organization's
privacy choices (`/i/<org>/welcome`), and `startRapidOnboarding` (`src/lib/workforce/rapid-onboarding.ts`) answers step 1 for them
with the same writes the first step makes: "I was laid off", the last day worked from the WARN notice, and the notice's place for
the Where step (`arrivedFrom`). The layoff itself is kept in `journeyDetails.rapidResponse`. The account is marked a light account,
so registration waits for the remaining questions as above. They land on step 2, the résumé, and go on in the order above; no
step is added. Events: `rapid_invite_opened`, `rapid_onboarding_started`, `rapid_onboarding_completed {rapidResponseId, hasResume}`.

## Come home: a college's alumni join an economic development organization (owner brief, 2026-12-21)

An alum who signs up on a college's Come home page (`/i/<org>/come-home?c=<key>`, "Send me my link"), or whom the college invites
from its alumni list, is emailed a personal join link (`/i/<org>/join`) and makes the organization's privacy choices
(`/i/<org>/welcome`). The welcome step adds two questions for them only: "Thinking about moving back?" (the region's relocation
answer, so the mover check-ins follow up; a yes is saved as having lived in the region, so the region's anonymous split counts them as returners) and "Let <college> count you as an alum who came home" (off until they say yes; the
college sees counts only). Then the order above runs unchanged; no step is added. `src/lib/alumni/come-home.ts`. Events:
`come_home_signup`, `come_home_alum_joined {partnerId, counted, intent}`.

## Light accounts: an account before the questions (owner decision, 2026-11-18)

Most people who give us an email on a public page (the Apply box on a job, a saved job, a job alert, the newsletter) never start
the questions above: 330 Apply clicks a month, 71 emails, 2 accounts (30 days to 2026-11-17). So the follow-up emails' main button,
"Open my free account", opens `/onboarding/account-ready?t=<token>`: their saved job, first and last name, one button.

- The link is a signed, dated token good for 30 days (`src/lib/leads/light-account.ts`); the button press, not the link, opens the
  account, so a mail scanner that follows the link opens nothing.
- The account is an email user with no password (`signInVerifiedEmail`, the same path as the Google join), with the name and email
  on the profile (so "no account without a name and an email" still holds), `lightAccountAt` stamped, saved jobs claimed and the
  CRM record linked. A full member is sent to sign in instead; an account still waiting for its own confirmation is never entered.
- A light member lands on `/onboarding/your-jobs`: their saved jobs and one action, "See my fit", which is step 1 above. The full
  member area stays closed until the questions are done.
- Registration (`registrationCompletedAt`) waits until every question before the account step is answered
  (`lightAccountQuestionsDone`, checked in `syncRegistrationCompletion`), then the order continues at 7. The account step itself
  is skipped: they already have one. To get back in later they use the newest email's button, or "Forgot password" on the sign-in
  page to set a password.

While Google connect is on, people with no personal Gmail leave their email on a waitlist, and connecting is limited to testers until Google approves the app. Setup: `docs/SETUP.md`.
