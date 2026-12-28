import { isInternshipJob } from '@/lib/jobs/work-type'

// Professional internships and co-ops: the one rule for which internships NextChapter keeps (owner, 2026-12-10 for the
// Louisville region; 2026-12-21 for every feed, when internships became a journey of the core product, docs/internship-journey.md).
// A kept internship is stored with employmentType 'internship' at the entry level. It shows only in the internship journey
// (the student board at /jobs/internships), the Higher Ed portals and org boards that opt in; the mid-career member board,
// alumni jobs and mid-career job-search emails drop it (isInternshipJob, notInternshipWhere, the public job page rules).
// Hourly, frontline and clerical "internships", student-worker jobs and externships stay out, as do part-time-by-title and
// summer-camp roles. Title only, so a feed can decide what is worth fetching. No database access.

// isInternshipJob's title test misses a co-op named last ("Engineer Co-Op", "Accounting Co-op (Spring 2027)"); never the
// cooperative-marketing jobs ("Co-op Marketing Manager", "Co-op Advertising Specialist").
const TRAILING_COOP = /\bco-?op\b\s*($|[-–—(|,:/]|\d{4}\b|(student|term|position|program|rotation)\b)/i
const COOP_BUSINESS = /\bco-?op\s+(marketing|advertising|fund|funds|program manager|analyst|manager|specialist|coordinator|accounts?)\b/i

/** A degree-track field the internship is in. */
const INTERN_FIELD = new RegExp(String.raw`\b(` + [
  'business', 'finance', 'financial', 'accounting', 'accountant', 'audit\\w*', 'tax', 'treasury', 'actuar\\w*', 'econom\\w*', 'banking', 'investment\\w*',
  'credit', 'risk', 'underwriting', 'insurance', 'wealth', 'fp&a', 'strategy', 'strategic', 'consulting', 'analyst', 'analytics', 'analysis',
  'data', 'statistic\\w*', 'research', 'engineer\\w*', 'software', 'developer', 'development', 'programming', 'it', 'technology', 'information technology',
  'information systems', 'computer', 'cyber\\s?security', 'cyber', 'information security', 'network', 'cloud', 'devops', 'web', 'digital', 'ux', 'ui',
  'product', 'design', 'designer', 'graphic', 'marketing', 'brand', 'communications?', 'public relations', 'pr', 'media', 'content', 'social media',
  'journalism', 'hr', 'human resources', 'people', 'talent', 'recruit\\w*', 'compensation', 'benefits', 'legal', 'law', 'paralegal', 'policy',
  'compliance', 'regulatory', 'government relations', 'public affairs', 'supply chain', 'logistics', 'procurement', 'purchasing', 'sourcing',
  'operations', 'project', 'program management', 'quality', 'manufacturing', 'process', 'industrial', 'mechanical', 'electrical', 'civil',
  'chemical', 'environmental', 'sustainability', 'energy', 'safety', 'ehs', 'architecture', 'architectural', 'planning', 'urban', 'gis',
  'science', 'scientist', 'chemistry', 'biology', 'laboratory research', 'r&d', 'pharmacy', 'pharmacist', 'pharmd', 'nursing', 'nurse', 'clinical',
  'physical therapy', 'occupational therapy', 'respiratory therapy', 'casualty', 'dietetic\\w*', 'public health', 'health administration', 'healthcare administration',
  'health informatics', 'informatics', 'epidemiolog\\w*', 'social work', 'counseling', 'psychology', 'sales operations', 'business development',
  'corporate', 'commercial', 'real estate', 'construction management', 'estimating', 'facilities management', 'grants?', 'nonprofit',
].join('|') + String.raw`)\b`, 'i')

/** Hourly, frontline, clerical and student-worker roles that call themselves internships; never a degree-track one. */
const INTERN_VETO = new RegExp(String.raw`\b(` + [
  'student workers?', 'work[- ]study', 'extern', 'externship', 'student nurse', 'nurse extern', 'aide', 'assistant', 'clerk', 'clerical', 'receptionist',
  'front desk', 'office support', 'data entry', 'mailroom', 'file clerk', 'cashier', 'retail', 'store', 'sales associate', 'warehouse', 'driver',
  'delivery', 'food', 'kitchen', 'cook', 'server', 'barista', 'custodial', 'custodian', 'janitor\\w*', 'housekeep\\w*', 'maintenance', 'grounds',
  'landscap\\w*', 'lawn', 'golf', 'lifeguard', 'camp', 'counselor-in-training', 'recreation', 'youth', 'child ?care', 'daycare', 'farm',
  'laborers?', 'general labor', 'production worker', 'line worker', 'assembly', 'operator', 'technician', 'tech', 'patient care', 'cna', 'caregiver', 'valet',
  'parking', 'security officer', 'guard', 'brand ambassador', 'ambassador', 'canvass\\w*', 'tour guide', 'event staff', 'hourly', 'seasonal',
  'part[- ]time', 'temporary', 'temp', 'volunteer', 'unpaid', 'tutor', 'high school',
].join('|') + String.raw`)\b`, 'i')

/** A professional internship or co-op (degree-track field) we keep (title only, so it can decide what is worth fetching). */
export function professionalInternship(title: string): boolean {
  const intern = isInternshipJob({ title }) || (TRAILING_COOP.test(title) && !COOP_BUSINESS.test(title))
  return intern && !INTERN_VETO.test(title) && INTERN_FIELD.test(title)
}

/** The level a kept internship is stored at: the board's lowest (entry-level professional). */
export const INTERNSHIP_LEVEL = 'ENTRY_IC'
