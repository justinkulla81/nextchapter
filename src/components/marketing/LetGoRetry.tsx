'use client'

import { Component, type FormEvent, type ReactNode } from 'react'

/**
 * Catches a search on /after-a-layoff that never reached us (a dropped connection, a security check on the request). Without it the
 * whole page is replaced by "This page didn't load". What they typed is kept, and trying again is a plain page load, which gets through
 * where the background request did not.
 */
export class LetGoRetry extends Component<{ utmSource: string | null; children: ReactNode }, { failed: boolean; company: string; title: string }> {
  state = { failed: false, company: '', title: '' }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  keepTyped = (e: FormEvent<HTMLDivElement>) => {
    if (!(e.target instanceof HTMLFormElement)) return
    const f = new FormData(e.target)
    // The email step holds the title as its search and the company as "like".
    this.setState({ company: String(f.get('company') ?? f.get('like') ?? ''), title: String(f.get('title') ?? f.get('q') ?? '') })
  }

  render() {
    if (!this.state.failed) return <div onSubmitCapture={this.keepTyped}>{this.props.children}</div>
    return (
      <div className="mx-auto max-w-4xl text-center">
        <h1 id="fired-heading" className="font-display text-4xl leading-tight font-semibold tracking-tight text-balance text-ink sm:text-6xl">Laid off? See who is hiring now.</h1>
        <p role="alert" className="mx-auto mt-5 max-w-2xl text-lg text-ink">That search did not go through. Check your connection and try again.</p>
        <form method="get" action="/after-a-layoff" className="mx-auto mt-8 flex max-w-4xl flex-col gap-3 lg:flex-row">
          {this.props.utmSource && <input type="hidden" name="utm_source" value={this.props.utmSource} />}
          <label htmlFor="let-go-retry" className="sr-only">Company that let you go</label>
          <input id="let-go-retry" name="company" type="text" required maxLength={80} defaultValue={this.state.company} placeholder="Company that let you go" className="h-16 w-full rounded-full border border-border bg-white px-7 text-lg text-ink shadow-sm" />
          <label htmlFor="let-go-retry-title" className="sr-only">Your job title</label>
          <input id="let-go-retry-title" name="title" type="text" maxLength={80} defaultValue={this.state.title} placeholder="Your job title" className="h-16 w-full rounded-full border border-border bg-white px-7 text-lg text-ink shadow-sm" />
          <button type="submit" className="inline-flex h-16 shrink-0 items-center justify-center rounded-full bg-action px-8 text-lg font-semibold text-action-foreground hover:brightness-95">Try again</button>
        </form>
      </div>
    )
  }
}
