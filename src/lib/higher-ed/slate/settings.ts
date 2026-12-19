// What a college chose for its Slate connection (InstitutionSlateConnection.settings). Pure.

export type SlateSettings = {
  /** Read the roster query into the roster each night. */
  importRoster: boolean
  /** Read the gifts query (Slate for Advancement) into Development's ROI. Needs a gifts address. */
  importGifts: boolean
  /** Send career updates to the source format each night. Off until the college turns it on; needs an upload address. */
  pushOn: boolean
}

export const DEFAULT_SETTINGS: SlateSettings = { importRoster: true, importGifts: true, pushOn: false }

export function readSettings(raw: unknown): SlateSettings {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    importRoster: typeof o.importRoster === 'boolean' ? o.importRoster : DEFAULT_SETTINGS.importRoster,
    importGifts: typeof o.importGifts === 'boolean' ? o.importGifts : DEFAULT_SETTINGS.importGifts,
    pushOn: o.pushOn === true,
  }
}
