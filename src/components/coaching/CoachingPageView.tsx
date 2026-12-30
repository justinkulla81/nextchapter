import Image from 'next/image'
import Link from 'next/link'
import { Check } from 'lucide-react'
import { AssessmentCtaLabel } from '@/components/ab/AssessmentCtaLabel'
import { CoachingWaitlistForm } from '@/components/coaching/CoachingWaitlistForm'
import { CoachChatCard } from '@/components/dashboard/CoachChatCard'
import { Logo } from '@/components/Logo'
import { RefreshHero, RefreshPage, RefreshQuestions, RefreshSection, Three } from '@/components/marketing/refresh/parts'
import { H2, PILL, TEXT_LINK } from '@/components/marketing/refresh/styles'
import { TrackedLink } from '@/components/marketing/TrackedLink'
import { MARKET_REALITY_START_HREF } from '@/lib/onboarding/resume-rule'
import { START_LABEL } from '@/lib/onboarding/start-label'

// /coaching in the 2027 look (owner, 2026-12-30). Two readers: a visitor, who sees what Vic does and starts with the score, and a signed-in
// member, for whom this page is where they chat with Vic (the only one), so the chat comes first and nothing is sold above it.
// Vic is always called an AI coach. The human coach is a waitlist: say so, and do not list extras nobody can get yet.

const SAMPLE_CHAT = [
  { from: 'member', text: 'I got rejected today after the final round.' },
  { from: 'vic', text: 'That one hurts. You reached the final round, so your story works. Email the hiring manager today and ask what decided it. Then we plan the next interview.' },
]

const HELP = [
  { title: 'When you hear no', body: '“I got rejected today. What now?” Talk it through, then leave with one thing to do today.' },
  { title: 'When you have to explain', body: '“How do I talk about my layoff without sounding defensive?” Work out the words before the interview.' },
  { title: 'When you don’t know what’s next', body: '“What should I focus on this week?” Get a straight answer based on your score and the role you want.' },
]

const SUGGESTED_QUESTIONS = [
  'What should I focus on this week?',
  'What is dragging my grade down right now?',
  'How do I explain a layoff without sounding defensive?',
  'I got rejected today. What now?',
]

const HUMAN = ['One-to-one sessions with the same coach', 'Mock interviews with feedback', 'A second opinion on an offer or a negotiation']

const FAQ = [
  { q: 'Is Vic a real person?', a: 'No. Vic, short for Victoria, is an AI coach. If you want to work with a person, join the waitlist for a human coach.' },
  { q: 'What does Vic know about me?', a: 'Your score, the role you want, your job status and your recent messages. You do not have to start from the beginning each time.' },
  { q: 'Is Vic free?', a: 'Yes. Vic is free for Members, always.' },
  { q: 'Can I get a human coach?', a: 'We have a small number of spots. Join the waitlist and we will email you when one opens.' },
]

export interface KnownContact { email: string; firstName: string | null; lastName: string | null }

function HumanCoachList({ tone = 'light' }: { tone?: 'light' | 'dark' }) {
  return (
    <ul className="mt-6 space-y-3 text-base">
      {HUMAN.map((x) => (
        <li key={x} className="flex gap-3"><Check aria-hidden className={`mt-1 size-5 shrink-0 ${tone === 'dark' ? 'text-white' : 'text-brand'}`} />{x}</li>
      ))}
    </ul>
  )
}

