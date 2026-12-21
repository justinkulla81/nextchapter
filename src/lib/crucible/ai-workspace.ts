import 'server-only'
import { getAnthropicClient } from '@/lib/anthropic'
import { CRUCIBLE_PROMPT_TASK, CRUCIBLE_RESULTS_TASK, getDatasetTask } from './variants'
import type { CrucibleTierKey } from './scoring-types'

// The built-in AI workspace: a plain AI assistant inside the test, so the
// candidate can use AI without leaving the page and the conversation is
// saved with their result (employers see how they drove it, not just "I
// used ChatGPT"). It is a normal helpful assistant that knows the task the
// candidate is looking at — it is not told the rubric or the answer.
export type CrucibleWorkspaceTask = 'prompt' | 'dataset' | 'results'

// Per task and per session. A real conversation rarely needs more.
export const WORKSPACE_MAX_USER_MESSAGES_PER_TASK = 12
export const WORKSPACE_MAX_MESSAGE_CHARS = 2000

function taskContext(task: CrucibleWorkspaceTask, tier: CrucibleTierKey, datasetTaskId?: string | null): string {
  if (task === 'prompt') {
    const c = CRUCIBLE_PROMPT_TASK[tier]
    return `The user is looking at this web page:\n${c.pageTitle}\n${c.pageSections.map((s) => `- ${s.text}`).join('\n')}\n\nTheir task: ${c.instructions}`
  }
  const c = task === 'dataset' ? getDatasetTask(tier, datasetTaskId) : CRUCIBLE_RESULTS_TASK
  const table = [c.columns.join(' | '), ...c.rows.map((r) => r.join(' | '))].join('\n')
  return `Context: ${c.businessContext}\n\n${c.datasetDescription}\n${table}\n\nTheir task: ${c.instructions}`
}

export async function generateCrucibleWorkspaceReply(
  task: CrucibleWorkspaceTask,
  tier: CrucibleTierKey,
  history: { role: 'user' | 'assistant'; content: string }[],
  datasetTaskId?: string | null
): Promise<string | null> {
  try {
    const client = getAnthropicClient()
    const message = await client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 700,
      system: `You are a general-purpose AI assistant the user can use while working on a short work exercise. Help them the way a good assistant would: answer what they ask, be concrete and brief. You may help them think, but do the work they ask for only as well as they direct you; do not volunteer a finished answer to the exercise unless they ask for one.\n\n${taskContext(task, tier, datasetTaskId)}`,
      messages: history,
    })
    const text = message.content
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join('')
      .trim()
    return text || null
  } catch (error) {
    console.error('Crucible workspace reply failed:', error)
    return null
  }
}
