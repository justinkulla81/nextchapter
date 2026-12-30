// The college systems NextChapter connects to, for https://launchyournextchapter.com/for-colleges/integrations and the
// college pages' CRM answer. Every line here is what the connector in src/lib/higher-ed/<system>/ does today; change
// this file in the same change as a connector. All of them come with the Institution plan.

export interface CollegeIntegration {
  key: string
  name: string
  vendor: string
  kind: 'Advancement CRM' | 'Admissions CRM' | 'Admissions and advancement CRM' | 'Student information system' | 'Learning management system' | 'Directory' | 'Alumni engagement platform' | 'Email marketing'
  /** What comes in each night. */
  reads: string
  /** What goes back, if the college turns it on. Null: nothing is written to the system. */
  writes: string | null
  /** How the college connects it: who does what. */
  connect: string
}

export const COLLEGE_INTEGRATIONS: CollegeIntegration[] = [
  {
    key: 'raisers_edge',
    name: 'Raiser’s Edge NXT',
    vendor: 'Blackbaud',
    kind: 'Advancement CRM',
    reads: 'Constituents changed since the last sync, and gifts.',
    writes: 'If you turn it on: a career-update note when an alum shares a new employer or title, and your chosen solicit code while an alum is between jobs, removed again when they are back at work.',
    connect: 'An administrator signs in with Blackbaud and approves the app.',
  },
  {
    key: 'slate',
    name: 'Slate',
    vendor: 'Technolutions',
    kind: 'Admissions and advancement CRM',
    reads: 'The people in a roster query, and gifts from a gifts query (Slate for Advancement).',
    writes: 'If you turn it on: what each alum agreed to share, posted to a source format you set up, with do-not-solicit while an alum is between jobs.',
    connect: 'Your Slate administrator creates a query web service and a service account.',
  },
  {
    key: 'salesforce',
    name: 'Education Cloud',
    vendor: 'Salesforce',
    kind: 'Admissions and advancement CRM',
    reads: 'The contacts in a Contact list view you choose, alumni or students, with class year, degree and major where you keep them, and Email Opt Out carried over.',
    writes: null,
    connect: 'Your Salesforce administrator creates an app with the client credentials flow and a run-as integration user.',
  },
  {
    key: 'hubspot',
    name: 'HubSpot',
    vendor: 'HubSpot',
    kind: 'Admissions and advancement CRM',
    reads: 'The contacts in a HubSpot list you choose, with class year, student ID, degree and major where you keep them, and email opt-outs carried over.',
    writes: null,
    connect: 'A HubSpot super admin creates a read-only service key and picks the list.',
  },
  {
    key: 'ellucian',
    name: 'Banner, Colleague and their Advancement modules',
    vendor: 'Ellucian',
    kind: 'Student information system',
    reads: 'Alumni, and current students if you ask for them, with class year, degree and major. If you turn it on, gifts from Banner Advancement or Colleague Advancement.',
    writes: null,
    connect: 'Your Ellucian administrator creates an Ethos Integration application and its API key.',
  },
  {
    key: 'recruit',
    name: 'CRM Recruit',
    vendor: 'Ellucian',
    kind: 'Admissions CRM',
    reads: 'The people in a Recruit view you choose, such as deposited students, so career support starts before their first day.',
    writes: null,
    connect: 'Ellucian issues a service account for Recruit it hosts; on Dynamics 365 online, your IT team registers an app in Microsoft Entra.',
  },
  {
    key: 'advance',
    name: 'CRM Advance',
    vendor: 'Ellucian',
    kind: 'Advancement CRM',
    reads: 'The constituents in a CRM Advance contact view you choose, such as your alumni, with Do Not Email carried over.',
    writes: null,
    connect: 'Ellucian issues a service account for CRM Advance it hosts; on Dynamics 365 online, your IT team registers an app in Microsoft Entra.',
  },
  {
    key: 'peoplesoft',
    name: 'PeopleSoft Campus Solutions',
    vendor: 'Oracle',
    kind: 'Student information system',
    reads: 'The people in a public query you save in Query Manager, with degree, plan and conferral year where the query has them.',
    writes: null,
    connect: 'Your PeopleSoft administrator turns on the Query Access Services REST operation and sets up a user to run the query.',
  },
  {
    key: 'populi',
    name: 'Populi',
    vendor: 'Populi',
    kind: 'Student information system',
    reads: 'The people with a tag you choose, such as your Alumni tag, with alumni and students told apart as Populi marks them.',
    writes: null,
    connect: 'A Populi account administrator creates an API key with a read-only auditor role.',
  },
  {
    key: 'workday',
    name: 'Workday Student',
    vendor: 'Workday',
    kind: 'Student information system',
    reads: 'The people in a custom report you build, with the fields you add to it.',
    writes: null,
    connect: 'Your Workday administrator creates an integration system user and shares the report with it as a web service.',
  },
  {
    key: 'anthology_student',
    name: 'Anthology Student',
    vendor: 'Anthology',
    kind: 'Student information system',
    reads: 'The students a filter you write picks out, such as your graduates, with graduation year where it is kept.',
    writes: null,
    connect: 'Your Anthology Student administrator creates an application key and gives its staff member read access to students.',
  },
  {
    key: 'canvas',
    name: 'Canvas',
    vendor: 'Instructure',
    kind: 'Learning management system',
    reads: 'Your current students, with the student ID from your records system, for colleges whose student system we can’t read directly.',
    writes: null,
    connect: 'Your Canvas administrator creates a developer key for NextChapter, and an account admin signs in with Canvas once.',
  },
  {
    key: 'moodle',
    name: 'Moodle',
    vendor: 'Moodle',
    kind: 'Learning management system',
    reads: 'The people in a Moodle cohort you choose, alumni or current students, with the ID number from your records system.',
    writes: null,
    connect: 'Your Moodle administrator turns on web services and creates a read-only token for a service with three functions.',
  },
  {
    key: 'brightspace',
    name: 'Brightspace',
    vendor: 'D2L',
    kind: 'Learning management system',
    reads: 'The people in a Brightspace role you choose, such as Student, with the Org Defined ID from your records system.',
    writes: null,
    connect: 'Your Brightspace administrator registers an OAuth app for NextChapter, and an admin signs in with Brightspace once.',
  },
  {
    key: 'blackboard',
    name: 'Blackboard Learn',
    vendor: 'Anthology',
    kind: 'Learning management system',
    reads: 'The people with a Blackboard institution role you choose, such as Alumni or Student, with the student ID from your records system.',
    writes: null,
    connect: 'Your college registers an application on the Anthology Developer Portal, and a Blackboard admin adds it under REST API Integrations.',
  },
  {
    key: 'entra',
    name: 'Microsoft 365 groups (Entra ID)',
    vendor: 'Microsoft',
    kind: 'Directory',
    reads: 'The people in a Microsoft 365 group you choose, such as your alumni email-for-life group, with the employee ID as the student ID.',
    writes: null,
    connect: 'Your Microsoft admin registers an app with two read-only Graph permissions and a client secret.',
  },
  {
    key: 'google_groups',
    name: 'Google Workspace groups',
    vendor: 'Google',
    kind: 'Directory',
    reads: 'The people in a Google group you choose, such as your alumni email-for-life group, with the Employee ID as the student ID.',
    writes: null,
    connect: 'Your Google admin creates a service account and gives it three read-only Admin SDK scopes through domain-wide delegation.',
  },
  {
    key: 'okta',
    name: 'Okta groups',
    vendor: 'Okta',
    kind: 'Directory',
    reads: 'The people in an Okta group you choose, such as your alumni group, with the employee number as the student ID.',
    writes: null,
    connect: 'An Okta admin with the Read-Only Administrator role creates an API token.',
  },
  {
    key: 'mailchimp',
    name: 'Mailchimp',
    vendor: 'Intuit Mailchimp',
    kind: 'Email marketing',
    reads: 'The members of a Mailchimp audience you choose, such as your alumni list, with a student ID and class year field when the audience has them; unsubscribes carry over as do not contact.',
    writes: null,
    connect: 'An account owner or admin creates an API key.',
  },
  {
    key: 'constant_contact',
    name: 'Constant Contact',
    vendor: 'Constant Contact',
    kind: 'Email marketing',
    reads: 'The contacts on a Constant Contact list you choose, such as your alumni list, with a student ID and class year field when the account has them; unsubscribes carry over as do not contact.',
    writes: null,
    connect: 'The college creates an app in Constant Contact’s developer portal with our redirect address, then signs in once.',
  },
  {
    key: 'emma',
    name: 'Emma',
    vendor: 'Marigold',
    kind: 'Email marketing',
    reads: 'The members of an Emma group you choose, such as your alumni group, with a student ID and class year field when the account has them; opt-outs carry over as do not contact.',
    writes: null,
    connect: 'An account user generates an API key (a public and a private key) in account settings.',
  },
  {
    key: 'hivebrite',
    name: 'Hivebrite',
    vendor: 'Hivebrite',
    kind: 'Alumni engagement platform',
    reads: 'Your alumni community’s members, with the external ID as the student ID; deceased members and do-not-contact choices carry over.',
    writes: null,
    connect: 'A Back Office admin creates a Service App and copies its client ID and secret.',
  },
  {
    key: 'encompass',
    name: 'Encompass',
    vendor: 'Anthology',
    kind: 'Alumni engagement platform',
    reads: 'Members changed since the last sync.',
    writes: null,
    connect: 'Your Encompass administrator gives NextChapter an API login.',
  },
  {
    key: 'reach_raise',
    name: 'Reach and Raise',
    vendor: 'Anthology',
    kind: 'Advancement CRM',
    reads: 'The contacts in a Dynamics 365 view you choose, with Do Not Email carried over.',
    writes: null,
    connect: 'Your IT team registers an app in Microsoft Entra and adds it to the environment as an application user.',
  },
]

/** "Blackbaud Raiser’s Edge NXT"; "Workday Student", not "Workday Workday Student". */
export const fullName = (i: CollegeIntegration) => (i.name.startsWith(i.vendor) ? i.name : i.vendor.endsWith(i.name) ? i.vendor : `${i.vendor} ${i.name}`)

/** One sentence naming every system, for FAQ answers. */
export const INTEGRATIONS_SENTENCE = `It connects to ${COLLEGE_INTEGRATIONS.map(fullName).join(', ').replace(/, ([^,]*)$/, ' and $1')}, and any other system can exchange roster and gift files.`
