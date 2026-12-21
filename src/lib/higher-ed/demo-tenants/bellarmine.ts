// Sales-demo fixture: Bellarmine University (/i/bellarmine), for the One Louisville talent meeting on Dec 7, 2026.
//
// Public, sourced data gathered on Dec 6, 2026. The programs are the Rubel School of Business's own graduate certificates
// and MBAs, each with the rate, credit hours and total from Bellarmine's graduate tuition page that day, with the skills
// written the way job postings name them, for the skills bridge.
//
// Staff, members and gifts are fictional (see ../demo-seed.ts); staff emails use a .test domain so nothing can reach a
// real person. No logo: we have no license to Bellarmine's marks, so the portal shows the name.

import type { DemoTenant } from '../demo-tenants'

const RUBEL = 'Rubel School of Business'
const TUITION = 'https://www.bellarmine.edu/programs/graduate-and-second-degree-programs/tuition'

export const BELLARMINE_TENANT: DemoTenant = {
  slug: 'bellarmine',
  name: 'Bellarmine University',
  programBrandName: 'Bellarmine NextChapter',
  // Bellarmine Scarlet, HEX #752936 (Pantone 195), from Bellarmine's color specification as its brand guide states it (Dec 2026).
  accentColor: '#752936',
  // Bellarmine's shield in Scarlet (PMS 195), from Bellarmine's brand standards page (Dec 2026); owner asked for it.
  logoUrl: 'https://www.bellarmine.edu/_migrated-binaries/sf-images/default-source/marketing/shield-195-final-2024-01.png',
  domains: ['bellarmine.edu'],
  // "An alumni network of over 27,000 graduates" (Bellarmine Alumni, Connect with Us, Dec 2026).
  alumniCount: 27_000,
  includedSeats: 800,
  givingUrl: 'https://www.bellarmine.edu/give',
  staffEmailDomain: 'bellarmine-demo.test',
  tier: 'INSTITUTION',
  workforceBoard: false,
  staff: [
    ['INSTITUTION_ADMIN', 'Morgan Kessinger'],
    ['ALUMNI_RELATIONS', 'Taylor Pruitt'],
    ['DEVELOPMENT', 'Jordan Whitaker'],
    ['CAREER_SERVICES', 'Casey Lindale'],
    ['EMPLOYER_RELATIONS', 'Riley Okonjo'],
    ['COACH', 'Avery Castleman'],
    ['FACULTY', 'Prof. Quinn Delgado'],
    ['EXEC_ED', 'Drew Halloran'],
  ],
  // Fictional employers for the fictional members' employer accounts, postings and pitches. Keystone Mutual Insurance
  // matches the One Louisville workforce demo's story.
  employers: [
    'Keystone Mutual Insurance',
    'Summit Ridge Health Partners',
    'Riverbend Logistics Co.',
    'Highlands Data Works',
    'Newburg Road Health',
    'Frankfort Avenue Partners',
    'Crescent Hill Software',
    'Falls City Analytics',
    'Ohio Valley Health Network',
    'Lexington Road Financial',
  ],
  // Where the alumni work: large Louisville employers (roster only, as for CMU, owner 2026-11-20).
  alumniEmployers: ['Norton Healthcare', 'Baptist Health', 'UPS', 'Brown-Forman', 'GE Appliances', 'Jefferson County Public Schools', 'Republic Bank', 'Stock Yards Bank', 'Yum! Brands', 'BrightSpring Health Services', 'Deloitte', 'Churchill Downs', 'LG&E and KU Energy', 'Texas Roadhouse'],
  // The layoff alert: Jefferson County's most recent WARN filing, so the demo's layoff reads as local.
  layoffCounty: 'Jefferson',
  majors: [
    'Nursing',
    'Business Administration',
    'Accounting',
    'Finance',
    'Psychology',
    'Biology',
    'Exercise Science',
    'Communication',
    'Computer Science',
    'Data Science',
    'Political Science',
    'English',
    'Education',
    'Health Science',
  ],
  majorSchools: {
    Nursing: 'Lansing School of Nursing and Clinical Sciences',
    'Health Science': 'Lansing School of Nursing and Clinical Sciences',
    'Business Administration': RUBEL,
    Accounting: RUBEL,
    Finance: RUBEL,
    'Exercise Science': 'School of Movement and Rehabilitation Sciences',
    Education: 'Annsley Frazier Thornton School of Education',
    Psychology: 'College of Arts and Sciences',
    Biology: 'College of Arts and Sciences',
    Communication: 'College of Arts and Sciences',
    'Computer Science': 'College of Arts and Sciences',
    'Data Science': 'College of Arts and Sciences',
    'Political Science': 'College of Arts and Sciences',
    English: 'College of Arts and Sciences',
  },
  memberCount: 300,
  studentCount: 45,
  // Fictional groups shaped like Bellarmine's alumni: two chapters, then groups alumni join by major.
  groups: [
    { kind: 'chapter', name: 'Louisville Chapter', metro: 'Louisville', description: 'Knights at home: Reunion Knight, Trivia Knight and the spring mentor night.' },
    { kind: 'chapter', name: 'Nashville Chapter', metro: 'Nashville', description: 'Alumni in Middle Tennessee, and a line back to Louisville jobs.' },
    { kind: 'affinity', name: 'Health Professions', metro: null, description: 'Nurses, therapists and health science alumni across Louisville’s health systems.', majors: ['Nursing', 'Health Science', 'Exercise Science', 'Biology'] },
    { kind: 'affinity', name: 'Business and Analytics', metro: null, description: 'Finance, accounting and data alumni.', majors: ['Business Administration', 'Accounting', 'Finance', 'Data Science', 'Computer Science'] },
    { kind: 'affinity', name: 'Education and Service', metro: null, description: 'Teachers, counselors and alumni in public service and nonprofits.', majors: ['Education', 'Psychology', 'Political Science', 'Communication', 'English'] },
  ],
  researchRequests: [
    {
      title: 'Interviews: what helps a mid-career professional land after a layoff',
      lab: 'Prof. Quinn Delgado, organizational behavior',
      description: 'Thirty-minute interviews with alumni who changed jobs after a layoff in the last three years. Findings shared with everyone who takes part.',
      fields: ['Operations', 'Finance', 'Healthcare'],
      durationWeeks: 6,
      compensation: 'volunteer',
    },
    {
      title: 'A class project host for business analytics students',
      lab: 'Prof. Quinn Delgado, with the Rubel School of Business',
      description: 'We are looking for two Louisville organizations to give a student team a real analytics question for one semester. About two hours a month of your time.',
      fields: ['Data', 'Finance', 'Operations'],
      durationWeeks: 14,
      compensation: 'volunteer',
    },
  ],
  annualCheckInMonth: 10,
  // Bellarmine's own office names, from bellarmine.edu (Dec 2026).
  officeNames: {
    alumni: 'Alumni Relations',
    development: 'Development and Alumni Relations',
    career: 'Career Development Center',
    execed: 'Graduate and Executive Education',
  },
  services: {
    events: { on: true },
    reviews: { on: true },
    exec_ed: { on: true, linkUrl: 'https://bellarmine.edu/rubel-school-of-business/executive-education/index.php' },
  },
  programs: [
    {
      name: 'Graduate Certificate in Applied Business Analytics',
      summary: `${RUBEL}. Four courses: business analytics for decision making, information technology management, database management systems, big data and analytics, and analytics project design. Counts toward the Bellarmine MBA. 12 credit hours at $835, $10,020 total.`,
      audience: 'Professionals with any degree',
      credential: 'Graduate certificate (12 credit hours)',
      priceCents: 1_002_000,
      wioaEligible: false,
      skills: ['business analytics', 'data analysis', 'SQL', 'business intelligence', 'project management'],
      school: RUBEL,
      openToOtherSchools: true,
    },
    {
      name: 'Graduate Certificate in Financial Analysis and Decision-Making',
      summary: `${RUBEL}. Financial management, accounting and strategic decision-making for professionals; counts toward the Bellarmine MBA. 12 credit hours at $835, $10,020 total.`,
      audience: 'Managers and analysts',
      credential: 'Graduate certificate (12 credit hours)',
      priceCents: 1_002_000,
      wioaEligible: false,
      skills: ['financial analysis', 'accounting', 'budgeting', 'forecasting', 'decision making'],
      school: RUBEL,
      openToOtherSchools: true,
    },
    {
      name: 'Graduate Certificate in Organizational and Marketing Dynamics',
      summary: `${RUBEL}. How organizations, teams and markets behave, for managers who lead people and customers. 12 credit hours at $835, $10,020 total.`,
      audience: 'New and rising managers',
      credential: 'Graduate certificate (12 credit hours)',
      priceCents: 1_002_000,
      wioaEligible: false,
      skills: ['people management', 'marketing', 'change management', 'leadership', 'customer experience'],
      school: RUBEL,
      openToOtherSchools: true,
    },
    {
      name: 'Master of Business Administration (MBA), Online',
      summary: `${RUBEL}, AACSB-accredited. The online MBA for working professionals: 38 credit hours at $835, listed at $34,230 in total.`,
      audience: 'Mid-career professionals moving into management',
      credential: 'MBA',
      priceCents: 3_423_000,
      wioaEligible: false,
      skills: ['leadership', 'financial analysis', 'strategic planning', 'people management', 'business analytics'],
      school: RUBEL,
      openToOtherSchools: false,
    },
    {
      name: 'Executive Master of Business Administration (EMBA)',
      summary: `${RUBEL}. For experienced leaders: 30 credit hours at $1,300, $39,000 in total.`,
      audience: 'Senior managers and executives',
      credential: 'Executive MBA',
      priceCents: 3_900_000,
      wioaEligible: false,
      skills: ['executive leadership', 'strategic planning', 'financial analysis', 'change management'],
      school: RUBEL,
      openToOtherSchools: false,
    },
  ],
  auditCourses: [
    { title: 'Business Analytics for Decision Making', courseCode: null, term: 'Spring 2027', schedule: 'Evenings, weekly', modality: 'hybrid', seats: 4, description: 'Using data to frame and answer business questions.', skills: ['business analytics', 'data analysis'] },
    { title: 'Leading Teams Through Change', courseCode: null, term: 'Spring 2027', schedule: 'Online, weekly', modality: 'online', seats: 6, description: 'How managers keep a team together through restructuring and new tools.', skills: ['change management', 'people management'] },
  ],
  profile: {
    // Academic Affairs › Peers: a peer group chosen for the demo (Xavier, Dayton, Butler, Belmont, Transylvania).
    peerUnitids: ['206622', '202480', '150163', '219709', '157818'],
    college: {
      unitid: '156286',
      shortName: 'Bellarmine',
      city: 'Louisville',
      state: 'KY',
      founded: 1950,
      mascot: 'Knights',
      colors: ['Scarlet', 'Silver'],
      websiteUrl: 'https://www.bellarmine.edu/',
      careerCenter: { name: 'Career Development Center', url: 'https://bellarmine.edu/career-center/', email: 'careerdev@bellarmine.edu', phone: '502.272.7243' },
      facts: [
        { label: 'Alumni', value: 'More than 27,000 graduates', asOf: 'Accessed Dec 2026', source: 'Bellarmine Alumni', sourceUrl: 'https://www.bellarmine.edu/alumni/connect-with-us' },
        { label: 'Alumni career help', value: 'Free career services for life for every alum', asOf: 'Accessed Dec 2026', source: 'Bellarmine Career Development Center', sourceUrl: 'https://bellarmine.edu/career-center/alumni.php' },
        { label: 'Alumni Mentor Program', value: 'Over 100 students paired with an alum in their field each spring', asOf: 'Accessed Dec 2026', source: 'Bellarmine Career Development Center', sourceUrl: 'https://bellarmine.edu/career-center/parents.php' },
        { label: 'Graduate certificates', value: '$835 a credit hour; 12 credit hours, $10,020', asOf: 'Accessed Dec 2026', source: 'Bellarmine Graduate Tuition', sourceUrl: TUITION },
      ],
    },
    region: {
      name: 'Louisville area (KY and IN)',
      state: 'KY',
      counties: ['jefferson', 'oldham', 'bullitt', 'shelby'],
      areas: [
        { state: 'KY', counties: ['jefferson', 'oldham', 'bullitt', 'shelby'] },
        { state: 'IN', counties: ['clark', 'floyd'] },
      ],
    },
  },
}
