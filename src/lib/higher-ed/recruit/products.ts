// The Ellucian CRM products on Microsoft Dynamics that share one connector: Recruit (admissions) and CRM Advance
// (advancement). Each has its own connection table, so a college that runs both connects both. Plain config, safe
// for client components.

export type EllucianCrmProduct = 'RECRUIT' | 'ADVANCE'

export const ELLUCIAN_CRM: Record<
  EllucianCrmProduct,
  { name: string; key: 'recruit' | 'advance'; fileName: string; tables: readonly ('opportunity' | 'contact')[]; defaultAffiliation: 'STUDENT' | 'ALUM' }
> = {
  RECRUIT: { name: 'Recruit', key: 'recruit', fileName: 'Recruit sync', tables: ['opportunity', 'contact'], defaultAffiliation: 'STUDENT' },
  ADVANCE: { name: 'CRM Advance', key: 'advance', fileName: 'CRM Advance sync', tables: ['contact'], defaultAffiliation: 'ALUM' },
}
