import { DEAL_TYPE_LABELS, type DealScore, type DealType } from './core'

/**
 * The lead brief's template script and next step, per deal type (templates, no AI call). Grants and RFPs whose deadline passed
 * (up to a year ago) get the after-award version: congratulate the winner and offer the job-seeker or employer side as a partner,
 * or ask the issuer about the next round. Pure.
 */

export interface ScriptContext {
  orgName: string
  /** The best contact's first name, or null ("Hi there"). */
  firstName: string | null
  /** One data point from the winning type's parts, in words. */
  dataPoint: string | null
  score: DealScore
}

export interface LeadScript { subject: string; body: string }

const ASK_MEETING = 'What day next week works for 20 minutes?'
const ASK_CALL = 'Free for a call this week or next?'

const why = (d: string | null) => (d ? `I noticed ${d.charAt(0).toLowerCase()}${d.slice(1).replace(/\.$/, '')}. ` : '')

const BODY: Record<DealType, (c: ScriptContext) => LeadScript> = {
  EMPLOYER_OUTPLACEMENT: (c) => ({
    subject: `Support for the people leaving ${c.orgName}`,
    body: `${why(c.dataPoint)}NextChapter helps laid-off professionals land their next role: a job search plan, coaching, a daily job email and résumé tools. It gives your team one place to point everyone affected.\n\n${ASK_MEETING}`,
  }),
  EMPLOYER_HIRING: (c) => ({
    subject: `Experienced candidates for ${c.orgName}`,
    body: `${why(c.dataPoint)}NextChapter works with experienced professionals who were laid off and are looking now, many in the roles you are hiring for. We can introduce candidates who fit your open roles.\n\n${ASK_MEETING}`,
  }),
  WORKFORCE: (c) => ({
    subject: `Laid-off professionals in your area`,
    body: `${why(c.dataPoint)}NextChapter helps laid-off white-collar professionals land their next role: a job search plan, coaching, local openings and résumé tools. Workforce boards, chambers and economic development groups offer it to the people and employers they serve, and get the data on who is affected.\n\n${ASK_MEETING}`,
  }),
  COLLEGE: (c) => ({
    subject: `Career help for ${c.orgName} alumni, for life`,
    body: `${why(c.dataPoint)}People go to college to get a job, and not just the first one. NextChapter gives your alumni career check-ins and support whenever they change jobs, are laid off or want the next level, so the degree keeps paying off.\n\n${ASK_MEETING}`,
  }),
  GRANT: (c) => ({
    subject: `NextChapter and ${c.orgName}`,
    body: `${why(c.dataPoint)}NextChapter helps laid-off professionals get back to work as AI changes jobs: a job search plan, coaching and local openings, with data on who is affected where. It fits what you fund.\n\n${ASK_CALL}`,
  }),
  RFP: (c) => ({
    subject: `${c.score.subject ? c.score.subject.slice(0, 80) : `Your solicitation`}`,
    body: `${why(c.dataPoint)}NextChapter helps laid-off professionals land their next role: a job search plan, coaching, local openings and résumé tools. We would like to respond, or partner with whoever does.\n\n${ASK_MEETING}`,
  }),
  INVESTMENT: (c) => ({
    subject: `NextChapter: getting laid-off professionals back to work`,
    body: `${why(c.dataPoint)}NextChapter helps laid-off white-collar professionals land their next role, and sells the program to workforce boards, colleges and employers doing layoffs. I'd value your take on what we are building.\n\n${ASK_CALL}`,
  }),
}

/** After the deadline: congratulate the awardee and offer the partner side, or ask the issuer about the next round. */
function afterAward(c: ScriptContext): LeadScript {
  const what = c.score.subject ? c.score.subject.slice(0, 120) : 'the award'
  if (c.score.type === 'GRANT') {
    return {
      subject: `Next round: ${what}`,
      body: `I saw ${what} has closed. NextChapter helps laid-off professionals get back to work (a job search plan, coaching, local openings and data on who is affected), and we would like to be ready for the next round. If an awardee needs a partner for the job-seeker or employer side, we can do that part.\n\n${ASK_CALL}`,
    }
  }
  return {
    subject: `Congrats on the award: ${what}`,
    body: `Congrats on the award for ${what}. If you need a partner for the job-seeker or employer side, NextChapter can take it on: a job search plan, coaching, local openings and résumé tools for the people you serve.\n\n${ASK_MEETING}`,
  }
}

export function leadScript(c: ScriptContext): LeadScript {
  const s = c.score.stage === 'after_award' ? afterAward(c) : BODY[c.score.type](c)
  return { subject: s.subject, body: `Hi ${c.firstName ?? 'there'},\n\n${s.body}\n\nJustin` }
}

/** What to do next for the winning deal type, given who we can reach. */
export function nextStepFor(score: DealScore, contact: { emailable: boolean; named: boolean }): string {
  if (!contact.named) {
    const who: Record<DealType, string> = {
      EMPLOYER_OUTPLACEMENT: 'the CHRO or VP People', EMPLOYER_HIRING: 'the head of talent or the hiring manager',
      WORKFORCE: 'the executive director or business services lead', COLLEGE: 'the career center director',
      GRANT: 'the program officer', RFP: 'the contact named on the bid', INVESTMENT: 'a partner who leads seed rounds',
    }
    return `Find ${who[score.type]} and add them as a contact.`
  }
  if (!contact.emailable) return 'Check the contact\'s email with Hunter, or reach them on LinkedIn: no deliverable address yet.'
  if (score.stage === 'after_award') return score.type === 'RFP' ? 'Find who won, and send the after-award note below.' : 'Ask about the next round with the note below.'
  return `Send the ${DEAL_TYPE_LABELS[score.type].toLowerCase()} note below.`
}
