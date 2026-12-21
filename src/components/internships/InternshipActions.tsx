'use client'

import { useSyncExternalStore } from 'react'
import { Bookmark, BookmarkCheck } from 'lucide-react'
import { posthog } from '@/lib/posthog/client'

// Save and Apply on the student internship board (/jobs/internships, docs/internship-journey.md). Saved internships are kept
// in this browser (no account needed) until the student branch of onboarding carries them into an account. The first save or
// apply in a browser starts the journey (internship_journey_started, source 'board').

const SAVED_KEY = 'nc_saved_internships'
const STARTED_KEY = 'nc_internship_journey_started'
const CHANGED = 'nc-saved-internships-changed'

function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange)
  window.addEventListener(CHANGED, onChange)
  return () => {
    window.removeEventListener('storage', onChange)
    window.removeEventListener(CHANGED, onChange)
  }
}

function readSaved(): string[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(SAVED_KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 200) : []
  } catch {
    return []
  }
}

function journeyStarted(source: string) {
  try {
    if (window.localStorage.getItem(STARTED_KEY)) return
    window.localStorage.setItem(STARTED_KEY, new Date().toISOString())
  } catch {
    // Private mode: count it each time rather than never.
  }
  posthog.capture('internship_journey_started', { source })
}

export function InternshipActions({ jobId, href, source, title }: { jobId: string; href: string; source: 'list' | 'board'; title: string }) {
  const saved = useSyncExternalStore(subscribe, () => readSaved().includes(jobId), () => false)

  const toggleSave = () => {
    const now = readSaved()
    const next = now.includes(jobId) ? now.filter((id) => id !== jobId) : [jobId, ...now]
    try {
      window.localStorage.setItem(SAVED_KEY, JSON.stringify(next))
    } catch {
      // Storage full or blocked: nothing to remember the save in.
    }
    window.dispatchEvent(new Event(CHANGED))
    const isSaved = next.includes(jobId)
    if (isSaved) {
      journeyStarted('board')
      posthog.capture('internship_saved', { jobId, source })
    }
  }

  return (
    <div className="flex shrink-0 items-center gap-2">
      <button
        type="button"
        onClick={toggleSave}
        aria-pressed={saved}
        aria-label={saved ? `Saved: ${title}. Click to remove.` : `Save ${title}`}
        className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-sm font-medium hover:bg-muted"
      >
        {saved ? <BookmarkCheck className="size-4" aria-hidden /> : <Bookmark className="size-4" aria-hidden />}
        {saved ? 'Saved' : 'Save'}
      </button>
      <a
        href={href}
        target="_blank"
        rel="noreferrer nofollow"
        onClick={() => {
          journeyStarted('board')
          posthog.capture('internship_applied', { jobId, source })
        }}
        className="inline-flex h-9 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90"
      >
        Apply
      </a>
    </div>
  )
}
