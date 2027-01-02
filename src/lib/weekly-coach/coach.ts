// The weekly coach: reads what a member did in the last 4 weeks and gives them one thing to change, with their own numbers as the
// reason. Every sentence is a template filled with facts, so it costs nothing to show, sends nothing to an AI provider and never says
// something that did not happen. Pure: coach.test.ts. The reads are in load.ts.

export const COACH_KINDS = ['new', 'ask', 'networking', 'volume', 'level', 'narrow', 'wide', 'few', 'steady'] as const
export type CoachKind = (typeof COACH_KINDS)[number]

export interface CoachPerson { id: string; name: string; company: string | null; email: string | null }
export interface CoachPick { name: string; fact: string; href: string }

export interface CoachFacts {
  firstName: string | null
  /** Days since they joined. */
  daysIn: number
  weeklyGoal: number
  /** The last 28 days. */
  applications: number
  applicationInterviews: number
  messages: number
  messageInterviews: number
  /** Of the messages above, conversations that got an answer. Null when we cannot see replies (no Gmail). */
  replies: number | null
  /** Networking emails we could check for a specific ask, and how many had one. */
  asksChecked: number
  asksClear: number
  /** Applications for the job title and place they apply to most, and the interviews from them. */
  titled: number
  topTitle: string | null
  topPlace: string | null
  topCount: number
  topInterviews: number
  /** The existing search diagnosis (lib/reports/search-diagnosis.ts) says so. */
  tooWide: boolean
  tooHigh: boolean
  /** Someone they know at a company they applied to and have not written to in two weeks. */
  insider: (CoachPerson & { jobTitle: string | null; jobCompany: string }) | null
  /** People to write to first: starred, then warmest. */
  people: CoachPerson[]
  savedJobs: CoachPick[]
  /** Nearby roles and places with open jobs. */
  widen: CoachPick[]
  /** Whether they did last week's fix, and what followed. */
  lastWeek: { acted: boolean; messages: number; replies: number | null } | null
}

export interface CoachFlow { label: string; sent: number; got: number; gotLabel: string }
export interface CoachPanel {
  title: string
  before?: string
  /** A note to copy. */
  note?: string
  noteTo?: CoachPerson | null
  tip?: string
  picks?: CoachPick[]
}
export interface CoachView {
  kind: CoachKind
  headline: string
  why: string
  flows: CoachFlow[]
  next: string
  button: string
  /** Null: the button is a plain link (`href`). */
  panel: CoachPanel | null
  href: string | null
  done: string
  whyDetail: string
  /** One line when last week's fix worked. */
  win: string | null
}

export const MIN_ACTIVITY = 5
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
const got = (n: number, w: string) => (n === 1 ? w : `${w}s`)
const first = (name: string) => name.trim().split(/\s+/)[0]

/** Which fix matters most. `held` is this week's earlier choice: it stays for the week, as long as there is still enough to show for it. */
export function pickKind(f: CoachFacts, held: CoachKind | null): CoachKind {
  // Someone given the starter step moves on once there is enough to judge; every other choice holds until Monday.
  if (held && held !== 'new') return held
  const total = f.applications + f.messages
  const interviews = f.applicationInterviews + f.messageInterviews
  if (total < MIN_ACTIVITY) return f.daysIn >= 28 && total > 0 && f.applications < f.weeklyGoal * 2 ? 'few' : 'new'
  if (f.asksChecked >= 4 && f.asksClear / f.asksChecked <= 0.4 && f.replies !== null && f.replies / Math.max(1, f.messages) < 0.3) return 'ask'
  if (f.applications >= 8 && f.messages < f.applications / 2) {
    return f.applications > f.weeklyGoal * 8 && interviews === 0 ? 'volume' : 'networking'
  }
  if (interviews === 0 || f.applicationInterviews / Math.max(1, f.applications) < 0.03) {
    if (f.tooHigh) return 'level'
    if (f.titled >= 8 && f.topCount / f.titled >= 0.8 && f.topInterviews === 0 && f.widen.length > 0) return 'narrow'
    if (f.tooWide) return 'wide'
  }
  if (f.applications < f.weeklyGoal * 2) return 'few'
  return 'steady'
}

const apps = (f: CoachFacts): CoachFlow => ({ label: got(f.applications, 'application'), sent: f.applications, got: f.applicationInterviews, gotLabel: got(f.applicationInterviews, 'interview') })
const msgs = (f: CoachFacts): CoachFlow => ({ label: f.messages === 1 ? 'message to a person' : 'messages to people', sent: f.messages, got: f.messageInterviews, gotLabel: got(f.messageInterviews, 'interview') })

