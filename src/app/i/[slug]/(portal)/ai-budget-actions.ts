'use server'

// Unused since 2026-12-21 (owner decision): organizations no longer see or choose their AI budget, and overage blocks are not
// offered. Nothing imports AiBudgetChoice any more; this file and src/components/higher-ed/{screens-ai-budget,AiBudgetChoice}.tsx
// can be deleted. The budget is internal: src/lib/ai-spend/org-pool.ts and
// https://launchyournextchapter.com/support/admin/ai-spend.

export type AiBudgetFormState = { ok?: string; error?: string } | undefined

export async function setAiBudgetMode(_slug: string, _mode: string, _overageBlocks: number): Promise<AiBudgetFormState> {
  return { error: 'This setting is no longer offered. AI help is included for normal use, under fair use.' }
}
