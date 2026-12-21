// Who may change an organization's AI budget setting: its admin (INSTITUTION_ADMIN) for the whole organization, from their own
// login. A school-limited admin, a read-only seat, a demo guest and a NextChapter "View as" cannot.

export function canChangeAiBudget(ctx: {
  mode: string
  readOnly: boolean
  staffUsers: { role: string; unitId?: string | null }[]
  units?: unknown[] | null
}): boolean {
  if (ctx.readOnly || ctx.mode === 'demo-guest' || ctx.mode === 'view-as') return false
  if (ctx.units?.length) return false
  return ctx.staffUsers.some((u) => u.role === 'INSTITUTION_ADMIN' && !u.unitId)
}
