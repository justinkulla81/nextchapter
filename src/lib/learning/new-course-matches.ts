// Which courses added to the catalog this week go into a member's Tuesday Market Update. Pure, so it is tested
// without the database (src/test/new-course-matches.test.ts).
//
// Only courses tagged for the member's field go out (owner decision, 2026-11-30): a FUNCTION_TRAINING course whose
// keywords match the member's field, or a CERTIFICATION whose targetFunctions include it. AI_TRAINING courses carry no
// field (the weekly scan files a course under AI_TRAINING exactly when it found no field), so they never go out here.
// Field matching is the same as the Learn page's (build-learning-plan.ts), so the email and the page agree.
import type { CourseCategory, CourseSkillLevel } from '@prisma/client'
import { resolveContentFunction } from '@/lib/constants/match-by-function'
import { defaultSkillLevel } from '@/lib/constants/course-skill-level'

export interface NewCourse {
  id: string
  title: string
  url: string
  sponsor: string | null
  category: CourseCategory
  skillLevel: CourseSkillLevel
  free: boolean
  keywords: string[]
  targetFunctions: string[]
}

export interface CourseMember {
  primaryFunction: string | null
  secondaryFunction: string | null
  targetRoleType: string | null
  aiFlexibilityLevel: number | null
}

export interface NewCourseMatch {
  course: NewCourse
  /** The field the course is for, as the email names it ("marketing roles"). */
  field: string
}

const LEVEL_RANK: Record<CourseSkillLevel, number> = { BEGINNER: 0, INTERMEDIATE: 1, ADVANCED: 2 }

/** Courses this member gets, at most `max`, the one nearest their AI level first. */
export function matchNewCourses(courses: NewCourse[], member: CourseMember, max = 2): NewCourseMatch[] {
  const current = member.primaryFunction
  const target = member.targetRoleType ? resolveContentFunction(null, member.targetRoleType) : null
  const content = target ?? current
  // Function training follows where the member is headed (plus a secondary field); certifications, their background and target.
  const contentFunctions = unique([content, member.secondaryFunction])
  const certFunctions = unique([current, member.secondaryFunction, target])
  const level = LEVEL_RANK[defaultSkillLevel(member.aiFlexibilityLevel)]

  const out: NewCourseMatch[] = []
  for (const course of courses) {
    let field: string | undefined
    if (course.category === 'FUNCTION_TRAINING') {
      field = contentFunctions.find((fn) => course.keywords.some((k) => k && fn.toLowerCase().includes(k.toLowerCase())))
    } else if (course.category === 'CERTIFICATION') {
      field = certFunctions.find((fn) => course.targetFunctions.includes(fn))
    }
    if (field) out.push({ course, field })
  }
  return out
    .map((m, i) => ({ m, i }))
    .sort((a, b) => Math.abs(LEVEL_RANK[a.m.course.skillLevel] - level) - Math.abs(LEVEL_RANK[b.m.course.skillLevel] - level) || a.i - b.i)
    .slice(0, max)
    .map((x) => x.m)
}

function unique(values: (string | null)[]): string[] {
  return Array.from(new Set(values.filter((v): v is string => !!v)))
}
