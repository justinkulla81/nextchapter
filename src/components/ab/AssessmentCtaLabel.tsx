'use client'

import posthog from 'posthog-js'
import { useEffect, useRef } from 'react'

/** Text of a link into the free first step. When it names the score, clicks on the enclosing link fire `assessment_cta_clicked`. */
export function AssessmentCtaLabel({ children }: { children: string }) {
  const named = /hireability score/i.test(children)
  const ref = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const link = ref.current?.closest('a')
    if (!link || !named) return
    const onClick = () => {
      try {
        posthog.capture('assessment_cta_clicked', { path: window.location.pathname })
      } catch {}
    }
    link.addEventListener('click', onClick)
    return () => link.removeEventListener('click', onClick)
  }, [named])

  return <span ref={ref}>{children}</span>
}
