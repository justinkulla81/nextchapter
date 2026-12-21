// How noexperienceneeded.ai lines up with the U.S. Department of Labor's
// AI Literacy Framework (Training and Employment Notice 07-25, February 13,
// 2026). The framework is voluntary guidance; this is our own mapping, not
// a DOL review or endorsement. Area and principle names are DOL's words.
// Pure: the partner dashboard, the funder export and the public page read it.

export const DOL_FRAMEWORK_SOURCE = {
  title: "The U.S. Department of Labor's Artificial Intelligence Literacy Framework",
  notice: 'Training and Employment Notice (TEN) 07-25',
  issued: 'February 13, 2026',
  url: 'https://www.dol.gov/sites/dolgov/files/ETA/advisories/TEN/2025/TEN%2007-25/TEN%2007-25%20%28complete%20document%29.pdf',
}

export type DolAreaKey = 'understand' | 'explore' | 'direct' | 'evaluate' | 'responsibly'

export interface DolArea {
  key: DolAreaKey
  number: number
  name: string
  dolSummary: string
  // What a participant does in noexperienceneeded.ai that practices it.
  inNen: string[]
  // How the partner dashboard measures it for a group.
  measure: string
}

export const DOL_AREAS: DolArea[] = [
  {
    key: 'understand',
    number: 1,
    name: 'Understand AI Principles',
    dolSummary: "Understanding AI's core concepts, capabilities, and limitations, creating the foundation for effective use",
    inNen: [
      'The lesson explains the ways AI work goes wrong (confident claims nobody checked, steps it skips, wrong numbers) and why each happens.',
      'Every judging task reveals what an expert caught and why the AI made that mistake.',
    ],
    measure: 'Share who finished the lesson',
  },
  {
    key: 'explore',
    number: 2,
    name: 'Explore AI Uses',
    dolSummary: 'Directly exploring different AI tools and relevant use cases, and how AI can complement human expertise',
    inNen: [
      'Tasks are real workplace uses by track (customer replies, marketing copy, data analysis, design reviews, code), with any AI tool allowed.',
      'A built-in AI workspace on the writing and analysis tasks, with the conversation saved.',
    ],
    measure: 'Share who used the built-in AI or named the AI tools they used',
  },
  {
    key: 'direct',
    number: 3,
    name: 'Direct AI Effectively',
    dolSummary: 'Understanding how to provide the right context to AI and how to create clear prompts that produce effective outputs',
    inNen: [
      'Write a prompt: give an AI the context, audience and output it needs for a real page.',
      'Get a better answer: push a generic AI reply into a specific one with a follow-up, sent to a live model.',
    ],
    measure: 'Average AI fluency score (the prompt and follow-up tasks)',
  },
  {
    key: 'evaluate',
    number: 4,
    name: 'Evaluate AI Outputs',
    dolSummary: 'Assessing AI-generated results for accuracy and relevance, and understanding how to iterate on AI outputs',
    inNen: [
      'Judge the output: find the real problem in AI work before it ships, and not block over a cosmetic one.',
      'Read the results: decide whether a test result holds up or has a flaw in how it was run.',
    ],
    measure: 'Average judgment score',
  },
  {
    key: 'responsibly',
    number: 5,
    name: 'Use AI Responsibly',
    dolSummary: 'Using AI in ethical and secure ways, protecting critical information, and ensuring accountability for outcomes',
    inNen: [
      'Every judging task ends in a ship-or-block call the participant is accountable for.',
      'Scenarios include privacy and security risks (an account email change from an unverified sender, password reset links, who is allowed to edit an event) and policy breaks.',
    ],
    measure: 'Share who made the right ship-or-block call',
  },
]

export interface DolPrinciple {
  number: number
  name: string
  inNen: string
}

export const DOL_PRINCIPLES: DolPrinciple[] = [
  { number: 1, name: 'Enable Experiential Learning', inNen: 'Every task is hands-on work on a realistic artifact, not a quiz about AI.' },
  { number: 2, name: 'Embed Learning in Context', inNen: 'Participants pick a track by the job they want, and scenarios come from that kind of work.' },
  { number: 3, name: 'Build Complementary Human Skills', inNen: 'Scores cover judgment and communication, and each answer is graded for clarity.' },
  { number: 4, name: 'Address Prerequisites to AI Literacy', inNen: 'An ungraded practice round, a warm-up level, and no account or download needed.' },
  { number: 5, name: 'Create Pathways for Continued Learning', inNen: 'Harder versions unlock as people do well, the lesson unlocks a retake, and a new challenge comes every week.' },
  { number: 6, name: 'Prepare Enabling Roles', inNen: 'Staff at a partner organization see each group’s completion, scores and before-and-after gains, and can download them.' },
  { number: 7, name: 'Design for Agility', inNen: 'Scenarios rotate weekly and come from a growing library.' },
]
