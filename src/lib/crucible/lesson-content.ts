// The lesson's fixed teaching content. The lesson itself is assembled from
// the candidate's own attempt (src/app/noexperience/lesson/page.tsx); this
// holds the parts that are the same for everyone. Pure.
import type { CrucibleMechanism } from './scoring-types'
import { CRUCIBLE_QA_POOL, type CrucibleQaScenario, type CrucibleVariantKey } from './variants'

// "How to catch this kind of mistake", by the kind of problem the real
// defect was.
export const MECHANISM_LESSON: Record<CrucibleMechanism, { name: string; how: string; questions: string[] }> = {
  DATA_LOST_WRONG_NEVER_SAVED: {
    name: 'Something is changed but never kept',
    how: 'AI work often does the step everyone looks at (the calculation, the message, the update) and skips the dull step that makes it stick: saving, sending, recording. It looks finished because the visible part is.',
    questions: ['After this runs, what is different tomorrow?', 'Where is the result written down, and is that line actually there?', 'If it ran twice, would anything stop it?'],
  },
  CLAIM_FALSE_UNVERIFIABLE: {
    name: 'A claim nobody can back up',
    how: 'AI writes confident, specific-sounding claims (a ranking, a promise, a figure) because that is what good copy sounds like, not because anyone checked. A claim that is false or can\'t be proved costs trust, and sometimes legal trouble, the day it ships.',
    questions: ['Which sentences state a fact or a promise?', 'Could you show proof for each one today?', 'Does anything contradict the brief or the numbers next to it?'],
  },
  SECURITY_PRIVACY_RISK: {
    name: 'The wrong person sees or changes something',
    how: 'AI builds for the person in front of it and forgets everyone else: the next visitor, another customer, a stranger with the link. Ask who else this reaches before asking whether it works.',
    questions: ['Whose information is in this?', 'Who else can see it or change it?', 'What does a stranger with this link get?'],
  },
  LOGIC_EDGE_CASE_ERROR: {
    name: 'It works on the happy path only',
    how: 'AI output usually handles the case in the example and breaks at the edges: the first page, midnight, two people at once, a number backwards. Try the case the author didn\'t picture.',
    questions: ['What happens on the first and last item?', 'What happens when two things happen at once?', 'Is any comparison the wrong way round?'],
  },
  STYLE_CLUTTER: {
    name: 'A style problem',
    how: 'Style problems are real but cheap: they annoy people without hurting them. Note them and fix them later; they are rarely a reason to stop something shipping.',
    questions: ['Would anyone lose money, time or trust if this shipped as it is?', 'Can it be fixed after launch without anyone noticing?'],
  },
  USABILITY_ACCESSIBILITY_ISSUE: {
    name: 'People can\'t use it the way it is meant',
    how: 'AI designs for how a screen looks, not how a person uses it: text nobody can read, a dangerous button where the safe one should be, a total that doesn\'t match. Use it like a tired person in a hurry would.',
    questions: ['Can you read every word on it?', 'Is the easiest thing to tap the safe thing?', 'Does every number on it agree with the others?'],
  },
}

// The review habit the whole challenge measures.
export const REVIEW_HABIT = [
  { q: 'Who gets hurt if this ships as it is?', why: 'Start from harm, not from a list of everything imperfect. One real problem outweighs ten small ones.' },
  { q: 'Does it do what the brief asked?', why: 'Most AI mistakes are a mismatch: the brief says 48 hours, the work says 24. Read the brief again, then the work.' },
  { q: 'What here can\'t be checked?', why: 'Confident claims, figures and promises are where AI invents things. Each one needs a source or it goes.' },
  { q: 'Is this a taste call?', why: 'If the worst outcome is "looks a bit off", note it and let it ship. Blocking over it delays the work and spends your credibility.' },
]

// Prompting techniques for the AI-fluency part.
export const PROMPT_TECHNIQUES = [
  { name: 'Give it a role and the stakes', example: 'You are the pricing lead at a live-events company. Tuesday shows lose money at 60% capacity.' },
  { name: 'Name what was wrong with the last answer', example: 'That list could be for any business. Nothing in it is about live shows or why Tuesday is slow.' },
  { name: 'Ask for real alternatives, not more of the same', example: 'Give me three ideas we have not tried that change the price, the product or the audience, not the promotion.' },
  { name: 'Say what you want back', example: 'For each: what it is, what it costs, how we would know in two weeks if it worked.' },
]

export const MODEL_FOLLOW_UP =
  'You\'re the head of pricing at a ticketing company for live shows. That answer could be for any business: it never asks why Tuesdays sell 40% less, and "promote it more" isn\'t a plan. Give me three ideas that change the price, the bundle or the audience for Tuesday shows specifically, each with what it costs and how we\'d know within two weeks whether it worked.'

// Reading numbers: three traps, each with a two-choice check.
export const NUMBER_TRAPS = [
  {
    name: 'The wrong denominator',
    explain: 'A total going up can mean more people, not more per person. Divide by the thing that grew before you react.',
    question: 'Support tickets rose 30% while customers rose 50%. Is support getting worse?',
    options: ['Yes, tickets are up 30%', 'No, tickets per customer went down'],
    answer: 1,
  },
  {
    name: 'Who was picked',
    explain: 'When a test runs on volunteers or the keenest cities, the result may be about who was picked, not what was tested. Compare like with like, or each group with its own past.',
    question: 'A new feature ran in the 4 cities whose managers volunteered, and they did 34% better. What does that show?',
    options: ['The feature works: ship it everywhere', 'Not yet: those cities may have been better already'],
    answer: 1,
  },
  {
    name: 'The flattering window',
    explain: 'Pick the right four weeks and almost anything looks good. Check that the period is the one that was asked about.',
    question: 'Sales are up 6% over the last four weeks, which were festival season. Over the full 12 weeks they are down 7%. What do you report?',
    options: ['Down 7% over the 12 weeks, with the festival bump noted', 'Up 6%, the most recent figure'],
    answer: 0,
  },
]

// Two practice scenarios from other tracks (standard level), chosen by the
// session id. Other tracks on purpose: the same mistakes show up in every
// field, and a retry stays on the candidate's own track, so practising here
// never shows them their retry's answers.
export function lessonDrills(variant: CrucibleVariantKey, sessionId: string): { variant: CrucibleVariantKey; scenario: CrucibleQaScenario }[] {
  const tracks = (['BUSINESS', 'MARKETING', 'DATA', 'DESIGN', 'CODE'] as CrucibleVariantKey[]).filter((t) => t !== variant && t !== 'CODE')
  let h = 0
  for (let i = 0; i < sessionId.length; i++) h = (h * 31 + sessionId.charCodeAt(i)) >>> 0
  const picks: { variant: CrucibleVariantKey; scenario: CrucibleQaScenario }[] = []
  for (let k = 0; k < 2; k++) {
    const t = tracks[(h + k) % tracks.length]
    const list = CRUCIBLE_QA_POOL[t].MEDIUM
    picks.push({ variant: t, scenario: list[(h >>> 3) % list.length] })
  }
  return picks
}
