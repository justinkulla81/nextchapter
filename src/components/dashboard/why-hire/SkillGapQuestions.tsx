'use client'

import { useId, useState } from 'react'
import { useRouter } from 'next/navigation'
import { posthog } from '@/lib/posthog/client'
import { cn } from '@/lib/utils'
import { checkBullet } from '@/lib/resume/studio/writing-checks'
import type { ClaimKind } from '@/lib/skills/claim'
import type { GapRow } from '@/lib/skills/gap-answers'
import type { GapAnswerResult } from '@/app/dashboard/strengths/gap-actions'
import { ActionLink } from '@/components/candidate/ActionLink'
import { EmptyNote } from '@/components/candidate/Blocks'
import { RowList } from '@/components/candidate/RowList'

export type AnswerSkillGap = (input: { skill: string; answer: ClaimKind | null; employers: number }) => Promise<GapAnswerResult>

const SHOWN = 4
const BUTTON = 'inline-flex h-10 items-center rounded-full border border-border px-5 text-sm font-medium text-ink hover:bg-muted disabled:cursor-wait disabled:opacity-60'

// "Do you have this?" for each skill the member's best-fit jobs ask for and their profile does not show. Yes: it goes on their
// skills and they write one résumé line that proves it. No: it goes on what they want to learn, with the courses.
// The rows are held here from the first render, because saving an answer refreshes the page and would otherwise take the row,
// and the line being written in it, away.
export function SkillGapQuestions({ rows, employers, onAnswer }: { rows: GapRow[]; employers: number; onAnswer: AnswerSkillGap }) {
  const [list, setList] = useState(() => rows.slice(0, SHOWN))
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState<{ skill: string; text: string } | null>(null)

  async function answer(row: GapRow, next: ClaimKind | null) {
    if (saving) return
    setSaving(row.skill)
    setError(null)
    const result = await onAnswer({ skill: row.skill, answer: next, employers: row.employers }).catch((): GapAnswerResult => ({ ok: false, error: 'That did not save. Check your connection and try again.' }))
    setSaving(null)
    if (!result.ok) return setError({ skill: row.skill, text: result.error })
    setList((l) => l.map((r) => (r.skill === row.skill ? { ...r, answer: next } : r)))
  }

  if (list.length === 0) return <EmptyNote>You show every skill that keeps coming up. That is rare: say so.</EmptyNote>

  return (
    <div className={cn(saving && 'cursor-wait')}>
      <RowList
        label="Skills your best-fit jobs ask for"
        items={list.map((row) => {
          const busy = saving === row.skill
          return {
            key: row.skill,
            title: row.answer === null ? `Do you have this: ${row.skill}?` : row.skill,
            why:
              row.answer === 'have'
                ? 'Added to your skills.'
                : row.answer === 'build'
                  ? 'On your list to learn.'
                  : `${row.employers} of ${employers} employers ask for it, and your profile does not show it.`,
            actions:
              row.answer === null ? (
                <>
                  <button type="button" className={BUTTON} disabled={!!saving} aria-busy={busy} aria-label={`I have this: ${row.skill}`} onClick={() => void answer(row, 'have')}>
                    I have this
                  </button>
                  <button type="button" className={BUTTON} disabled={!!saving} aria-busy={busy} aria-label={`I need to learn it: ${row.skill}`} onClick={() => void answer(row, 'build')}>
                    I need to learn it
                  </button>
                </>
              ) : (
                <>
                  {row.answer === 'build' && (
                    <ActionLink href="/dashboard/learning" event="why_hire_skill_clicked" props={{ skill: row.skill, employers: row.employers }}>
                      See courses
                    </ActionLink>
                  )}
                  <button type="button" disabled={!!saving} aria-busy={busy} aria-label={`Change answer: ${row.skill}`} onClick={() => void answer(row, null)} className="text-sm font-medium text-brand underline underline-offset-4 disabled:cursor-wait">
                    Change answer
                  </button>
                </>
              ),
            below: (
              <>
                {error?.skill === row.skill && (
                  <p role="alert" className="text-sm text-destructive">
                    {error.text}
                  </p>
                )}
                {row.answer === 'have' && <ExampleLine skill={row.skill} />}
              </>
            ),
          }
        })}
      />
    </div>
  )
}

/** One résumé line that proves the skill. The member copies it in themselves; nothing is stored or added for them. */
function ExampleLine({ skill }: { skill: string }) {
  const id = useId()
  const router = useRouter()
  const [text, setText] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const note = checkBullet(text)[0]?.message

  async function copy() {
    const line = text.trim()
    if (!line) return setProblem('Write your example first, then copy it.')
    try {
      await navigator.clipboard.writeText(line)
    } catch {
      return setProblem('Your browser did not let us copy. Select the text and copy it, then open your résumé.')
    }
    posthog.capture('skill_gap_example_copied', { skill, hasNumber: /\d/.test(line), chars: line.length })
    router.push('/dashboard/resume')
  }

  return (
    <div className="max-w-2xl space-y-2 pt-2">
      <label htmlFor={id} className="block text-sm font-semibold text-ink">
        Now prove it: one time you used it, with a number
      </label>
      <textarea
        id={id}
        value={text}
        rows={2}
        maxLength={400}
        aria-describedby={`${id}-note`}
        placeholder="What you did, how big it was, and what changed"
        onChange={(e) => {
          setText(e.target.value)
          setProblem(null)
        }}
        className="w-full rounded-xl border border-input bg-white px-4 py-3 text-base text-ink outline-none focus-visible:border-brand focus-visible:ring-3 focus-visible:ring-brand/20"
      />
      <p id={`${id}-note`} aria-live="polite" className={cn('text-sm', problem ? 'text-destructive' : 'text-muted-foreground')}>
        {problem ?? note ?? (text.trim() ? 'Good line. Put it under the job where you did it.' : 'Employers believe a result they can picture more than a skill on a list.')}
      </p>
      <button type="button" onClick={() => void copy()} className={BUTTON}>
        Copy it and open my résumé
      </button>
    </div>
  )
}
