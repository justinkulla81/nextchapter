// The address a résumé gives for its owner, to pre-fill the résumé box's email field (they still confirm it with the button; nothing
// is stored or sent until they do). The first well-formed address in the text, which on a résumé is the contact line at the top.
const ADDRESS = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}/g
const NOT_THEIRS = /@(?:example\.(?:com|org|net)|domain\.com|email\.com)$|^(?:info|careers|jobs|hr|recruiting|noreply|no-reply)@/i

export function emailInResume(text: string): string | null {
  for (const m of text.slice(0, 4000).matchAll(ADDRESS)) {
    const email = m[0].replace(/\.+$/, '').toLowerCase()
    if (!NOT_THEIRS.test(email)) return email
  }
  return null
}
