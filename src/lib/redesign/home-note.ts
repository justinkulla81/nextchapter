// Home has one note. Many things want to be the note (a coach's questions, a stalled search, the first
// week's step, a bonus), so this picks the one that matters most today and gives it the same shape:
// what to do, why it matters, how to start. The rest wait. Pure: src/test/redesign-home-note.test.ts.
//
// Notes with their own flow (a stalled search, a change of situation, a playbook step, connecting accounts,
// a culture survey) keep their own card in the same place; this still decides when they win.

import type { FirstWeekStep } from '@/lib/onboarding/first-week'
import { noteWhyWithMotivation } from '@/lib/personalization/blocker-step'

export type HomeNoteKind =
  | 'coaching_form'
  | 'hireability_score'
  | 'upload_resume'
  | 'setup_strategy'
  | 'report_ready'
  | 'coach_update'
  | 'find_strengths'
  | 'connect_accounts'
  | 'coach_offer'
  | 'stalled_reask'
  | 'weekly_coach'
  | 'stalled_search'
  | 'passive_to_active'
  | 'next_step'
  | 'first_week'
  | 'relocation_prompt'
  | 'got_hired'
  | 'search_playbook'
  | 'culture_survey'

export interface HomeNoteInputs {
  needsCoachingForm: boolean
  /** Joined on the hireability flow (résumé first) and the questions are not answered yet: the score is the note. */
  hireabilityScore?: boolean
  /** Signed up without a résumé: the Market Reality and the tailoring wait for one. */
  needsResume?: boolean
  searchStrategyIncomplete: boolean
  reportReady: boolean
  /** The coach sent a session summary the member has not opened yet (src/lib/coach/session-notes-service.ts). */
  coachUpdate?: boolean
  /** In the first two weeks with no Find your strengths area finished: the day-one invitation (owner, 2026-11-17). */
  findStrengths?: boolean
  accountsNotConnected: boolean
  /** A reason to offer a coach today (src/lib/coach/offer.ts); not snoozed, and no coach yet. */
  coachOffer?: boolean
  /** A long search with no interviews: ask what they want to change (src/lib/journey/stalled-reask.ts). */
  stalledReask?: boolean
  /**
   * This week's fix from the member's own results (src/lib/weekly-coach/): a searching member who has not done it yet. 'start' is the
   * starter step for someone with too little activity to judge: it waits behind the first week's own steps.
   */
  weeklyCoach?: 'fix' | 'start' | null
  stalledSearch: boolean
  passiveToActive: boolean
  /**
   * Came in through rapid response or a layoff sign-up in a region, and a local role close to theirs has open jobs (with a retraining
   * seat when their role is highly AI-exposed): src/lib/workforce/ai-retraining.ts. On the days it wins it takes the place of the
   * first-week step, the got-hired prompt, the search playbook and the culture survey.
   */
  nextStep?: boolean
  firstWeek: FirstWeekStep | null
  /**
   * "Suggested on NextChapter" (src/lib/regions/relocation-prompt.ts): the member said they would move and a partner region is hiring
   * in their field with pay that goes further. On the days it wins it takes the place of the got-hired prompt, the search playbook
   * and the culture survey. "Not now" or opening it holds it back a week.
   */
  relocationPrompt?: boolean
  gotHired: boolean
  searchPlaybook: boolean
}

/** True within `days` of `since` (registration), for notes that only belong to a member's first days. */
export function withinDaysOf(since: Date | null, days: number, now = new Date()): boolean {
  return !!since && now.getTime() - since.getTime() < days * 86_400_000
}

/** The one note for today. Time-sensitive and setup first, then nudges, then prompts. */
export function pickHomeNote(i: HomeNoteInputs): HomeNoteKind {
  if (i.needsCoachingForm) return 'coaching_form'
  // The hireability flow's payoff (owner, 2026-12-19): the score comes first on the first login, with the questions as the way to
  // make it more accurate. It takes the place of the search-strategy note, which asks the same questions.
  if (i.hireabilityScore) return 'hireability_score'
  if (i.needsResume) return 'upload_resume'
  if (i.searchStrategyIncomplete) return 'setup_strategy'
  if (i.reportReady) return 'report_ready'
  if (i.coachUpdate) return 'coach_update'
  if (i.findStrengths) return 'find_strengths'
  if (i.accountsNotConnected) return 'connect_accounts'
  if (i.coachOffer) return 'coach_offer'
  // The wider question comes before the narrower stalled-search card: both are about a stall, and only one is the note.
  if (i.stalledReask) return 'stalled_reask'
  if (i.weeklyCoach === 'fix') return 'weekly_coach'
  if (i.stalledSearch) return 'stalled_search'
  if (i.passiveToActive) return 'passive_to_active'
  if (i.nextStep) return 'next_step'
  if (i.firstWeek) return 'first_week'
  if (i.weeklyCoach) return 'weekly_coach'
  if (i.relocationPrompt) return 'relocation_prompt'
  if (i.gotHired) return 'got_hired'
  if (i.searchPlaybook) return 'search_playbook'
  return 'culture_survey'
}

