'use client'

import { AskVic } from '@/components/candidate/AskVic'
import { VIC_HOME_QUESTIONS } from '@/lib/constants/coach'

// Ask Vic with a canned reply, so the preview never calls the model.
const reply = async () => {
  await new Promise((r) => setTimeout(r, 1200))
  return { reply: 'That one hurts, and it says nothing about the next one. Email the hiring manager today and ask what decided it. Then tell me what they say, and we will use it for the interview you have coming up.' }
}

export const SampleAskVic = () => <AskVic suggestions={[...VIC_HOME_QUESTIONS.searching]} ask={reply} />