export function CoachingVisitorView({ title, knownContact }: { title: string; knownContact?: KnownContact }) {
  return (
    <RefreshPage>
      <RefreshHero
        title={title}
        lead="Vic is an AI coach who knows your score and the role you want. Ask about a rejection, an interview or what to do this week, at any hour."
        action={
          <TrackedLink href={MARKET_REALITY_START_HREF} event="coaching_page_cta_clicked" properties={{ placement: 'hero' }} className={PILL}>
            <AssessmentCtaLabel>{START_LABEL}</AssessmentCtaLabel>
          </TrackedLink>
        }
        note="Free for Members, always. Vic is in your account when you log in."
        picture={
          <figure className="mx-auto w-full max-w-lg">
            <Image src="/marketing/vic-coffee-chat.webp" alt="Vic, the AI coach, shown as a woman talking over coffee" width={800} height={800} priority sizes="(min-width: 1024px) 500px, 100vw" className="aspect-[5/4] w-full rounded-3xl object-cover object-top" />
            <div className="relative mx-3 -mt-12 space-y-3 rounded-2xl border border-border bg-white p-5 text-base shadow-xl sm:mx-8 sm:-mt-20">
              {SAMPLE_CHAT.map((m) => (
                <p key={m.text} className={m.from === 'vic' ? 'mr-6 rounded-2xl bg-muted px-4 py-3 text-ink' : 'ml-auto w-fit max-w-[85%] rounded-2xl bg-navy px-4 py-3 text-white'}>
                  <span className="sr-only">{m.from === 'vic' ? 'Vic: ' : 'Member: '}</span>{m.text}
                </p>
              ))}
            </div>
            <figcaption className="mt-3 text-center text-xs text-muted-foreground">Vic, your AI coach. Sample conversation.</figcaption>
          </figure>
        }
      />
      <RefreshSection title="What to ask Vic" tint>
        <Three items={HELP} page="coaching" />
      </RefreshSection>
      <RefreshSection title="Common questions">
        <RefreshQuestions items={FAQ} />
      </RefreshSection>
      <section id="human-coach" aria-labelledby="human-coach-heading" className="scroll-mt-6 bg-navy py-16 text-white">
        <div className="mx-auto grid max-w-5xl items-center gap-10 px-6 lg:grid-cols-2 [&>*]:min-w-0">
          <div>
            <h2 id="human-coach-heading" className="font-display text-3xl font-semibold tracking-tight text-balance sm:text-4xl">Want a human coach too?</h2>
            <p className="mt-3 text-lg text-white/85">We have a small number of spots. Join the waitlist and we will email you when one opens.</p>
            <HumanCoachList tone="dark" />
          </div>
          <div className="rounded-2xl bg-white p-6 text-ink sm:p-8"><CoachingWaitlistForm source="coaching_page" knownContact={knownContact} quiet /></div>
        </div>
      </section>
    </RefreshPage>
  )
}

export function CoachingMemberView({ messages, hasCoach }: { messages: { id: string; role: string; content: string }[]; hasCoach: boolean }) {
  return (
    <div className="theme-redesign flex flex-1 flex-col bg-white text-ink">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-6 px-6 py-4">
          <Link href="/dashboard" aria-label="NextChapter home" className="shrink-0"><Logo className="text-2xl" /></Link>
          <Link href="/dashboard" className={TEXT_LINK}>Back to home</Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl px-6 pt-10 pb-16">
        <h1 className="font-display text-4xl font-semibold tracking-tight text-balance">Talk to Vic</h1>
        <p className="mt-3 text-lg leading-relaxed text-muted-foreground">Vic is your AI coach. Say how the search is going, or pick a question to start.</p>
        <div className="mt-6"><CoachChatCard initialMessages={messages} suggestedQuestions={SUGGESTED_QUESTIONS} /></div>
        {!hasCoach && (
          <section aria-labelledby="human-coach-heading" className="mt-16">
            <h2 id="human-coach-heading" className={H2}>Want a human coach too?</h2>
            <p className="mt-3 text-lg text-muted-foreground">Answer a few quick questions and see who fits your background.</p>
            <HumanCoachList />
            <TrackedLink href="/dashboard/coaching-match" event="coaching_page_cta_clicked" properties={{ placement: 'member_match' }} className={`mt-4 ${TEXT_LINK}`}>Find my coach</TrackedLink>
          </section>
        )}
      </main>
    </div>
  )
}