export interface HomeNoteContent {
  title: string
  why: string
  startLabel: string
  startHref: string
  whyDetail: string
}

/** The note's words, for the kinds that are a plain "do this, because". Null: that kind keeps its own card. */
export function simpleNote(kind: HomeNoteKind, ctx: { firstName: string; firstWeek: FirstWeekStep | null; motivations: readonly string[]; coachFirstName?: string | null }): HomeNoteContent | null {
  switch (kind) {
    case 'coaching_form':
      return {
        title: 'Answer a few quick questions from your coach',
        why: 'Your coach uses them to prepare for your first session.',
        startLabel: 'Answer now',
        startHref: '/dashboard/coaching-form',
        whyDetail: 'You shared your profile with a coach, so this is the one thing they are waiting on. It takes a couple of minutes.',
      }
    case 'upload_resume':
      return {
        title: 'Upload your résumé to get your Market Reality',
        why: noteWhyWithMotivation('It shows where your search stands and tailors everything else to you. About 2 minutes', ctx.motivations),
        startLabel: 'Upload my résumé',
        startHref: '/dashboard/resume',
        whyDetail: 'We work out your Market Reality from your résumé. It stays private to you.',
      }
    case 'setup_strategy':
      return {
        title: `Welcome, ${ctx.firstName}. Start with your search strategy.`,
        why: noteWhyWithMotivation('It tailors your plan, your job matches and your dossier to you. About 5 minutes', ctx.motivations),
        startLabel: 'Start',
        startHref: '/dashboard/search-strategy',
        whyDetail: 'Everything else is tailored from what you tell us here, so it is the first step. You can change any answer later.',
      }
    case 'report_ready':
      return {
        title: 'Your market report is ready',
        why: 'It shows where your search stands today and what would move it most.',
        startLabel: 'Read my report',
        startHref: '/dashboard/market-reality',
        whyDetail: 'We built it from your profile and the market for your kind of role. You see it once, as your starting point.',
      }
    case 'coach_update': {
      const coach = ctx.coachFirstName || 'Your coach'
      return {
        title: `${coach} sent you notes from your session`,
        why: 'It has the steps you agreed, already in your week, and a few topics you can accept or dismiss. About 2 minutes.',
        startLabel: 'Read the update',
        startHref: '/dashboard/my-coaching',
        whyDetail: `${coach} chose to send this after your call. You see this note until you open the update. Nothing in it changes your search until you accept a topic.`,
      }
    }
    case 'first_week': {
      const s = ctx.firstWeek
      if (!s) return null
      return {
        title: s.title,
        why: noteWhyWithMotivation(`${s.why} About ${s.minutes} minutes`, ctx.motivations),
        startLabel: s.cta,
        startHref: s.href,
        whyDetail: `This is day ${s.day} of your first week: one small step a day, each pointing at something that already exists.`,
      }
    }
    case 'find_strengths':
      return {
        title: 'Find what you’re best at, in your own words',
        why: noteWhyWithMotivation('A few questions about your best work. It becomes your pitch and the strengths employers see. About 3 minutes', ctx.motivations),
        startLabel: 'Start with my best work',
        startHref: '/dashboard/strengths/discover?area=best_work',
        whyDetail: 'Most people can’t say what they’re best at until someone asks. You see this in your first two weeks until you finish one area. Weaker spots you mention are never shown to employers.',
      }
    case 'got_hired':
      return {
        title: 'Landed a job through NextChapter?',
        why: 'Tell us about it and claim your $500 Offer Bonus. We check offer letters before paying out.',
        startLabel: 'I got an offer',
        startHref: '/dashboard/got-hired',
        whyDetail: 'You see this from week 2 until you tell us. It never changes your search.',
      }
    default:
      return null
  }
}
