import { FRONTLINE, type RungName } from '@/lib/jobs/job-seniority-rules.generated'

// Phase 1 of the coverage plan (owner approved 2026-12-19: "make sure the jobs really are professional jobs").
// A dry run on 2026-12-19 found every import-screen rejection had one cause: the title ladder didn't know the role and left it at
// OTHER, below the floor. That threw out "Math Teacher", "Registered Nurse II - PICU", "Clinical Oncology Pharmacist",
// "Thin Films Equipment Engineer" and "Electrical Safety Coordinator" with the bus drivers and cooks. This names the professional
// families the ladder misses, each with a strict veto, so a licensed or degree-level professional role passes and the
// assistant, aide, substitute, coach, technician and frontline roles beside it do not.
// It is narrower than the Census "professional and related" group on purpose: teacher assistants, LPNs and technicians are in
// that group but are not taken here.

// ---- The owner-reviewed title rules (from the Louisville regional screen, 2026-12-10/11), now for every feed. ----

/** Never let in by this screen: not full-time, a trainee, or a support role. */
export const NOT_THIS = new RegExp(String.raw`\b(part[- ]?time|prn|per diem|pool|float pool|temporary|temp|seasonal|weekend|on[- ]?call|contingent|casual|intern|internship|substitute|adjunct|visiting|extern|externship|student|resident|residency|fellow|fellowship|trainee|apprentice|co-?op|volunteer|assistant|asst|aide|tech|technician|lpn|licensed practical|cna|nursing assistant|patient care|sitter|unit secretary|clerk|scheduler|receptionist|coordinator|representative|associate|cashier|driver|operator|security officer|public safety|police (officer|recruit|lateral\w*|cadet|sergeant|lieutenant|captain)|custodian|housekeep\w*|cook|server|crew|team member|shift lead\w*|store|restaurant|kitchen|warehouse|maintenance)\b`, 'i')

// Clinical and behavioral-health practitioners, with the level stored for each.
const CLINICAL: { re: RegExp; level: string }[] = [
  { re: /\b(physician|hospitalist|nocturnist|psychiatrist|surgeon|anesthesiologist|radiologist|pathologist|cardiologist|oncologist|neurologist|pediatrician|obstetrician|gynecologist|intensivist|internist|crna|nurse anesthetist|nurse practitioner|aprn|np|physician assistant|pa-c|psychologist|pharmacist|dentist|optometrist|audiologist)s?\b/i, level: 'MID_IC' },
  { re: /\b(rn|registered nurse|nurse|nursing (supervisor|director|manager|educator))\b/i, level: 'EARLY_IC' },
  { re: /\b(physical|occupational|speech|respiratory|behavioral|mental health|family|marriage|music|recreational|art) therapist\b|\b(therapist|social worker|lcsw|csw|lpcc?|counselor|clinician|dietitian|nutritionist|technologist|sonographer|dosimetrist|perfusionist|chaplain|case manager|care manager|psychometrist|genetic counselor)\b/i, level: 'EARLY_IC' },
]

// Professional titles the import screen misreads, with the level for each: the job is a professional one whatever the
// screen's rung says (a bank's officer title, a plant's engineer, a finance or engineering supervisor).
const PROFESSIONAL: { re: RegExp; level: string }[] = [
  { re: /\b(senior|sr\.?|lead|principal)\b.*\b(engineer\w*|analyst|accountant|scientist|architect|developer)\b/i, level: 'SENIOR_IC' },
  { re: /\b(finance|financial|accounting|engineering|quality|it|information technology|hr|human resources|payroll|procurement|purchasing|logistics|supply chain|mp&l|materials? (planning|management)|program|project|controls|cycle check|launch|safety|ehs|environmental health)\b.*\b(supervisor|manager|lead)\b/i, level: 'MANAGER' },
  { re: /\b(supervisor|manager)\b.*\b(finance|accounting|engineering|quality|procurement|purchasing|logistics|supply chain)\b/i, level: 'MANAGER' },
  { re: /\b(banking|loan|lending|credit|trust|compliance|finance|financial|business banking|private banking|wealth|investment) officer\b/i, level: 'EARLY_IC' },
  { re: /\b(engineer\w*|engineering specialist|quality engineering specialist|analyst|accountant|auditor|underwriter|actuary|planner|buyer|scientist|architect|developer|programmer|attorney|paralegal|reporter|editor|producer|wealth management advisor|financial advisor|commercial lender)\b/i, level: 'EARLY_IC' },
]

