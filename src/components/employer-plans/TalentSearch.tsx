'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Mail, MapPin } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/native-select'
import { posthog } from '@/lib/posthog/client'
import { IntroAskButton } from '@/components/higher-ed/NetworkControls'
import { EMPTY_TALENT_FILTER, LEVEL_LABEL, talentMatches, talentOptions, talentOrder, type TalentFilter, type TalentPerson } from '@/lib/employer/pro-tools-rules'

// Talent search (Hiring and up): the organization's people who chose to share their profile with hiring companies. Filter by field,
// level and place, or only people planning to move here. Contact is an intro request; their email shows only after they say yes.

export type TalentView = TalentPerson & { intro: { status: string; email: string | null } | null }

const PAGE = 30

function Choice(props: { label: string; value: string; options: string[]; labelOf?: (v: string) => string; onChange: (v: string) => void }) {
  const id = `talent-${props.label.toLowerCase()}`
  const name = (v: string) => (props.labelOf ? props.labelOf(v) : v)
  // Up to four choices (with "Any") are buttons; more is a dropdown (design-principles.md).
  if (props.options.length <= 3) {
    return (
      <div className="space-y-1">
        <p className="text-xs font-medium text-muted-foreground">{props.label}</p>
        <div role="group" aria-label={props.label} className="flex flex-wrap gap-1">
          {['', ...props.options].map((v) => (
            <Button key={v || 'any'} size="sm" variant={props.value === v ? 'secondary' : 'outline'} aria-pressed={props.value === v} onClick={() => props.onChange(v)}>
              {v ? name(v) : 'Any'}
            </Button>
          ))}
        </div>
      </div>
    )
  }
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {props.label}
      </Label>
      <NativeSelect
        id={id}
        name={id}
        placeholder="Any"
        defaultValue={props.value}
        onChange={props.onChange}
        className="w-48"
        options={props.options.map((v) => ({ value: v, label: name(v) }))}
      />
    </div>
  )
}

export function TalentSearch(props: { slug: string; orgName: string; people: TalentView[]; canAsk: boolean }) {
  const [f, setF] = useState<TalentFilter>(EMPTY_TALENT_FILTER)
  const [shown, setShown] = useState(PAGE)
  // A dropdown keeps its own value; clearing the filters starts fresh ones.
  const [round, setRound] = useState(0)
  const { fields, levels } = useMemo(() => talentOptions(props.people), [props.people])
  const matches = useMemo(() => props.people.filter((p) => talentMatches(p, f)).sort(talentOrder), [props.people, f])
  const moving = props.people.filter((p) => p.movingHere).length

  // One event per settled search, not per keystroke.
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const t = setTimeout(() => posthog.capture('talent_search_filtered', { slug: props.slug, field: f.field || null, level: f.level || null, hasPlace: !!f.place.trim(), movingOnly: f.moving, results: matches.length }), 800)
    return () => clearTimeout(t)
  }, [f, matches.length, props.slug])

  const set = (patch: Partial<TalentFilter>) => {
    setF((x) => ({ ...x, ...patch }))
    setShown(PAGE)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-4 rounded-lg border border-border bg-card p-4">
        <Choice key={`field-${round}`} label="Field" value={f.field} options={fields} onChange={(field) => set({ field })} />
        <Choice key={`level-${round}`} label="Level" value={f.level} options={levels} labelOf={(v) => LEVEL_LABEL[v] ?? v} onChange={(level) => set({ level })} />
        <div className="space-y-1">
          <Label htmlFor="talent-place" className="text-xs text-muted-foreground">
            City or state
          </Label>
          <Input id="talent-place" className="w-44" placeholder="Louisville or KY" value={f.place} onChange={(e) => set({ place: e.target.value })} />
        </div>
        <Button variant={f.moving ? 'secondary' : 'outline'} aria-pressed={f.moving} onClick={() => set({ moving: !f.moving })} disabled={!moving && !f.moving}>
          Moving here only{moving ? ` (${moving})` : ''}
        </Button>
        {!moving && <p className="w-full text-xs text-muted-foreground">No one sharing with companies has said they plan to move here yet, so the moving filter is off.</p>}
      </div>

      <p className="text-sm text-muted-foreground" role="status">
        {matches.length.toLocaleString()} of {props.people.length.toLocaleString()} {props.people.length === 1 ? 'person' : 'people'}
      </p>

      {matches.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">
          No one matches. Clear a filter{f.place ? ' or try a state instead of a city' : ''}.
          <Button size="sm" variant="ghost" className="ml-2" onClick={() => {
              set(EMPTY_TALENT_FILTER)
              setRound((n) => n + 1)
            }}>
            Clear filters
          </Button>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {matches.slice(0, shown).map((p) => (
            <li key={p.memberId} className="space-y-2 rounded-lg border border-border bg-card p-4">
              <div>
                <p className="font-semibold">{p.name}</p>
                <p className="text-xs text-muted-foreground">{[p.field, p.level ? (LEVEL_LABEL[p.level] ?? p.level) : null].filter(Boolean).join(' · ') || 'Field not given'}</p>
                <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                  <MapPin className="size-3" aria-hidden="true" />
                  {[p.city, p.state].filter(Boolean).join(', ') || 'Location not given'}
                  {p.openToRelocation && !p.movingHere ? ' · open to relocating' : ''}
                </p>
                {p.movingHere && (
                  <p className="mt-1 text-xs font-medium text-success">
                    Planning to move here{p.movingWhen ? ` · ${p.movingWhen}` : ''}
                  </p>
                )}
                {p.summary && <p className="mt-2 line-clamp-3 text-sm">{p.summary}</p>}
              </div>
              <Contact slug={props.slug} p={p} canAsk={props.canAsk} />
            </li>
          ))}
        </ul>
      )}
      {matches.length > shown && (
        <Button variant="outline" onClick={() => setShown((n) => n + PAGE)}>
          Show {Math.min(PAGE, matches.length - shown)} more
        </Button>
      )}
      <p className="text-xs text-muted-foreground">
        Only people who chose to share their profile with {props.orgName}’s hiring companies are here. An intro request asks them first; you see their email only if they say yes.
      </p>
    </div>
  )
}

function Contact({ slug, p, canAsk }: { slug: string; p: TalentView; canAsk: boolean }) {
  if (p.intro?.status === 'ACCEPTED' && p.intro.email) {
    return (
      <a
        href={`mailto:${p.intro.email}`}
        onClick={() => posthog.capture('talent_search_emailed', { slug, memberId: p.memberId })}
        className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
      >
        <Mail className="size-4" aria-hidden="true" />
        Email {p.intro.email}
      </a>
    )
  }
  if (p.intro?.status === 'DECLINED') return <p className="text-xs text-muted-foreground">They said no to an intro.</p>
  if (p.intro) return <p className="text-xs text-muted-foreground">Intro requested. You’ll see their email here if they say yes.</p>
  if (!canAsk) return <p className="text-xs text-muted-foreground">Previewing: intro requests are sent from your company’s hiring login.</p>
  return (
    <div onClickCapture={() => posthog.capture('talent_search_intro_opened', { slug, memberId: p.memberId, movingHere: p.movingHere })}>
      <IntroAskButton slug={slug} memberId={p.memberId} done={null} />
    </div>
  )
}
