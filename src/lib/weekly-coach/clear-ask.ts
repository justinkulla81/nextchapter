// Does a networking email ask for one small, specific thing? Read when the message is synced; only the yes or no is stored
// (TrackedEmailActivity.askClear), never the text. Rules only, no AI. Pure: clear-ask.test.ts.

/** Asks a person can say yes to: a short time, a named introduction, or a question about one thing. */
const CLEAR: RegExp[] = [
  /\b(\d{1,2}|ten|fifteen|twenty|thirty|a few|a couple of)[\s-]*(minutes?|mins?)\b/i,
  /\b(quick|short|brief) (call|chat|conversation|zoom|phone call)\b/i,
  /\b(grab|get|have|meet for|buy you) (a )?(coffee|lunch)\b/i,
  /\b(introduce|connect|intro(duction)?|put)\b[^.?!\n]{0,40}\b(me|us)\b[^.?!\n]{0,40}\b(to|with|in touch)\b/i,
  /\b(intro|introduction) to\b/i,
  /\bdo you (happen to )?know (anyone|anybody|someone|who|a person|one person)\b[^.?!\n]{0,60}\b(at|in|with|on|from)\b/i,
  /\b(can|could|may|might) i ask (you )?(a|one|two|three|\d|a few|a couple)[^.?!\n]{0,20}questions?\b/i,
  /\b(refer|recommend) me (for|to)\b/i,
  /\bpass (along |on )?my r[ée]sum[ée] (along |on )?to\b/i,
  /\b(are|would) you (free|available|open)\b[^?\n]{0,80}\?/i,
  /\b(monday|tuesday|wednesday|thursday|friday|this week|next week)\b[^?\n]{0,80}\?/i,
]

/** Drops the quoted message under a reply, so the other person's words are never read as the member's ask. */
export function ownWords(body: string): string {
  const cut = body.search(/(^|\n)\s*(On .{5,120} wrote:|-{2,}\s*(Original|Forwarded) message|From: .+)/i)
  return (cut >= 0 ? body.slice(0, cut) : body).replace(/^>.*$/gm, '')
}

/** True: it asks for something specific. False: it does not. Null: too short to say. */
export function hasClearAsk(body: string): boolean | null {
  const text = ownWords(body).trim()
  if (text.length < 40) return null
  return CLEAR.some((re) => re.test(text))
}

/** The hour on the sender's own clock, from an email Date header ("Mon, 4 Jan 2027 09:12:00 -0500"). Null when it has no local zone. */
export function sentHourOf(dateHeader: string | null | undefined): number | null {
  const m = /\s(\d{1,2}):\d{2}(?::\d{2})?\s+([+-]\d{4})/.exec(dateHeader ?? '')
  if (!m) return null
  const hour = Number(m[1])
  return hour >= 0 && hour < 24 ? hour : null
}
