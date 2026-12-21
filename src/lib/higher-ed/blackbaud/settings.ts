// What a college chose for its Raiser's Edge NXT connection (InstitutionCrmConnection.settings). Pure, so the screen,
// the actions and the sync read it the same way.

export type BlackbaudSettings = {
  /** Read alumni, students and parents from Raiser's Edge into the roster. */
  importRoster: boolean
  /** Read gifts from Raiser's Edge into Development's ROI. */
  importGifts: boolean
  /** Write career updates and do-not-solicit back. Off until a college turns it on and picks a note type. */
  pushOn: boolean
  /** Raiser's Edge note type for career updates (one of the college's own note types). */
  noteType: string | null
  /** Raiser's Edge solicit code for alumni in transition (one of the college's own solicit codes). Null: not written. */
  solicitCode: string | null
}

export const DEFAULT_SETTINGS: BlackbaudSettings = { importRoster: true, importGifts: true, pushOn: false, noteType: null, solicitCode: null }

export function readSettings(raw: unknown): BlackbaudSettings {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 100) : null)
  return {
    importRoster: typeof o.importRoster === 'boolean' ? o.importRoster : DEFAULT_SETTINGS.importRoster,
    importGifts: typeof o.importGifts === 'boolean' ? o.importGifts : DEFAULT_SETTINGS.importGifts,
    pushOn: o.pushOn === true,
    noteType: str(o.noteType),
    solicitCode: str(o.solicitCode),
  }
}

/** Writing back needs a note type; the reason is shown beside the switch when it is missing. */
export function pushBlockedReason(s: BlackbaudSettings): string | null {
  if (!s.noteType) return 'Pick the note type career updates should be filed under first.'
  return null
}
