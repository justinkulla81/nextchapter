import { describe, expect, it } from 'vitest'
import { consentGranted, historyCell, isOrgExportKind, ORG_EXPORT_COLUMNS, ORG_EXPORT_KINDS, postedByLabel } from '@/lib/higher-ed/org-exports'
import { blockedExport } from '@/lib/plans/entitlements'

describe('org data exports', () => {
  it('knows its kinds and gives each its columns', () => {
    for (const k of ORG_EXPORT_KINDS) {
      expect(isOrgExportKind(k)).toBe(true)
      expect(ORG_EXPORT_COLUMNS[k].length).toBeGreaterThan(3)
    }
    expect(isOrgExportKind('member-data')).toBe(false)
  })
  it('is a paid-plan feature (free plan gets the 402)', () => {
    for (const k of ORG_EXPORT_KINDS) {
      expect(blockedExport(k, 'FREE')).toBe('exports')
      expect(blockedExport(k, 'PAID')).toBeNull()
    }
  })
  it('uses the member’s latest consent choice, else the scope default', () => {
    expect(consentGranted(undefined, true)).toBe(true)
    expect(consentGranted(undefined, false)).toBe(false)
    expect(consentGranted({ granted: false }, true)).toBe(false)
    expect(consentGranted({ granted: true }, false)).toBe(true)
  })
  it('writes a posting’s history and source in words', () => {
    expect(historyCell([{ action: 'job.archived', actorLabel: 'a@b.org', createdAt: new Date('2026-12-01T10:00:00Z') }, { action: 'job.featured', actorLabel: null, createdAt: new Date('2026-12-02T10:00:00Z') }])).toBe(
      '2026-12-01 job.archived by a@b.org; 2026-12-02 job.featured',
    )
    expect(postedByLabel('employer:abc')).toBe('employer')
    expect(postedByLabel('feed:1')).toBe('job feed')
    expect(postedByLabel('staff@org.org')).toBe('staff@org.org')
  })
})