// Teachers and faculty (added 2026-12-11, same scope): a classroom teacher's or a professor's job asks for a bachelor's or
// more. Substitute, adjunct, visiting, assistant (teacher's), aide and part-time roles stay out by NOT_THIS; "assistant
// professor" and "associate professor" are faculty ranks, so those two words are read as the rank, not a support role.
const EDUCATION: { re: RegExp; level: string }[] = [
  { re: /\b(professor|faculty)\b/i, level: 'MID_IC' },
  { re: /\b(teacher|lecturer|instructor|librarian|media specialist|school counselor|guidance counselor|interventionist|(instructional|implementation|academic|literacy|math|reading) coach|reading specialist|speech[- ]language pathologist|school psychologist)\b/i, level: 'EARLY_IC' },
  // A district's own wording for a teaching vacancy ("Elementary Position for 2026-27", "Social Studies Position").
  { re: /\b(elementary|primary|middle school|high school|social studies|science|math\w*|english|ela|history|art|music|spanish|french|special education|ece)\b.*\bposition\b/i, level: 'EARLY_IC' },
]

/** Instructors and teachers whose job asks for no degree: a sport, a vehicle, a skill course, child care. */
const NOT_CLASSROOM = /\b(fitness|swim\w*|driving|driver|cdl|aerobics|yoga|zumba|pilates|dance|golf|tennis|ski|lifeguard|firearms?|cpr|first aid|flight|cycling|spin|martial|karate|child ?care|daycare|day care|infant|toddler|head start|camp)\b/i

/** The level this screen lets a title in at, or null when it does not (the import screen still decides those). */
export function professionalTitleLevel(title: string): string | null {
  const t = title
    .replace(/\s+/g, ' ')
    .replace(/\bfull[- ]?time (and|or|\/) part[- ]?time\b/gi, 'full-time')
    .trim()
  // A faculty rank names the job, not a support role: read the rank as "professor".
  const ranked = t.replace(/\b(assistant|associate)( clinical| teaching| research)? professor\b/gi, 'professor')
    // A physician assistant is a clinician (PA-C), not an assistant.
    .replace(/\bphysician assistants?\b/gi, 'physician (pa-c)')
  if (NOT_THIS.test(ranked) || FRONTLINE.test(ranked.toLowerCase())) return null
  for (const { re, level } of [...CLINICAL, ...PROFESSIONAL]) if (re.test(ranked)) return level
  if (NOT_CLASSROOM.test(ranked)) return null
  for (const { re, level } of EDUCATION) if (re.test(ranked)) return level
  return null
}

// ---- More professional families those rules don't name (analysts, specialists, developers), under the same exclusions. ----

type Family = { name: string; pattern: RegExp; veto?: RegExp; level: 'MID' | 'EARLY' }

const B = (s: string) => new RegExp(`\\b(${s})\\b`, 'i')

