import { readMemberProfile } from '@/lib/workforce/member-profile'
import { MemberProfileForm } from './MemberProfileForm'
import { JobSourceAsk } from '@/components/employer/JobSourceAsk'
import { needsJobSource } from '@/lib/employer/job-source-ask-server'
import { memberJobSourceAction } from '@/app/i/[slug]/(portal)/member-profile-actions'

// The public profile editor for one member company, with its saved values. Used in the company's own view and in Member companies.
export async function MemberProfileEditor({ slug, as, member, orgName }: { slug: string; as: 'company' | 'org'; member: { id: string; name: string }; orgName: string }) {
  // The company itself is asked once where it posts jobs, when we read none for it (src/lib/employer/job-source-ask.ts).
  const [p, askJobs] = await Promise.all([readMemberProfile(member.id), as === 'company' ? needsJobSource(member.name) : Promise.resolve(false)])
  return (
    <section aria-labelledby={`profile-${member.id}`} className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div>
        <h2 id={`profile-${member.id}`} className="text-base font-semibold">
          {as === 'company' ? 'Your public profile' : `${member.name}'s public profile`}
        </h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          What job seekers see on {as === 'company' ? 'your' : `${member.name}'s`} NextChapter employer page, next to {as === 'company' ? 'your' : 'its'} live jobs: what
          {as === 'company' ? ' you do' : ' it does'}, why work there, benefits, and whether {as === 'company' ? 'you' : 'it'} would hire someone who moves for the job.
        </p>
      </div>
      {askJobs && <JobSourceAsk via="member_profile" submit={memberJobSourceAction.bind(null, slug)} />}
      <MemberProfileForm slug={slug} as={as} memberCompanyId={member.id} companyName={member.name} orgName={orgName} openRoles={0} initial={p} />
    </section>
  )
}