function insiderPanel(f: CoachFacts): CoachPanel | null {
  const p = f.insider
  if (!p) return null
  const role = p.jobTitle ? `the ${p.jobTitle} role` : 'a role'
  return {
    title: `A short note to ${first(p.name)}`,
    note: `Hi ${first(p.name)}, I hope you’re well. I applied for ${role} at ${p.jobCompany}. Could I ask you two questions about the team and what they’re looking for? 15 minutes this week or next would be a big help.${f.firstName ? `\n\n${f.firstName}` : ''}`,
    noteTo: p,
    tip: 'It asks for 15 minutes, not a job. That is easier to say yes to.',
  }
}

function peoplePanel(f: CoachFacts): CoachPanel | null {
  const p = f.people[0]
  if (!p) return null
  const others = f.people.slice(1).map((x) => first(x.name))
  return {
    title: `A short note to ${first(p.name)}`,
    note: `Hi ${first(p.name)}, I hope you’re well. I’m looking for my next role and you came to mind. Could we talk for 15 minutes this week or next? I’d like your view on where someone like me could be useful.${f.firstName ? `\n\n${f.firstName}` : ''}`,
    noteTo: p,
    tip: `It asks for 15 minutes and an opinion, not a job.${others.length ? ` Then send one to ${others.join(' and ')}.` : ''}`,
  }
}

type Step = Pick<CoachView, 'next' | 'button' | 'panel' | 'href'>

/** The next person to write to: an insider at a company they applied to, else someone they know, else the page to add people. */
function personStep(f: CoachFacts): Step {
  const p = f.insider
  if (p) {
    return { next: `Message ${p.name}. You applied to ${p.jobCompany}, and you know ${first(p.name)} there.`, button: `See the note to ${first(p.name)}`, panel: insiderPanel(f), href: null }
  }
  if (f.people[0]) {
    const q = f.people[0]
    return { next: `Message ${q.name}${q.company ? ` at ${q.company}` : ''}.`, button: `See the note to ${first(q.name)}`, panel: peoplePanel(f), href: null }
  }
  return { next: 'Add three people you’ve worked with. We’ll tell you who to write to and what to say.', button: 'Add people I know', panel: null, href: '/dashboard/network' }
}

function winLine(f: CoachFacts): string | null {
  const w = f.lastWeek
  if (!w?.acted || w.messages < 1) return null
  if (w.replies) return `Last week you wrote to ${w.messages === 1 ? '1 person' : `${w.messages} people`} and got ${plural(w.replies, 'reply').replace('replys', 'replies')}. Keep going.`
  return null
}