// Never a professional role, whatever family word it carries.
const GLOBAL_VETO = B([
  'aides?', 'paraprofessionals?', 'paraeducators?', 'para', 'substitutes?', 'subs?', 'lts', 'long[- ]term sub', 'tutor', 'volunteer', 'intern', 'internship', 'summer',
  'extern', 'co-?op', 'student worker', 'work study', 'camp', 'lifeguard', 'caregiver', 'cna', 'lpn', 'lvn',
  'licensed (practical|vocational) nurse', 'nurs(e|ing) (assistant|aide|tech|technician)', 'patient care (tech|technician|assistant)',
  'medical assistant', 'dental assistant', 'pharmacy (tech|technician|assistant)', 'physical therapist assistant', 'pta',
  '(occupational|physical) therapy assistant', 'cota', 'ota', 'home health aide', 'driver', 'custodian', 'custodial', 'janitor',
  'cashier', 'cook', 'housekeep(er|ing)', 'security (guard|officer)', 'police officer', 'correction(al|s) officer', 'detention',
  'clerk', 'technician', 'office support', 'journeyman', 'school plant', 'after ?school', 'after-school', 'before and after',
  'new home consultant', 'home consultant', 'sales consultant', 'bus', 'monitor',
].join('|'))

// "Assistant" marks a support role (an SLP assistant, a loan officer assistant), except in these professional titles.
const ASSISTANT = /\bassistant\b/i
const ASSISTANT_OK = /\b(assistant (or associate )?professor|physician assistant|assistant (attorney|district attorney|public defender|city attorney|county attorney|general counsel|counsel|controller|engineer|scientist|actuary|treasurer|superintendent|dean|provost))\b/i

