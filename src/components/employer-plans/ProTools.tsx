'use client'

import { useActionState, useState, useTransition } from 'react'
import { Copy, ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { NativeSelect } from '@/components/ui/native-select'
import { SubmitButton } from '@/components/ui/submit-button'
import { cn } from '@/lib/utils'
import { posthog } from '@/lib/posthog/client'
import {
  connectJobSystemAction,
  inviteColleagueAction,
  removeColleagueAction,
  saveCareersPageAction,
  saveLocationsAction,
  setColleagueLocationAction,
  type ProResult,
} from '@/app/i/[slug]/(portal)/employer-pro-actions'
import { CONTACT_ROLES, CONTACT_ROLE_LABELS, CONTACT_ROLE_WHAT, type ContactRole } from '@/lib/workforce/contact-roles'
import { DEFAULT_BRAND_COLOR, INTRO_MAX } from '@/lib/employer/pro-tools-rules'

// Hiring Pro controls on the member company's portal: colleagues and locations, the careers page; and the company's job system (free on every plan). Each
// shows a busy cursor while it runs and says what happened (design-principles.md). Removing a colleague asks first.

function Feedback({ r }: { r: ProResult | null }) {
  if (r?.error)
    return (
      <p role="alert" className="text-sm text-destructive">
        {r.error}
      </p>
    )
  if (r?.message)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {r.message}
      </p>
    )
  return null
}

// ── Colleagues and locations ────────────────────────────────────────────────

export interface ColleagueView {
  id: string
  email: string
  roles: ContactRole[]
  accepted: boolean
  location: string | null
}

export function TeamManager(props: { slug: string; companyName: string; locations: string[]; colleagues: ColleagueView[]; canManage: boolean; hiringConnected: boolean }) {
  return (
    <div className="space-y-8">
      <InviteColleague {...props} />
      <section aria-labelledby="colleagues" className="space-y-3">
        <h2 id="colleagues" className="text-base font-semibold">
          People at {props.companyName}
        </h2>
        {props.colleagues.length === 0 ? (
          <p className="text-sm text-muted-foreground">No colleagues yet. Invite the people who hire at each of your locations.</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border bg-card">
            {props.colleagues.map((c) => (
              <ColleagueRow key={c.id} slug={props.slug} c={c} locations={props.locations} canManage={props.canManage} />
            ))}
          </ul>
        )}
      </section>
      <Locations slug={props.slug} locations={props.locations} canManage={props.canManage} />
    </div>
  )
}

function InviteColleague(props: { slug: string; locations: string[]; canManage: boolean; hiringConnected: boolean }) {
  const [r, action] = useActionState(inviteColleagueAction.bind(null, props.slug), undefined)
  const [copied, setCopied] = useState(false)
  if (!props.canManage) return <p className="rounded-md bg-muted px-3 py-2 text-sm">Only your company’s main login can invite colleagues. Ask them to add you, or to invite someone.</p>
  return (
    <form action={action} onSubmit={() => posthog.capture('employer_colleague_invite_submitted', { slug: props.slug })} className="space-y-3 rounded-lg border border-primary/40 bg-card p-4">
      <h2 className="text-base font-semibold">Invite a colleague</h2>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="colleague-email">Work email</Label>
          <Input id="colleague-email" name="email" type="email" required className="w-64" placeholder="name@yourcompany.com" />
        </div>
        {props.locations.length > 0 && (
          <div className="space-y-1">
            <p className="text-sm font-medium">Location</p>
            <LocationPick name="location" label="Location for the new colleague" locations={props.locations} value="" />
          </div>
        )}
      </div>
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">What they work on</legend>
        {CONTACT_ROLES.map((role) => {
          const off = role === 'HIRING' && !props.hiringConnected
          return (
            <label key={role} className={cn('flex items-start gap-2 text-sm', off && 'text-muted-foreground')}>
              <input type="checkbox" name="roles" value={role} defaultChecked={role === 'HIRING' && !off} disabled={off} className="mt-1" />
              <span>
                <span className="font-medium">{CONTACT_ROLE_LABELS[role]}</span>: {CONTACT_ROLE_WHAT[role]}
                {off && ' (accept the organization’s invite first; hiring works through your company’s login)'}
              </span>
            </label>
          )
        })}
      </fieldset>
      <SubmitButton pendingLabel="Sending…">Send invite</SubmitButton>
      <Feedback r={r ?? null} />
      {r?.path && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            void navigator.clipboard.writeText(new URL(r.path!, window.location.origin).toString())
            setCopied(true)
            posthog.capture('employer_colleague_invite_link_copied', { slug: props.slug })
          }}
        >
          <Copy className="size-4" aria-hidden="true" />
          {copied ? 'Link copied' : 'Copy the invite link'}
        </Button>
      )}
    </form>
  )
}