export function buildCoach(f: CoachFacts, held: CoachKind | null = null): CoachView {
  let kind = pickKind(f, held)
  // A held choice with nothing left to offer is chosen again, never shown empty.
  if ((kind === 'narrow' && f.widen.length === 0) || (kind === 'ask' && f.asksChecked === 0)) kind = pickKind(f, null)
  const interviews = f.applicationInterviews + f.messageInterviews
  const base = { kind, win: winLine(f), flows: [apps(f), msgs(f)] }
  const counted = 'We compared the applications and messages from your last 4 weeks with the interviews that followed. An interview counts for your messages when you had written to someone at that company first.'
  // Only Gmail tells us a reply never came, so the reminder is promised only to members who connected it.
  const wrote = f.replies === null ? 'Nice work. It counts toward your outreach.' : 'Nice work. We’ll remind you if there’s no reply in a week.'

  switch (kind) {
    case 'new': {
      const step = personStep(f)
      return {
        ...base, ...step,
        headline: 'Let’s start with people who already know you.',
        why: 'There isn’t enough activity yet to tell you what’s working. A few messages is the quickest way to find out.',
        done: 'Great start. We’ll tell you what’s working once there’s enough to go on.',
        whyDetail: `We wait for at least ${MIN_ACTIVITY} applications or messages before we say what is working.`,
      }
    }
    case 'ask': {
      const unclear = f.asksChecked - f.asksClear
      const p = f.people[0] ?? null
      return {
        ...base,
        flows: [{ ...msgs(f), got: f.replies ?? 0, gotLabel: f.replies === 1 ? 'reply' : 'replies' }, { label: 'with a clear ask', sent: f.asksClear, got: 0, gotLabel: '' }],
        headline: 'You’re reaching out. Now make it easier to say yes.',
        why: `${unclear} of the ${f.asksChecked} messages we checked didn’t ask for anything specific, so people may not know how to help.`,
        next: 'Send your next message with one small, clear ask.',
        button: 'See a better ask',
        panel: {
          title: 'Make the ask small and specific',
          before: 'Let me know if you hear of anything.',
          note: `Hi${p ? ` ${first(p.name)}` : ''}, I’m looking at ${f.topTitle ? `${f.topTitle} roles` : 'my next role'}. Is there one person you’d suggest I talk to for 15 minutes?${f.firstName ? `\n\n${f.firstName}` : ''}`,
          noteTo: p,
          tip: 'One topic, one person and a time limit.',
        },
        href: null,
        done: wrote,
        whyDetail: 'We check whether a networking email you sent has a specific request in it. We keep only the yes or no, never the email.',
      }
    }
    case 'networking': {
      const better = f.messageInterviews > 0 && f.applicationInterviews === 0
      return {
        ...base, ...personStep(f),
        headline: better ? 'Your messages are working better than your applications.' : 'Your applications need a person behind them.',
        why: better
          ? `${plural(f.messages, 'message')} led to ${plural(f.messageInterviews, 'interview')}. ${plural(f.applications, 'application')} haven’t yet. So this week, start with people.`
          : `You sent ${plural(f.applications, 'application')} and ${f.messages === 0 ? 'no messages' : `only ${plural(f.messages, 'message')}`} to people. Someone who knows you can get your application read.`,
        done: wrote, whyDetail: counted,
      }
    }
    case 'volume':
      return {
        ...base, ...personStep(f),
        headline: 'Send fewer applications, each with a person behind it.',
        why: `${plural(f.applications, 'application')} in 4 weeks haven’t led to an interview yet. Sending more of the same is unlikely to change that.`,
        done: wrote, whyDetail: counted,
      }
    case 'level':
      return {
        ...base,
        headline: 'Mix in some jobs at your own level.',
        why: 'Most of your applications are for jobs a step above your last one, and they haven’t led to interviews.',
        next: 'Apply to two jobs at your level this week, and go for the bigger ones through people who know you.',
        button: 'See jobs at my level', panel: null, href: '/dashboard/find-my-job',
        done: 'Good. We’ll show you whether it changes your results.',
        whyDetail: 'We compared the level in the job titles you applied to with the level of your last job.',
      }
    case 'narrow': {
      const rest = f.titled - f.topCount
      const restGot = Math.max(0, f.applicationInterviews - f.topInterviews)
      return {
        ...base,
        flows: [
          { label: f.topPlace ? 'for the same job and place' : 'for the same job', sent: f.topCount, got: f.topInterviews, gotLabel: got(f.topInterviews, 'interview') },
          { label: 'for something different', sent: rest, got: restGot, gotLabel: got(restGot, 'interview') },
        ],
        headline: 'Your search is a little too narrow.',
        why: `${f.topCount} of your last ${plural(f.titled, 'application')} were for ${f.topTitle ?? 'the same job'}${f.topPlace ? ` in ${f.topPlace}` : ''}, with no interviews yet. Your experience fits more than that.`,
        next: 'Add one more direction. These use what you already do.',
        button: 'See where else to look',
        panel: { title: 'Ways to widen your search', picks: f.widen },
        href: null,
        done: 'Good. One new direction is enough for this week.',
        whyDetail: 'We looked at the titles and places in your last 4 weeks of applications. The suggestions come from related jobs and from current openings.',
      }
    }
    case 'wide':
      return {
        ...base,
        headline: 'Pick two kinds of job and go deeper.',
        why: 'Your applications are spread across several different kinds of job, which makes it harder to stand out in any of them.',
        next: 'Choose the one or two where your story is strongest, and set them as your target.',
        button: 'Set my target', panel: null, href: '/dashboard/search-strategy',
        done: 'Good. Your matches will follow your new target.',
        whyDetail: 'We grouped the job titles from your last 4 weeks of applications by kind of work.',
      }
    case 'few': {
      const picks = f.savedJobs
      return {
        ...base,
        headline: 'A few more good applications will get you moving.',
        why: `You sent ${plural(f.applications, 'application')} in the last 4 weeks. Your goal is ${f.weeklyGoal} a week.${interviews > 0 ? ` You’ve had ${plural(interviews, 'interview')}, so what you send is working.` : ''}`,
        next: picks.length ? 'Start with a job you already saved.' : 'Pick two jobs that fit you and apply this week.',
        button: picks.length ? 'See my saved jobs' : 'Find jobs that fit me',
        panel: picks.length ? { title: 'Jobs you saved and haven’t applied to', picks } : null,
        href: picks.length ? null : '/dashboard/find-my-job',
        done: 'Good. Keep going until you reach your goal for the week.',
        whyDetail: 'We compared your last 4 weeks of applications with the weekly goal you set.',
      }
    }
    case 'steady':
      return {
        ...base, ...personStep(f),
        headline: interviews > 0 ? 'What you’re doing is working. Keep going.' : 'You’re doing the right things. Keep going.',
        why: interviews > 0
          ? `You’ve had ${plural(interviews, 'interview')} in 4 weeks, with a good mix of applications and messages.`
          : 'You have a good mix of applications and messages. Replies often take a few weeks.',
        done: wrote, whyDetail: counted,
      }
  }
}
