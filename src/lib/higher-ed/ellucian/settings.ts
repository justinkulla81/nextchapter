// What a college chose for its Ellucian connection (InstitutionEllucianConnection.settings). Pure.

export type EllucianSettings = {
  /** Read current students too, not only alumni. */
  includeStudents: boolean
}

export const DEFAULT_SETTINGS: EllucianSettings = { includeStudents: false }

export function readSettings(raw: unknown): EllucianSettings {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return { includeStudents: o.includeStudents === true }
}

/** Where the read stopped. A large college takes several nights to read every person, then every degree. */
export type Cursor = { phase: 'persons' | 'students' | 'credentials'; offset: number }

export function readCursor(raw: unknown): Cursor {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const phase = o.phase === 'credentials' || o.phase === 'students' ? o.phase : 'persons'
  const offset = typeof o.offset === 'number' && Number.isInteger(o.offset) && o.offset >= 0 ? o.offset : 0
  return { phase, offset }
}
