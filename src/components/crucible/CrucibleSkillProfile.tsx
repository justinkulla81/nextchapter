import type { CrucibleSkill } from '@/lib/crucible/skill-profile'

// Three scored skills, each with its level, how it's worked out and the evidence, and follow-through, a record of what the
// person did with no number.
// Shared by the results screen and the public proof page so both say the
// same thing.
export function CrucibleSkillProfile({ skills }: { skills: CrucibleSkill[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {skills.map((skill) => (
        <div key={skill.key} className="rounded-lg border border-border bg-white p-4">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-sm font-semibold text-foreground">{skill.label}</p>
            <p className="text-lg font-bold text-foreground">
              {skill.record ? (
                <span className="text-xs font-medium text-muted-foreground">What they did</span>
              ) : skill.level == null ? (
                <span className="text-xs font-medium text-muted-foreground">Not measured</span>
              ) : (
                skill.level
              )}
            </p>
          </div>
          {skill.level != null && (
            <div className="mt-1.5 h-1.5 rounded-full bg-border" aria-hidden>
              <div className="h-1.5 rounded-full bg-navy" style={{ width: `${skill.level}%` }} />
            </div>
          )}
          <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-muted-foreground">
            {skill.evidence.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-muted-foreground/80">{skill.basis}</p>
        </div>
      ))}
    </div>
  )
}
