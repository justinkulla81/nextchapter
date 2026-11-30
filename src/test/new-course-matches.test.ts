import { describe, expect, it } from 'vitest'
import { matchNewCourses, type NewCourse, type CourseMember } from '@/lib/learning/new-course-matches'

const course = (over: Partial<NewCourse>): NewCourse => ({
  id: over.id ?? 'c1', title: 'A course', url: 'https://example.com/c', sponsor: null, category: 'FUNCTION_TRAINING',
  skillLevel: 'INTERMEDIATE', free: true, keywords: [], targetFunctions: [], ...over,
})
const member = (over: Partial<CourseMember>): CourseMember => ({
  primaryFunction: null, secondaryFunction: null, targetRoleType: null, aiFlexibilityLevel: null, ...over,
})

describe('matchNewCourses', () => {
  it('sends a field course only to members in that field', () => {
    const c = course({ keywords: ['marketing'] })
    expect(matchNewCourses([c], member({ primaryFunction: 'Marketing' }))).toEqual([{ course: c, field: 'Marketing' }])
    expect(matchNewCourses([c], member({ primaryFunction: 'Finance' }))).toEqual([])
  })

  it('never sends an AI course with no field', () => {
    const c = course({ category: 'AI_TRAINING', keywords: [] })
    expect(matchNewCourses([c], member({ primaryFunction: 'Marketing', aiFlexibilityLevel: 90 }))).toEqual([])
  })

  it('follows the target role over the current field', () => {
    const c = course({ keywords: ['finance'] })
    expect(matchNewCourses([c], member({ primaryFunction: 'Operations', targetRoleType: 'VP Finance' }))).toHaveLength(1)
  })

  it('matches a certification by background or target field', () => {
    const c = course({ category: 'CERTIFICATION', targetFunctions: ['Legal'] })
    expect(matchNewCourses([c], member({ primaryFunction: 'Legal' }))).toHaveLength(1)
    expect(matchNewCourses([c], member({ primaryFunction: 'Sales', targetRoleType: 'General Counsel' }))).toHaveLength(1)
    expect(matchNewCourses([c], member({ primaryFunction: 'Sales' }))).toEqual([])
  })

  it('sends at most two, nearest the member level first', () => {
    const adv = course({ id: 'a', keywords: ['sales'], skillLevel: 'ADVANCED' })
    const mid = course({ id: 'm', keywords: ['sales'], skillLevel: 'INTERMEDIATE' })
    const beg = course({ id: 'b', keywords: ['sales'], skillLevel: 'BEGINNER' })
    const got = matchNewCourses([adv, mid, beg], member({ primaryFunction: 'Sales', aiFlexibilityLevel: 10 }))
    expect(got.map((m) => m.course.id)).toEqual(['b', 'm'])
  })

  it('sends nothing to a member with no field', () => {
    expect(matchNewCourses([course({ keywords: ['sales'] })], member({}))).toEqual([])
  })
})
