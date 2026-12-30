export const COACH_HISTORY_MESSAGE_LIMIT = 20
export const COACH_OPENING_MESSAGE = 'How can I help you with your search?'
/** Longest message a member can send Vic. */
export const COACH_MESSAGE_MAX_LENGTH = 2000

/** One-tap questions under "Ask Vic" on Home. */
export const VIC_HOME_QUESTIONS = {
  searching: ['What should I focus on this week?', 'I got rejected today. What now?', 'How do I explain why I’m looking?'],
  notSearching: ['What should I work on next?', 'How do I ask for a raise?', 'Is my résumé ready if I need it?'],
} as const
