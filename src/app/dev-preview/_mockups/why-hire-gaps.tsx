'use client'

import type { AggregatedSkillGap } from '@/lib/jobs/job-skill-gap'
import { BestFitSkills } from '@/components/dashboard/why-hire/WhyHireView'

// The real "Do you have this?" questions with a stand-in for the save, so nothing is written.
const NO_ANSWERS = { resumeKeywords: [], confirmedSkillsHave: [], certifications: [], skillLevels: {}, skillsToBuild: [] }
const save = async () => {
  await new Promise((r) => setTimeout(r, 300))
  return { ok: true } as const
}

export const SampleBestFitSkills = ({ gap }: { gap: AggregatedSkillGap }) => <BestFitSkills gap={gap} member={NO_ANSWERS} onAnswer={save} />
