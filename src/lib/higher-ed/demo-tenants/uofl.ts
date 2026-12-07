// Sales-demo fixture: University of Louisville (/i/uofl), for the One Louisville talent meeting on Dec 7, 2026.
//
// Public, sourced data gathered on Dec 6, 2026. The programs are UofL's own online graduate certificates and its online
// MBA, each from its official page that day (name, credit hours, rate), with the skills written the way job postings
// name them, for the skills bridge. Prices are credit hours times the published rate: College of Business graduate
// certificates are $800 a credit hour (UofL Bursar, Fall 2026 to Summer 2027); other online graduate certificates use
// UofL Online's standard graduate rate, $850 a credit hour ("exceptions apply", online.louisville.edu/tuition/rates). Executive Education programs are left out:
// their pages publish no current price.
//
// Staff, members and gifts are fictional (see ../demo-seed.ts); staff emails use a .test domain so nothing can reach a
// real person. No logo: we have no license to UofL's marks, so the portal shows the name.

import type { DemoTenant } from '../demo-tenants'

const COB = 'College of Business'
const SPEED = 'J.B. Speed School of Engineering'

export const UOFL_TENANT: DemoTenant = {
  slug: 'uofl',
  name: 'University of Louisville',
  programBrandName: 'UofL NextChapter',
  // Cardinal Red, web #AD0000 (UofL Brand Identity & Visual Standards, brand.louisville.edu/visual/color, Dec 2026).
  accentColor: '#AD0000',
  // UofL's monogram, white on Cardinal Red, from UofL's brand site (brand.louisville.edu, Dec 2026); owner asked for it.
  logoUrl: 'https://brand.louisville.edu/sites/g/files/xudnps631/files/styles/small_450/public/2026-02/UL_Ligature_whiteonred-RGB.webp',
  domains: ['louisville.edu'],
  // Living alumni: 172,857 (UofL Office of Academic Planning and Accountability, Just the Facts 2025).
  alumniCount: 172_857,
  includedSeats: 4_000,
  givingUrl: 'https://give.louisville.edu/',
  staffEmailDomain: 'uofl-demo.test',
  tier: 'INSTITUTION',
  workforceBoard: false,
  staff: [
    ['INSTITUTION_ADMIN', 'Morgan Whitlock'],
    ['ALUMNI_RELATIONS', 'Taylor Bramlett'],
    ['DEVELOPMENT', 'Jordan Abernathy'],
    ['CAREER_SERVICES', 'Casey Delacroix'],
    ['EMPLOYER_RELATIONS', 'Riley Haskins'],
    ['COACH', 'Avery Montgomery'],
    ['FACULTY', 'Prof. Quinn Ashby'],
    ['EXEC_ED', 'Drew Fairbanks'],
  ],
  // Fictional employers for the fictional members' employer accounts, postings and pitches. Keystone Mutual Insurance
  // matches the One Louisville workforce demo's story.
  employers: [
    'Keystone Mutual Insurance',
    'Riverbend Logistics Co.',
    'Summit Ridge Health Partners',
    'Ironvale Manufacturing',
    'Highlands Data Works',
    'Falls City Analytics',
    'Ohio Valley Health Network',
    'Bardstown Road Software',
    'Cherokee Park Capital',
    'Butchertown Foods',
  ],
  // Where the alumni work: large Louisville employers (roster only, as for CMU, owner 2026-11-20): no real company is shown
  // saying or posting anything.
  alumniEmployers: ['UPS', 'Norton Healthcare', 'Baptist Health', 'GE Appliances', 'Brown-Forman', 'Yum! Brands', 'Ford Motor Company', 'LG&E and KU Energy', 'Republic Bank', 'Stock Yards Bank', 'Churchill Downs', 'BrightSpring Health Services', 'Texas Roadhouse', 'Deloitte'],
  // The layoff alert: Jefferson County's most recent WARN filing, so the demo's layoff reads as local.
  layoffCounty: 'Jefferson',
  majors: [
    'Finance',
    'Accounting',
    'Marketing',
    'Management',
    'Computer Information Systems',
    'Economics',
    'Industrial Engineering',
    'Computer Science and Engineering',
    'Mechanical Engineering',
    'Nursing',
    'Psychology',
    'Communication',
    'Political Science',
    'Biology',
  ],
  majorSchools: {
    Finance: COB,
    Accounting: COB,
    Marketing: COB,
    Management: COB,
    'Computer Information Systems': COB,
    Economics: COB,
    'Industrial Engineering': SPEED,
    'Computer Science and Engineering': SPEED,
    'Mechanical Engineering': SPEED,
    Nursing: 'School of Nursing',
    Psychology: 'College of Arts and Sciences',
    Communication: 'College of Arts and Sciences',
    'Political Science': 'College of Arts and Sciences',
    Biology: 'College of Arts and Sciences',
  },
  memberCount: 400,
  studentCount: 60,
  // Fictional groups shaped like UofL's alumni: two chapters away from Louisville (for the boomerang story), then industry
  // groups that alumni join by major.
  groups: [
    { kind: 'chapter', name: 'Atlanta Chapter', metro: 'Atlanta', description: 'Cardinals in Atlanta: game watches, a spring networking night and news from home.' },
    { kind: 'chapter', name: 'Chicago Chapter', metro: 'Chicago', description: 'Alumni in Chicagoland, and a line back to Louisville jobs.' },
    { kind: 'affinity', name: 'Business and Finance', metro: null, description: 'Banking, insurance, accounting and corporate finance alumni.', majors: ['Finance', 'Accounting', 'Economics', 'Management', 'Marketing'] },
    { kind: 'affinity', name: 'Engineering, Logistics and Manufacturing', metro: null, description: 'Industrial, mechanical and computer engineers, and the supply chain jobs Louisville is known for.', majors: ['Industrial Engineering', 'Mechanical Engineering', 'Computer Science and Engineering'] },
    { kind: 'affinity', name: 'Healthcare', metro: null, description: 'Nurses, health administrators and the people behind Louisville’s health systems.', majors: ['Nursing', 'Biology', 'Psychology'] },
  ],
  researchRequests: [
    {
      title: 'How Louisville logistics teams use AI for planning',
      lab: 'Prof. Quinn Ashby, operations research',
      description: 'Thirty-minute interviews with planning, warehouse and transportation managers about where AI forecasting helped, where it stalled, and what it cost. You get the findings before they are published.',
      fields: ['Logistics', 'Operations'],
      durationWeeks: 8,
      compensation: 'volunteer',
    },
    {
      title: 'Survey: how mid-career professionals retrain after a layoff',
      lab: 'Prof. Quinn Ashby, with a College of Business doctoral student',
      description: 'A fifteen-minute anonymous survey for professionals who changed fields or retrained in the last five years. Results shared with everyone who takes part.',
      fields: ['Finance', 'Operations', 'Healthcare'],
      durationWeeks: 6,
      compensation: 'volunteer',
    },
  ],
  annualCheckInMonth: 10,
  // UofL's own office names, from louisville.edu (Dec 2026).
  officeNames: {
    alumni: 'Alumni Relations',
    development: 'Philanthropy and Alumni Engagement',
    career: 'University Career Center',
    execed: 'Corporate and Executive Education',
  },
  services: {
    events: { on: true },
    reviews: { on: true },
    exec_ed: { on: true, linkUrl: 'https://business.louisville.edu/academics-programs/execed/' },
  },
  programs: [
    {
      name: 'Online Graduate Certificate in Managerial Analytics',
      summary: `${COB}. Statistics through multiple regression, databases and SQL, artificial intelligence, advanced analytics and time series, spreadsheet modeling, blockchain and storytelling with data. Fully online and asynchronous in 5-week terms; 12 credit hours at $800 a credit hour.`,
      audience: 'Working professionals with a bachelor’s degree',
      credential: 'Graduate certificate (12 credit hours)',
      priceCents: 960_000,
      wioaEligible: false,
      skills: ['data analysis', 'SQL', 'artificial intelligence', 'business analytics', 'Excel', 'data visualization'],
      school: COB,
      openToOtherSchools: true,
    },
    {
      name: 'Graduate Certificate in Six Sigma',
      summary: `${SPEED}, engineering management. Operations management, engineering statistics and two applied process improvement courses. Offered online; 9 credit hours at UofL Online’s standard graduate rate of $850 a credit hour.`,
      audience: 'Operations, quality and engineering professionals',
      credential: 'Graduate certificate (9 credit hours)',
      priceCents: 765_000,
      wioaEligible: false,
      skills: ['Lean Six Sigma', 'process improvement', 'operations management', 'statistics', 'quality management'],
      school: SPEED,
      openToOtherSchools: true,
    },
    {
      name: 'Graduate Certificate in Engineering Logistics',
      summary: `${SPEED}. Operations research or simulation, plus two of facility location and layout, production and inventory control, logistics systems design and supply chain engineering. Offered online; 9 credit hours at $850 a credit hour.`,
      audience: 'Logistics and supply chain professionals with a probability and statistics background',
      credential: 'Graduate certificate (9 credit hours)',
      priceCents: 765_000,
      wioaEligible: false,
      skills: ['supply chain management', 'logistics', 'inventory management', 'operations research', 'simulation'],
      school: SPEED,
      openToOtherSchools: true,
    },
    {
      name: 'Graduate Certificate in Cybersecurity',
      summary: `${SPEED}, Computer Science and Engineering. Cryptography or computer forensics, information security, and two electives such as network, software or database security and machine learning. Offered online; 12 credit hours at $850 a credit hour.`,
      audience: 'IT and technical professionals',
      credential: 'Graduate certificate (12 credit hours)',
      priceCents: 1_020_000,
      wioaEligible: false,
      skills: ['cybersecurity', 'information security', 'network security', 'cryptography', 'IT support'],
      school: SPEED,
      openToOtherSchools: true,
    },
    {
      name: 'Online Master of Business Administration (MBA)',
      summary: `${COB}. UofL’s online MBA for working professionals, priced as one bundled tuition of $38,500 for the program.`,
      audience: 'Mid-career professionals moving into management',
      credential: 'MBA',
      priceCents: 3_850_000,
      wioaEligible: false,
      skills: ['leadership', 'financial analysis', 'strategic planning', 'people management', 'project management'],
      school: COB,
      openToOtherSchools: false,
    },
  ],
  auditCourses: [
    { title: 'Storytelling with Data', courseCode: null, term: 'Spring 2027', schedule: 'Online, 5-week term', modality: 'online', seats: 6, description: 'Turning analysis into charts and stories that move a decision.', skills: ['data visualization', 'business communication'] },
    { title: 'Operations Management', courseCode: null, term: 'Spring 2027', schedule: 'Online, weekly', modality: 'online', seats: 4, description: 'How operations are planned, measured and improved, with Louisville logistics cases.', skills: ['operations management', 'process improvement'] },
  ],
  profile: {
    // Academic Affairs › Peers: a peer group chosen for the demo (UK, Cincinnati, VCU, Memphis, UAB).
    peerUnitids: ['157085', '201885', '234030', '220862', '100663'],
    college: {
      unitid: '157289',
      shortName: 'UofL',
      city: 'Louisville',
      state: 'KY',
      founded: 1798,
      mascot: 'Cardinals',
      colors: ['Cardinal Red', 'Black'],
      websiteUrl: 'https://louisville.edu/',
      careerCenter: { name: 'University Career Center', url: 'https://louisville.edu/career/' },
      facts: [
        { label: 'Living alumni', value: '172,857', asOf: '2025', source: 'UofL, Just the Facts 2025', sourceUrl: 'https://louisville.edu/oapa/institutional-research-and-planning/quick-facts/2025JusttheFactsADAV1.pdf' },
        { label: 'Endowment', value: '$1 billion', asOf: 'FY2024', source: 'UofL, Just the Facts 2025', sourceUrl: 'https://louisville.edu/oapa/institutional-research-and-planning/quick-facts/2025JusttheFactsADAV1.pdf' },
        { label: 'College of Business alumni career help', value: 'Lifetime career coaching for every degree-earning graduate (Ulmer Career Center)', asOf: 'Accessed Dec 2026', source: 'UofL College of Business', sourceUrl: 'https://business.louisville.edu/crafting-a-career-story' },
        { label: 'Career platform', value: 'Cardinal Careers, shared by the University, Business and Engineering career centers', asOf: 'Accessed Dec 2026', source: 'UofL University Career Center', sourceUrl: 'https://louisville.edu/career/about-us/career-centers-at-uofl' },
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