const FAMILIES: Family[] = [
  {
    name: 'teacher',
    pattern: B('teacher|teaching position|educator|professor|lecturer|faculty|librarian|media specialist|interventionist|reading specialist|' +
      'instructional (coach|specialist|designer|technologist)|(literacy|math|academic|learning) coach|curriculum (specialist|coordinator|writer|developer)|' +
      'special education (teacher|coordinator|specialist)|instructional strategist'),
    veto: B('teacher\'?s? (assistant|aide|associate)|assistant teacher|associate teacher|student teacher|' +
      'child ?care|day ?care|infant|toddler|preschool|pre-school|nursery|swim|dance|fitness|yoga|driving|ski|music lesson|private lesson'),
    level: 'MID',
  },
  {
    name: 'nurse',
    pattern: B('registered nurse|rn|bsn|nurse practitioner|aprn|crna|nurse anesthetist|certified nurse midwife|clinical nurse|school nurse|' +
      'nurse (manager|educator|navigator|case manager|specialist|consultant|informaticist|coordinator|supervisor|planner|reviewer|auditor)|' +
      'charge nurse|travel nurse|staff nurse|nurse - |nurse,|rn -|rn,|nurse \\('),
    level: 'MID',
  },
  {
    name: 'clinician',
    pattern: B('pharmacist|physician|hospitalist|surgeon|psychiatrist|psychologist|anesthesiologist|radiologist|pathologist|' +
      'physician assistant|pa-c|optometrist|dentist|audiologist|dietitian|nutritionist|midwife|chiropractor|genetic counselor|' +
      'speech[- ]language pathologist|slp|(physical|occupational|respiratory|speech|radiation|recreational|music|art|marriage and family|' +
      'mental health|behavioral health|family|licensed) therapist|therapist|bcba|behavior analyst|social worker|lcsw|lmsw|msw|' +
      '(mental health|licensed professional|school|guidance|substance (abuse|use)|addiction|rehabilitation|career|admissions|financial aid|academic) counselor|' +
      '(medical|clinical) laboratory scientist|medical technologist|(radiologic|mri|ct|nuclear medicine|cardiovascular|vascular) technologist|' +
      'sonographer|perfusionist|epidemiologist|case manager|care manager|utilization review|clinical research (associate|coordinator)|' +
      'veterinarian|dvm'),
    veto: B('camp counselor|youth counselor|peer|residential counselor|resident counselor|therapist (aide|tech)|massage|' +
      'physician (scheduler|recruiter|liaison)|counselor (aide|assistant)'),
    level: 'MID',
  },
  {
    name: 'engineer',
    pattern: B('engineer|engineering|scientist|chemist|biologist|microbiologist|geologist|geophysicist|hydrologist|physicist|' +
      'statistician|biostatistician|mathematician|actuary|actuarial|economist|architect|urban planner|planner|' +
      'professional land surveyor|toxicologist|meteorologist|astronomer|ecologist|environmental specialist'),
    veto: B('operating engineer|stationary engineer|building engineer|maintenance engineer|locomotive engineer|' +
      'firefighter|fire engineer|engineer(ing)? (tech|technician|aide|assistant|clerk)|sound engineer|' +
      'production planner|event planner|wedding planner|meal planner|floor planner|maintenance planner|day planner|' +
      'landscape (laborer|crew)|engineered|engineering (helper|laborer)|crew'),
    level: 'MID',
  },
  {
    name: 'legal-finance',
    pattern: B('attorney|lawyer|counsel|paralegal|legal assistant|accountant|accounting|auditor|controller|underwriter|' +
      'actuary|tax (preparer|associate|specialist|analyst|advisor)|financial (advisor|planner|analyst)|treasury|' +
      'loan officer|credit analyst|investment|portfolio|wealth|trust officer|claims (adjuster|examiner)|appraiser|' +
      'budget (analyst|officer)|grants? (manager|writer|officer|administrator|specialist|accountant)'),
    veto: B('accounts? (payable|receivable) (clerk|assistant)|billing clerk|bookkeeping clerk'),
    level: 'EARLY',
  },
  {
    name: 'analyst-specialist',
    // A specialist, coordinator, administrator or officer counts only in a named professional field.
    pattern: new RegExp('\\b(' + [
      'hr|human resources|people|benefits|payroll|compensation|recruiting|recruitment|talent acquisition|talent|learning|training|' +
      'organizational development|marketing|communications?|public relations|media relations|social media|content|digital|brand|' +
      'procurement|purchasing|sourcing|supply chain|logistics|contracts?|contracting|compliance|risk|regulatory|quality assurance|' +
      'quality|policy|research|data|analytics|business|systems?|it|information technology|technology|network|cyber ?security|' +
      'information security|privacy|database|cloud|application|software|program|project|grants?|development|fundraising|donor|' +
      'clinical research|reimbursement|revenue cycle|health information|medical coding|coding|instructional|curriculum|assessment|' +
      'accreditation|institutional research|enrollment|admissions|financial aid|registrar|alumni|events?|sustainability|' +
      'environmental|environmental health and safety|health and safety|ehs|emergency management|economic development|community development|housing|planning|gis|' +
      'investigat(ive|ions)|fraud|audit|tax|finance|financial|budget|pricing|sales operations|operations research|' +
      'product|ux|user experience|customer success|implementation|integration|solutions|technical'
    ].join('') + ')\\s+(specialist|coordinator|analyst|administrator|officer|consultant|strategist|associate|advisor|partner|' +
      'liaison|investigator|writer|designer|scientist|engineer|architect|developer|manager|lead)\\b', 'i'),
    veto: B('customer service|call center|retail|store|warehouse|front desk|reception|data entry|' +
      'security (guard|officer)|loss prevention|cashier|clerk|events? (staff|crew|attendant|server)|medical coding clerk'),
    level: 'EARLY',
  },
  {
    name: 'analyst-or-developer',
    pattern: B('analyst|developer|programmer|software|devops|site reliability|sre|data engineer|data scientist|' +
      'database administrator|dba|systems administrator|network administrator|sysadmin|solutions architect|' +
      'consultant|auditor|underwriter|economist|editor|writer|copywriter|journalist|reporter|producer|' +
      '(graphic|ux|ui|product|instructional|interior|industrial|web|visual|motion) designer|content strategist|' +
      'archivist|curator|translator|interpreter|technical writer|help desk analyst|' +
      '(it|desktop|technical|application|systems) support (specialist|analyst|engineer)'),
    veto: B('loss prevention|retail|store|warehouse|fragrance|beauty|cosmetics|sales consultant|beauty consultant|' +
      'lending consultant|leasing consultant|travel consultant|design consultant at|music producer|' +
      'mortgage loan consultant|staffing consultant'),
    level: 'EARLY',
  },
]

