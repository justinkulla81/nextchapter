import type { PortalKey } from '@/lib/marketing/plans'
import type { PortalJsonLdInput, PortalSeo } from '@/lib/marketing/portal-seo'

// What a 2027 organization page says (owner, 2026-12-30). One component draws all of them:
// src/components/marketing/refresh/OrgPage.tsx. Keep it short: one headline, a two-sentence lead, three columns, three steps, a few questions.

/** A screenshot under public/marketing, rendered by scripts/marketing/render-screenshots.mjs from a sample-data preview. */
export interface PortalVisual {
  src: string
  width: number
  height: number
  alt: string
  title: string
  /** One sentence: what the screen is for. Shown on the ad pages (src/lib/marketing/lead-landing.ts). */
  why: string
}

export interface OrgPageItem {
  title: string
  body: string
  link?: { label: string; href: string }
}

export interface OrgPageContent {
  /** The analytics key for this page: it travels with every event the page fires. */
  analyticsKey: string
  path: string
  headline: string
  lead: string
  /** The page's one orange button. '#talk' means the short form at the bottom is the action; anything else is repeated above a quiet form. */
  primary: { label: string; href: string }
  /** At most one text link beside it. */
  secondary?: { label: string; href: string }
  note?: string
  loginHref: string
  picture: PortalVisual
  pictureNote: string
  /** Who gets what: three columns. */
  sides: { title: string; items: OrgPageItem[] }
  /** A second row of three, for a page that speaks to several offices. */
  more?: { title: string; items: OrgPageItem[] }
  steps: { title: string; body: string }[]
  /** Pages whose action is "Claim your page": pick a state, open the directory. Anchor: #claim. */
  claim?: { title: string; lead: string; directory: { path: string; noun: string } }
  /** Whose plans the "See what each plan includes" link opens, and the plan names in the structured data. */
  plansFor: PortalKey[]
  /** The employer overview also names the plan that spans every employer section. */
  includeBundle?: boolean
  faq: { q: string; a: string }[]
  closing: { title: string; lead: string; founderLine?: boolean }
  /** Goes where every contact message goes. `source` must be in the allowlist in src/app/contact/actions.ts. `request` is the message when the visitor writes none. */
  form: { source: string; request: string; button: string; audience?: 'ORGANIZATION' | 'COACH_RECRUITER'; orgLabel?: string }
  footerLinks?: { href: string; label: string }[]
  jsonLd: Omit<PortalJsonLdInput, 'path' | 'planNames' | 'faq'>
}

/** One public partner page: its metadata and its content. src/test/portal-pages.test.ts checks every entry in index.ts. */
export interface PortalPageDef {
  seo: PortalSeo
  content: OrgPageContent
}