/** A location: adjacent buttons for up to three sites (with "Any"), a dropdown for more (design-principles.md). In a form, a hidden input carries it. */
function LocationPick(props: { name: string; label: string; locations: string[]; value: string; onPick?: (v: string) => void }) {
  const [v, setV] = useState(props.value)
  const choose = (x: string) => {
    setV(x)
    props.onPick?.(x)
  }
  if (props.locations.length > 3) {
    return <NativeSelect name={props.name} aria-label={props.label} placeholder="Any location" defaultValue={v} onChange={choose} className="w-48" options={props.locations.map((l) => ({ value: l, label: l }))} />
  }
  return (
    <div role="group" aria-label={props.label} className="flex flex-wrap gap-1">
      <input type="hidden" name={props.name} value={v} />
      {['', ...props.locations].map((l) => (
        <Button key={l || 'any'} type="button" size="sm" variant={v === l ? 'secondary' : 'outline'} aria-pressed={v === l} onClick={() => choose(l)}>
          {l || 'Any location'}
        </Button>
      ))}
    </div>
  )
}

function ColleagueRow({ slug, c, locations, canManage }: { slug: string; c: ColleagueView; locations: string[]; canManage: boolean }) {
  const [pending, start] = useTransition()
  const [r, setR] = useState<ProResult | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [gone, setGone] = useState(false)
  if (gone) return <li className="px-4 py-3 text-sm text-muted-foreground">{c.email} removed.</li>
  return (
    <li className={cn('flex flex-wrap items-center gap-3 px-4 py-3', pending && 'cursor-wait')}>
      <div className="min-w-48 flex-1">
        <p className="text-sm font-medium">{c.email}</p>
        <p className="text-xs text-muted-foreground">
          {c.roles.map((x) => CONTACT_ROLE_LABELS[x]).join(', ') || 'No roles'} · {c.accepted ? 'Signed in' : 'Invited, not signed in yet'}
        </p>
      </div>
      {locations.length > 0 &&
        (canManage ? (
          <LocationPick
            name={`location-${c.id}`}
            label={`Location for ${c.email}`}
            locations={locations}
            value={c.location ?? ''}
            onPick={(v) => start(async () => setR((await setColleagueLocationAction(slug, c.id, v)) ?? null))}
          />
        ) : (
          <span className="text-xs text-muted-foreground">{c.location ?? 'Any location'}</span>
        ))}
      {canManage &&
        (confirming ? (
          <span className="flex items-center gap-2">
            <Button
              size="sm"
              variant="destructive"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const out = await removeColleagueAction(slug, c.id)
                  setR(out ?? null)
                  if (out?.ok) setGone(true)
                })
              }
            >
              Remove {c.email}
            </Button>
            <Button size="sm" variant="ghost" autoFocus onClick={() => setConfirming(false)}>
              Keep
            </Button>
          </span>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => setConfirming(true)}>
            Remove
          </Button>
        ))}
      <div className="w-full">
        <Feedback r={r} />
      </div>
    </li>
  )
}

function Locations({ slug, locations, canManage }: { slug: string; locations: string[]; canManage: boolean }) {
  const [text, setText] = useState(locations.join('\n'))
  const [pending, start] = useTransition()
  const [r, setR] = useState<ProResult | null>(null)
  return (
    <section aria-labelledby="locations" className={cn('space-y-2', pending && 'cursor-wait')}>
      <h2 id="locations" className="text-base font-semibold">
        Locations
      </h2>
      <p className="text-sm text-muted-foreground">One a line, such as “Downtown office” or “Shelbyville plant”. Each colleague can be set to one.</p>
      <Textarea aria-label="Your locations, one a line" className="max-w-md" rows={4} value={text} disabled={!canManage} onChange={(e) => setText(e.target.value)} />
      {canManage && (
        <Button disabled={pending} onClick={() => start(async () => setR((await saveLocationsAction(slug, text)) ?? null))}>
          {pending ? 'Saving…' : 'Save locations'}
        </Button>
      )}
      <Feedback r={r} />
    </section>
  )
}

// ── Careers page ────────────────────────────────────────────────────────────