const SENIOR = /\b(senior|sr\.?|lead|staff|principal (engineer|scientist|analyst|consultant|architect|developer)|iii|iv|v|level [345]|[345])\b/i
const LEVEL_TWO = /\b(ii|2|level 2)\b/i
const LEVEL_ONE = /\b(i|1|level 1|junior|jr\.?|entry[- ]level|new grad(uate)?|graduate|trainee|resident|fellow|associate (engineer|scientist|analyst|developer|consultant|accountant|attorney))\b/i

/**
 * The level of a professional title the ladder leaves at OTHER, or null when the title is not a professional role.
 * Only for an OTHER title: a title the ladder places keeps its own level.
 */
export function professionalLift(title: string): { rung: RungName; rank: number; family: string } | null {
  if (!title || GLOBAL_VETO.test(title) || NOT_THIS.test(title)) return null
  if (ASSISTANT.test(title) && !ASSISTANT_OK.test(title)) return null
  const fam = FAMILIES.find((f) => f.pattern.test(title) && !(f.veto && f.veto.test(title)))
  if (!fam) return null
  if (SENIOR.test(title)) return { rung: 'SENIOR_IC', rank: 45, family: fam.name }
  if (LEVEL_TWO.test(title)) return { rung: 'EARLY_IC', rank: 25, family: fam.name }
  if (LEVEL_ONE.test(title)) return { rung: 'ENTRY_IC', rank: 20, family: fam.name }
  return fam.level === 'MID' ? { rung: 'MID_IC', rank: 30, family: fam.name } : { rung: 'EARLY_IC', rank: 25, family: fam.name }
}

// "Assistant/Associate/Full Professor", "Assistant, Associate, or Full Professor", "Associate or Professor", "Full Professor".
const RANK_LIST = /\b(?:(?:assistant|associate|full)\b(?:\s*(?:\/|,|\bor\b|\band\b)\s*)+)+(?:(?:assistant|associate|full)\s+)?(?=(?:clinical |teaching |research )?professors?\b)|\b(?:assistant|associate|full)\s+(?=(?:clinical |teaching |research )?professors?\b)/gi

const STRICT_VETO = B('stationary engineer|operating engineer|building engineer|maintenance engineer|locomotive engineer|' +
  'preschool|pre-school|nursery|child ?care|day ?care|infant|toddler|camp|youth counselor|peer|residential counselor')

const RANK: Record<string, number> = { ENTRY_IC: 20, EARLY_IC: 25, MID_IC: 30, SENIOR_IC: 45, MANAGER: 40 }

/**
 * Phase 1's lift for the import screen: the reviewed rules first (their level), then the extra families. Null when the
 * title is not a professional role, or is part-time, PRN, temporary, a trainee or a support role.
 */
export function phaseOneLift(title: string): { rung: RungName; rank: number } | null {
  title = (title ?? '').replace(/_+/g, ' ')
    // "Assistant/Associate/Full Professor", "Associate or Full Professor", "Full Professor": a faculty rank, read as "Professor".
    .replace(RANK_LIST, '')
    .replace(/\s+/g, ' ').trim()
  // The reviewed rules were written for one region's hospitals and plants; nationally these stay out too.
  if (!title || GLOBAL_VETO.test(title) || STRICT_VETO.test(title)) return null
  const level = professionalTitleLevel(title)
  if (level) return { rung: level as RungName, rank: RANK[level] ?? 25 }
  const l = professionalLift(title)
  return l ? { rung: l.rung, rank: l.rank } : null
}
