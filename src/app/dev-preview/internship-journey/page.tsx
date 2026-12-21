import { StudentBranch, type SampleInternship, type SampleRole } from './StudentBranch'

// The internship journey's student branch, with sample data (made-up postings at real-sounding but sample employers).
// Open a step directly with ?step=what|school|where|matches|track|convert.

const I = (id: string, title: string, company: string, city: string, state: string, field: SampleInternship['field'], term: SampleInternship['term'], deadline: string, pay: string | null): SampleInternship => ({ id, title, company, city, state, field, term, deadline, pay })

const INTERNSHIPS: SampleInternship[] = [
  I('s1', 'Finance Intern, Summer 2027', 'Sample Health Co.', 'Louisville', 'KY', 'finance', 'summer', 'Jan 15', 'Paid: $22–26/hr'),
  I('s2', 'FP&A Summer Analyst Intern', 'Sample Distilling Group', 'Louisville', 'KY', 'finance', 'summer', 'Jan 31', 'Paid: $24/hr'),
  I('s3', 'Treasury Intern (Summer 2027)', 'Sample Utilities', 'Lexington', 'KY', 'finance', 'summer', 'Feb 1', null),
  I('s4', 'Investment Banking Summer Analyst', 'Sample Capital Partners', 'Chicago', 'IL', 'finance', 'summer', 'Feb 14', 'Paid: $50/hr'),
  I('s5', 'Corporate Finance Co-op, Fall 2027', 'Sample Appliances', 'Louisville', 'KY', 'finance', 'co_op', 'Mar 1', 'Paid: $21/hr'),
  I('s6', 'Audit Intern, Summer 2027', 'Sample & Young LLP', 'Nashville', 'TN', 'finance', 'summer', 'Mar 15', 'Paid: $28/hr'),
  I('s7', 'Software Engineering Intern', 'Sample Logistics', 'Louisville', 'KY', 'software', 'summer', 'Jan 20', 'Paid: $30/hr'),
]
const ROLES: SampleRole[] = [
  { id: 'r1', title: 'Financial Analyst I', company: 'Sample Health Co.', city: 'Louisville, KY', sameEmployer: true },
  { id: 'r2', title: 'Staff Accountant', company: 'Sample Health Co.', city: 'Louisville, KY', sameEmployer: true },
  { id: 'r3', title: 'Junior Financial Analyst', company: 'Sample Distilling Group', city: 'Louisville, KY', sameEmployer: false },
  { id: 'r4', title: 'Treasury Analyst', company: 'Sample Utilities', city: 'Lexington, KY', sameEmployer: false },
]

type Step = 'what' | 'school' | 'where' | 'matches' | 'track' | 'convert'
const STEPS = ['what', 'school', 'where', 'matches', 'track', 'convert']

export default async function InternshipJourneyPreview({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const s = (await searchParams).step
  return <StudentBranch internships={INTERNSHIPS} roles={ROLES} initialStep={(s && STEPS.includes(s) ? s : 'what') as Step} />
}
