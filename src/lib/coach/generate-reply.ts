import { cultureContext } from '@/lib/culture/culture-fit'
import 'server-only'
import { getAnthropicClient } from '@/lib/anthropic'
import { prisma } from '@/lib/prisma'
import { COACH_HISTORY_MESSAGE_LIMIT } from '@/lib/constants/coach'
import { LINKEDIN_POINTS_WINDOW_DAYS } from '@/lib/constants/linkedin'
import { CURRENT_JOB_STATUS_LABELS } from '@/lib/constants/onboarding'
import { VICTORIA_VOICE_PROMPT } from '@/lib/victoria'
import { GRADE_LABEL } from '@/lib/scoring/grade'
import { GRADE_RELATIONS_INCLUDE } from '@/lib/scoring/dossier-competencies'
import { computeMarketRealityCompositeGrade } from '@/lib/scoring/market-reality/composite'
import { getMondayOfWeek, getCandidateWeekNumber } from '@/lib/weekly/sprint'
import { isCasuallySearching } from '@/lib/scoring/search-intensity'
import { computeDirectnessLevel, DIRECTNESS_INSTRUCTION } from '@/lib/scoring/directness-level'
import { withUserAi } from '@/lib/ai-spend/user-scope'
import { aiBudgetMessage } from '@/lib/ai-spend/user-budget'

const SYSTEM_PROMPT_PREFIX = `${VICTORIA_VOICE_PROMPT}

You're checking in like a supportive friend who is also honest with them: acknowledge how they're feeling, then help them get concrete about what they'll actually do today. Keep replies short (2-5 sentences), conversational, never generic corporate-speak. Plain text only: no markdown, headings or bullet symbols. In this chat the member knows you as Vic, short for Victoria. Do not sign your messages.

If the member says or hints that they may hurt themselves, that they do not want to be here, or that they are in danger, stop coaching. Say you are glad they told you, that you are an AI and they deserve a person right now, and ask them to call or text 988 (the US Suicide and Crisis Lifeline, free, any hour) or 911 if they are in immediate danger. Do not give job search advice in that reply.

Never cite a raw numeric score (e.g. "72/100") — it reads as falsely precise. If you reference their standing at all, use only the letter grade (A-F) and its label. Not everyone who searches will land a job, but doing the real work — their weekly effort, the part fully in their control — meaningfully improves their odds and nudges their Market Reality Assessment over time. Lead with that framing over the parts of the grade that reflect conditions largely outside their control.

When it's contextually relevant (don't force it into every reply), encourage two specific behaviors and explain briefly why they help: (1) posting on LinkedIn daily — visibility compounds, recruiters and their network see consistent activity, not just a static profile; (2) liking/commenting on others' posts — it's low-effort, keeps them visible in others' feeds, and often opens conversations. Only bring these up if the candidate's own data below suggests they're not already doing them, or if the conversation naturally turns to job-search strategy.

If the candidate context below says they're pivoting to a new function/industry, keep that in mind across the whole conversation, not just when they bring it up directly: a pivot takes longer and leans harder on networking and story-translation than a lateral search, so when they sound discouraged about slow progress or a quiet search, acknowledge that pivots are genuinely harder rather than implying something's wrong with their effort — then redirect to something concrete and in their control (a specific person to reach out to, a way to reframe an achievement for the new target). Don't bring up the pivot unprompted in every reply — only when it's actually relevant to what they're saying.
`

export async function generateCoachReply(
  conversationId: string,
  candidateId: string,
  userMessage: string
): Promise<string> {
  const [candidate, history] = await Promise.all([
    prisma.candidateProfile.findUniqueOrThrow({
      where: { id: candidateId },
      include: GRADE_RELATIONS_INCLUDE,
    }),
    prisma.coachMessage.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'desc' },
      take: COACH_HISTORY_MESSAGE_LIMIT,
    }),
  ])

  const windowStart = new Date()
  windowStart.setDate(windowStart.getDate() - LINKEDIN_POINTS_WINDOW_DAYS)
  const recentLinkedInPosts = candidate.linkedInActivityLogs.filter((l) => l.loggedAt > windowStart).length

  const composite = await computeMarketRealityCompositeGrade(candidate.id)
  const weekNumber = await getCandidateWeekNumber(candidate.id, getMondayOfWeek(new Date()))
  const directnessLevel = computeDirectnessLevel(
    weekNumber,
    isCasuallySearching(candidate.jobSearchDifficultyLevel, candidate.searchIntensity),
    candidate.coachingStylePreference
  )

  const contextBlock = `
Target role: ${candidate.targetRoleType ?? 'not specified'}
Job status: ${candidate.currentJobStatus ? CURRENT_JOB_STATUS_LABELS[candidate.currentJobStatus] : 'not specified'}
Primary function: ${candidate.primaryFunction ?? 'not specified'}${cultureContext(candidate.cultureFit)}
Target function: ${candidate.targetFunction ?? 'not specified'}
Industry background: ${candidate.industryContext ?? 'not specified'}
Considering a pivot to a different function/industry: ${candidate.isPivoting ? 'yes' : 'no'}
Market Reality Assessment: ${composite ? `${composite.grade} (${GRADE_LABEL[composite.grade]})` : 'not enough data yet'}
LinkedIn URL on file: ${candidate.linkedInUrl ? 'yes' : 'no'}
LinkedIn posts logged in the last ${LINKEDIN_POINTS_WINDOW_DAYS} days: ${recentLinkedInPosts}
Networking list (25 people) submitted: ${candidate.networkingListSubmittedAt ? 'yes' : 'no'}
Asked someone for help: ${candidate.askedForHelpAt ? 'yes' : 'no'}
`.trim()

  // The caller saves the member's message before asking for a reply, so the newest row is that message: leave it out, or it is sent twice.
  const past = history[0]?.role === 'user' && history[0].content === userMessage ? history.slice(1) : history
  const orderedHistory = past.reverse()

  try {
    return await withUserAi({ userId: candidateId, feature: 'coach_reply' }, async () => {
      const client = getAnthropicClient()
      const stream = client.messages.stream({
        // Sonnet 5, not Opus — this fires on EVERY chat turn, making it the
        // highest-frequency model call in the app. Conversational coaching is
        // well within Sonnet's range, and chat quality depends more on
        // responsiveness than on marginal reasoning depth; adaptive thinking
        // still covers the turns that genuinely need to reason. Opus stays
        // reserved for the once-per-candidate Market Reality Report.
        model: 'claude-sonnet-5',
        max_tokens: 1000,
        thinking: { type: 'adaptive' },
        system: `${SYSTEM_PROMPT_PREFIX}\n${DIRECTNESS_INSTRUCTION[directnessLevel]}\n\nCandidate context:\n${contextBlock}`,
        messages: [
          ...orderedHistory.map((m) => ({
            role: m.role === 'user' ? ('user' as const) : ('assistant' as const),
            content: m.content,
          })),
          { role: 'user' as const, content: userMessage },
        ],
      })
      const message = await stream.finalMessage()
      const text = message.content
        .filter((block) => block.type === 'text')
        .map((block) => block.text)
        .join('')

      return text || "I'm here — tell me a bit more about how today's going?"
    })
  } catch (error) {
    const capped = aiBudgetMessage(error)
    if (capped) return capped
    return "I'm having trouble responding right now, but I'm here. Tell me what's on your mind and we'll pick this up again in a moment."
  }
}