export function CareersPageForm(props: { slug: string; pageUrl: string; color: string | null; intro: string | null; published: boolean; canEdit: boolean }) {
  const [color, setColor] = useState(props.color ?? '')
  const [intro, setIntro] = useState(props.intro ?? '')
  const [published, setPublished] = useState(props.published)
  const [pending, start] = useTransition()
  const [r, setR] = useState<ProResult | null>(null)
  const swatch = /^#[0-9a-f]{6}$/i.test(color) ? color : DEFAULT_BRAND_COLOR
  return (
    <section aria-labelledby="careers-page" className={cn('space-y-3 rounded-lg border border-primary/40 bg-card p-4', pending && 'cursor-wait')}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="careers-page" className="text-base font-semibold">
          Your careers page
        </h2>
        <a
          href={props.pageUrl}
          target="_blank"
          rel="noreferrer"
          onClick={() => posthog.capture('employer_careers_page_opened', { slug: props.slug, published })}
          className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
        >
          See the page <ExternalLink className="size-3" aria-hidden="true" />
        </a>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="brand-color">Brand colour</Label>
          <div className="flex items-center gap-2">
            <input type="color" aria-label="Pick a brand colour" value={swatch} disabled={!props.canEdit} onChange={(e) => setColor(e.target.value)} className="h-10 w-12 rounded border border-input" />
            <Input id="brand-color" className="w-32" placeholder={DEFAULT_BRAND_COLOR} value={color} disabled={!props.canEdit} onChange={(e) => setColor(e.target.value)} />
          </div>
        </div>
        <div className="space-y-1">
          <p className="text-sm font-medium">On the organization’s site</p>
          <div role="group" aria-label="Show your careers page" className="flex gap-1">
            <Button size="sm" variant={published ? 'secondary' : 'outline'} aria-pressed={published} disabled={!props.canEdit} onClick={() => setPublished(true)}>
              Published
            </Button>
            <Button size="sm" variant={!published ? 'secondary' : 'outline'} aria-pressed={!published} disabled={!props.canEdit} onClick={() => setPublished(false)}>
              Hidden
            </Button>
          </div>
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="careers-intro">A few lines for job seekers</Label>
        <Textarea id="careers-intro" rows={4} maxLength={INTRO_MAX} value={intro} disabled={!props.canEdit} onChange={(e) => setIntro(e.target.value)} placeholder="What you do, what it’s like to work here, and who you hire." />
        <p className="text-xs text-muted-foreground">
          {intro.length}/{INTRO_MAX}. Your logo comes from your company profile.
        </p>
      </div>
      {props.canEdit && (
        <Button disabled={pending} onClick={() => start(async () => setR((await saveCareersPageAction(props.slug, color, intro, published)) ?? null))}>
          {pending ? 'Saving…' : 'Save careers page'}
        </Button>
      )}
      <Feedback r={r} />
    </section>
  )
}

// ── The company's job system ────────────────────────────────────────────────

export function JobSystemForm(props: { slug: string; current: { url: string | null; label: string | null; status: string }; canEdit: boolean }) {
  const [link, setLink] = useState(props.current.url ?? '')
  const [pending, start] = useTransition()
  const [r, setR] = useState<ProResult | null>(null)
  return (
    <section aria-labelledby="job-system" className={cn('space-y-3', pending && 'cursor-wait')}>
      <h2 id="job-system" className="text-base font-semibold">
        Bring in jobs from your job system
      </h2>
      <p className="max-w-2xl text-sm text-muted-foreground">
        Paste your careers page or job board link. Greenhouse, Lever, Ashby, SmartRecruiters and Workday are read every day. For any other system, post your jobs directly here. New jobs come in for the
        organization’s review, then show on your careers page and the job board.
      </p>
      <p className="text-sm" role="status">
        <span className="font-medium">{props.current.label ?? 'Not connected'}</span>
        {props.current.label ? ` · ${props.current.status}` : ''}
      </p>
      {props.canEdit && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor="careers-link">Careers link</Label>
            <Input id="careers-link" className="w-96 max-w-full" placeholder="https://boards.greenhouse.io/yourcompany" value={link} onChange={(e) => setLink(e.target.value)} />
          </div>
          <Button disabled={pending || !link.trim()} onClick={() => start(async () => setR((await connectJobSystemAction(props.slug, link)) ?? null))}>
            {pending ? 'Connecting…' : props.current.url ? 'Update link' : 'Connect'}
          </Button>
        </div>
      )}
      {props.canEdit && !link.trim() && <p className="text-xs text-muted-foreground">Paste a link to connect.</p>}
      <Feedback r={r} />
    </section>
  )
}

// ── New hires: copy the welcome link ────────────────────────────────────────

export function CopyWelcomeLink({ slug, url }: { slug: string; url: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <Button
      variant="outline"
      onClick={() => {
        void navigator.clipboard.writeText(url)
        setCopied(true)
        posthog.capture('employer_newcomer_link_copied', { slug })
      }}
    >
      <Copy className="size-4" aria-hidden="true" />
      {copied ? 'Link copied' : 'Copy the welcome page link'}
    </Button>
  )
}

export function TrackedLink(props: { href: string; event: string; params: Record<string, unknown>; children: React.ReactNode; className?: string; sameTab?: boolean }) {
  return (
    <a href={props.href} target={props.sameTab ? undefined : '_blank'} rel={props.sameTab ? undefined : 'noreferrer'} className={props.className ?? 'text-primary hover:underline'} onClick={() => posthog.capture(props.event, props.params)}>
      {props.children}
    </a>
  )
}
