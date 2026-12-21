import { MemberProfileViewed } from './MemberProfileViewed'

// A member company's own profile on its employer page (https://launchyournextchapter.com/employers/<slug>): what it does, why work
// here, benefits, and the "considers relocating candidates" badge, under the organization it is a member of. The company's live
// jobs are the page's own "Open roles" list. Also drawn in the portal editor as the preview.

export interface MemberProfileView {
  memberCompanyId: string
  orgName: string
  companyName: string
  logoUrl: string | null
  about: string | null
  whyWorkHere: string | null
  benefits: string[]
  considersRelocation: boolean
  openRoles: number
}

export function MemberProfileSection({ p, track = true, headingClass = 'text-xl font-semibold' }: { p: MemberProfileView; track?: boolean; headingClass?: string }) {
  return (
    <section aria-labelledby={`member-${p.memberCompanyId}`} className="mt-10 rounded-xl border border-border bg-white p-6">
      {track && <MemberProfileViewed memberCompanyId={p.memberCompanyId} orgName={p.orgName} openRoles={p.openRoles} considersRelocation={p.considersRelocation} />}
      <div className="flex flex-wrap items-center gap-4">
        {p.logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.logoUrl} alt={`${p.companyName} logo`} className="size-14 rounded-lg border border-border bg-white object-contain p-1" />
        )}
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">Member of {p.orgName}</p>
          <h2 id={`member-${p.memberCompanyId}`} className={headingClass}>
            Working at {p.companyName}
          </h2>
        </div>
        {p.considersRelocation && (
          <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-900">Considers relocating candidates</span>
        )}
      </div>
      {p.about && <p className="mt-4 max-w-3xl text-sm">{p.about}</p>}
      {p.whyWorkHere && (
        <div className="mt-4 max-w-3xl">
          <h3 className="text-sm font-semibold">Why work here</h3>
          <p className="mt-1 text-sm text-muted-foreground">{p.whyWorkHere}</p>
        </div>
      )}
      {p.benefits.length > 0 && (
        <div className="mt-4">
          <h3 className="text-sm font-semibold">Benefits</h3>
          <ul className="mt-2 flex flex-wrap gap-2 text-sm">
            {p.benefits.map((b) => (
              <li key={b} className="rounded-full bg-muted px-3 py-1">
                {b}
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="mt-4 text-xs text-muted-foreground">
        Written by {p.companyName} or {p.orgName}.{p.openRoles > 0 ? ` ${p.openRoles.toLocaleString()} open ${p.openRoles === 1 ? 'role is' : 'roles are'} listed on this page.` : ''}
      </p>
    </section>
  )
}
