'use client'

import { Component, type ReactNode } from 'react'
import { afterLayoffSource } from '@/lib/marketing/after-layoff-source'
import { QUESTIONS_START_HREF } from '@/lib/onboarding/resume-rule'

/**
 * Catches an email on /after-a-layoff that never reached us (a dropped connection, a security check on the request). Without it the whole
 * page is replaced by "This page didn't load". Registration asks for the email too, so they can go on from here.
 */
export class AfterLayoffRetry extends Component<{ utmSource: string | null; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="mx-auto max-w-2xl px-6 text-center">
        <h1 id="fired-heading" className="font-display text-4xl leading-tight font-semibold tracking-tight text-balance text-ink sm:text-5xl">You can still start now.</h1>
        <p role="alert" className="mt-5 text-lg text-ink">Your email did not go through. Go on to the first step and enter it there.</p>
        <a href={`${QUESTIONS_START_HREF}&from=${encodeURIComponent(afterLayoffSource(this.props.utmSource))}`} className="mt-8 inline-flex h-16 items-center justify-center rounded-full bg-action px-8 text-lg font-semibold text-action-foreground hover:brightness-95">
          Go to the first step
        </a>
      </div>
    )
  }
}
